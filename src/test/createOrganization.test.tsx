import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "./render";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import CreateOrganization from "@/pages/CreateOrganization";
import { api } from "@/lib/api";
import { authClient } from "@/lib/authClient";

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: { email: vi.fn(), magicLink: vi.fn() },
    signUp: { email: vi.fn() },
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  api: {
    auth: {
      me: vi.fn(),
      createOrganization: vi.fn(),
      acceptInvitation: vi.fn(),
      updateProfile: vi.fn(),
    },
    users: { list: vi.fn() },
    invitations: { list: vi.fn() },
  },
}));

const getSession = vi.mocked(authClient.getSession);
const me = vi.mocked(api.auth.me);
const createOrganization = vi.mocked(api.auth.createOrganization);

function signedIn() {
  return {
    data: {
      session: { id: "session-1" },
      user: { id: "user-1", email: "owner@example.invalid" },
    },
  };
}

function withoutOrg() {
  return {
    user: { id: "user-1", email: "owner@example.invalid" },
    organization: null,
    membership: null,
  };
}

function withOrg() {
  return {
    user: { id: "user-1", email: "owner@example.invalid" },
    organization: { id: "org-1", name: "Acme Warehouse" },
    membership: {
      id: "member-1",
      organization_id: "org-1",
      user_id: "user-1",
      role: "master_admin",
    },
  };
}

function renderAt(entry: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <div>APP SENTINEL</div>
              </ProtectedRoute>
            }
          />
          <Route path="/create-organization" element={<CreateOrganization />} />
          <Route path="/login" element={<div>LOGIN SENTINEL</div>} />
          <Route path="/accept-invitation" element={<div>ACCEPT SENTINEL</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("creating the first organisation after sign-in", () => {
  let hasOrg = false;

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    hasOrg = false;
    getSession.mockImplementation(async () => signedIn() as never);
    me.mockImplementation(async () => (hasOrg ? withOrg() : withoutOrg()));
    createOrganization.mockImplementation(async (data) => {
      hasOrg = true;
      return { id: "org-1", ...data };
    });
  });

  it("sends a signed-in user with no organisation to the create screen", async () => {
    renderAt("/");

    expect(await screen.findByRole("heading", { name: "Create your organization" })).toBeInTheDocument();
    expect(screen.queryByText("APP SENTINEL")).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    getSession.mockResolvedValue({ data: null } as never);
    renderAt("/create-organization");

    expect(await screen.findByText("LOGIN SENTINEL")).toBeInTheDocument();
  });

  it("creates the organisation and keeps the generated slug in sync with the name", async () => {
    renderAt("/create-organization");

    const name = await screen.findByLabelText(/Organization name/);
    const slug = screen.getByLabelText(/Organization slug/);
    fireEvent.change(name, { target: { value: "Acme Warehouse" } });
    expect((slug as HTMLInputElement).value).toBe("acme-warehouse");

    fireEvent.click(screen.getByRole("button", { name: "Create organization" }));

    await waitFor(() => {
      expect(createOrganization).toHaveBeenCalledWith({
        name: "Acme Warehouse",
        slug: "acme-warehouse",
      });
    });
    expect(await screen.findByText("APP SENTINEL")).toBeInTheDocument();
  });

  it("never generates a slug that ends in a hyphen when the name is truncated", async () => {
    renderAt("/create-organization");

    const name = await screen.findByLabelText(/Organization name/);
    // 47 letters, a space, then more: the 48-character cut lands on the hyphen.
    fireEvent.change(name, { target: { value: `${"a".repeat(47)} bravo` } });

    expect(screen.getByLabelText(/Organization slug/)).toHaveValue("a".repeat(47));
  });

  it.each(["Склад Москва", "倉庫東京", "مخزن"])("generates a usable slug for a name like %s", async (typed) => {
    renderAt("/create-organization");

    const name = await screen.findByLabelText(/Organization name/);
    const slug = screen.getByLabelText<HTMLInputElement>(/Organization slug/);
    fireEvent.change(name, { target: { value: typed.slice(0, 2) } });
    const first = slug.value;
    expect(first).toMatch(/^org-[a-z0-9]{8}$/);
    // The same one while typing goes on, and none for an empty name.
    fireEvent.change(name, { target: { value: typed } });
    expect(slug.value).toBe(first);
    fireEvent.change(name, { target: { value: " " } });
    expect(slug.value).toBe("");
    fireEvent.change(name, { target: { value: typed } });

    fireEvent.click(screen.getByRole("button", { name: "Create organization" }));
    await waitFor(() => expect(createOrganization).toHaveBeenCalledWith({ name: typed, slug: first }));
  });

  // The API's own rule, ORGANIZATION_SLUG_PATTERN in server/routes/auth.ts.
  it.each([
    ["a--b", true],
    ["a".repeat(64), true],
    ["a".repeat(65), false],
    ["-a", false],
    ["a-", false],
  ])("judges the slug %s as the API does", async (typed, valid) => {
    renderAt("/create-organization");

    fireEvent.change(await screen.findByLabelText(/Organization name/), { target: { value: "Acme" } });
    const slug = screen.getByLabelText(/Organization slug/);
    expect(slug).toHaveAttribute("maxlength", "64");
    fireEvent.change(slug, { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Create organization" }));

    if (valid) {
      await waitFor(() => expect(createOrganization).toHaveBeenCalledWith({ name: "Acme", slug: typed }));
    } else {
      expect(await screen.findByText(/Use lowercase letters, numbers and hyphens/)).toBeInTheDocument();
      expect(createOrganization).not.toHaveBeenCalled();
    }
  });

  it("does not overwrite a slug the user edited manually", async () => {
    renderAt("/create-organization");

    const name = await screen.findByLabelText(/Organization name/);
    const slug = screen.getByLabelText(/Organization slug/);
    fireEvent.change(name, { target: { value: "Acme Warehouse" } });
    fireEvent.change(slug, { target: { value: "custom-slug" } });
    fireEvent.change(name, { target: { value: "Acme Two" } });
    fireEvent.click(screen.getByRole("button", { name: "Create organization" }));

    await waitFor(() => {
      expect(createOrganization).toHaveBeenCalledWith({
        name: "Acme Two",
        slug: "custom-slug",
      });
    });
  });

  it("shows a slug conflict and stays on the create screen", async () => {
    createOrganization.mockRejectedValueOnce(new Error("Organization already exists"));
    renderAt("/create-organization");

    fireEvent.change(await screen.findByLabelText(/Organization name/), {
      target: { value: "Acme Warehouse" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create organization" }));

    expect(await screen.findByText("Organization already exists")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Create your organization" })).toBeInTheDocument();
    expect(screen.queryByText("APP SENTINEL")).toBeNull();
  });

  it("sends a user who already belongs to an organisation to the app", async () => {
    hasOrg = true;
    renderAt("/create-organization");

    expect(await screen.findByText("APP SENTINEL")).toBeInTheDocument();
  });

  it("never redirects to organisation creation when /api/auth/me fails", async () => {
    me.mockRejectedValueOnce(new Error("network down"));
    renderAt("/");

    expect(
      await screen.findByText("We could not load your organization. Check your connection and try again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create your organization" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Create your organization" })).toBeInTheDocument();
  });

  it("shows the retry screen instead of the form if /me fails on the direct route", async () => {
    me.mockRejectedValueOnce(new Error("network down"));
    renderAt("/create-organization");

    expect(
      await screen.findByText("We could not load your organization. Check your connection and try again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create your organization" })).toBeNull();
  });

  it("keeps a pending invitation ahead of organisation creation", async () => {
    window.history.replaceState(null, "", "/accept-invitation?invitation=invite-1");
    renderAt("/accept-invitation");
    await screen.findByText("ACCEPT SENTINEL");
    cleanup();

    // Back from sign-in on a full page load, which drops the query string.
    window.history.replaceState(null, "", "/");
    renderAt("/");

    expect(await screen.findByText("ACCEPT SENTINEL")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create your organization" })).toBeNull();
  });

  it.each([
    ["the session check throws", () => getSession.mockRejectedValueOnce(new Error("network down"))],
    [
      "the session check is refused",
      () => getSession.mockResolvedValueOnce({ data: null, error: { status: 500, message: "boom" } } as never),
    ],
  ])("offers a retry, not sign-in, when %s", async (_name, fail) => {
    getSession.mockResolvedValue(signedIn() as never);
    me.mockResolvedValue(withoutOrg() as never);
    fail();
    renderAt("/");

    expect(await screen.findByText(/We could not load your organization/)).toBeInTheDocument();
    expect(screen.queryByText("LOGIN SENTINEL")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Create your organization" })).toBeInTheDocument();
  });
});
