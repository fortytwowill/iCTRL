import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "./render";
import Login from "@/pages/Login";
import { AuthCallbackRedirector } from "@/components/AuthCallbackRedirector";

/**
 * The emailed password reset link had no screen to land on.
 *
 * better-auth redirects its /reset-password/:token callback to the configured
 * `redirectTo` — `${origin}/login` — with either `?token=<token>` or
 * `?error=INVALID_TOKEN`. Login read only `?mode=`, so the recipient arrived
 * at the ordinary sign-in form with no new-password field and the token left
 * dangling in the address bar. The server side worked the whole time: POST
 * /api/auth/reset-password with that token answers 200 {"status":true}.
 */

const resetPassword = vi.fn();

/**
 * Login signs in through the context, which reloads the session; a direct
 * `authClient` call left the app anonymous until a reload. The mock drives the
 * same client underneath.
 */
vi.mock("@/contexts/AuthContext", async () => {
  const { authClient } = await import("@/lib/authClient");
  const viaClient = async (run: Promise<{ error?: { message?: string } | null }>) => {
    const res = await run;
    return { error: res?.error ? new Error(res.error.message ?? "failed") : null };
  };
  return {
    useAuth: () => ({
      signIn: (email: string, password: string) => viaClient(authClient.signIn.email({ email, password })),
      signUp: (email: string, password: string, name: string) =>
        viaClient(authClient.signUp.email({ email, password, name })),
    }),
  };
});

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: {
      email: vi.fn().mockResolvedValue({ error: null }),
      magicLink: vi.fn().mockResolvedValue({}),
    },
    signUp: { email: vi.fn().mockResolvedValue({ error: null }) },
    requestPasswordReset: vi.fn().mockResolvedValue({}),
    resetPassword: (...args: unknown[]) => resetPassword(...args),
    changePassword: vi.fn(),
  },
}));

type Entry = string | { pathname: string; search?: string; hash?: string };

function renderLogin(entry: Entry) {
  return render(
    <MemoryRouter initialEntries={[entry as never]}>
      <AuthCallbackRedirector />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<div>ROOT SENTINEL</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function resetForm() {
  return screen.getByRole("button", { name: "Set New Password" }).closest("form")!;
}

function submitNewPassword(password: string, confirmation = password) {
  const form = resetForm();
  const fields = form.querySelectorAll('input[type="password"]');
  fireEvent.change(fields[0]!, { target: { value: password } });
  fireEvent.change(fields[1]!, { target: { value: confirmation } });
  fireEvent.submit(form);
}

describe("choosing a new password from a reset link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPassword.mockResolvedValue({ data: { status: true }, error: null });
  });

  it("offers a new-password field when the link carries a token", () => {
    renderLogin("/login?token=reset-token-1");

    expect(screen.getByLabelText("New password")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm new password")).toBeInTheDocument();
    // The sign-in tabs would let the recipient wander off without ever
    // spending the token, which is exactly what used to happen.
    expect(screen.queryByRole("tab", { name: "Sign Up" })).toBeNull();
  });

  it("sends the new password with the token from the link", async () => {
    renderLogin("/login?token=reset-token-1");
    submitNewPassword("A-Brand-New-Password-1");

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith({
        newPassword: "A-Brand-New-Password-1",
        token: "reset-token-1",
      });
    });
  });

  it("drops the spent token from the URL and returns to the sign-in form", async () => {
    renderLogin("/login?token=reset-token-1");
    submitNewPassword("A-Brand-New-Password-1");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    });
    expect(screen.getByText(/password has been changed/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("explains the form to someone who has just confirmed their address, and keeps where they were going", async () => {
    render(
      <MemoryRouter initialEntries={["/login?token=t1&confirmed=1&next=%2Faccept-invitation%3Finvitation%3Dabc"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/accept-invitation" element={<div>INVITATION SENTINEL</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Your email address is confirmed. Choose a password to finish.")).toBeInTheDocument();
    submitNewPassword("A-Brand-New-Password-1");

    const form = (await screen.findByRole("button", { name: "Sign In" })).closest("form")!;
    expect(screen.queryByText(/Choose a password to finish/)).toBeNull();
    fireEvent.change(form.querySelector('input:not([type="password"])')!, { target: { value: "me@example.test" } });
    fireEvent.change(form.querySelector('input[type="password"]')!, { target: { value: "A-Brand-New-Password-1" } });
    fireEvent.submit(form);

    expect(await screen.findByText("INVITATION SENTINEL")).toBeInTheDocument();
  });

  it("refuses a confirmation that does not match", async () => {
    renderLogin("/login?token=reset-token-1");
    submitNewPassword("A-Brand-New-Password-1", "A-Different-Password-1");

    await waitFor(() => {
      expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    });
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("refuses a password under the minimum length", async () => {
    renderLogin("/login?token=reset-token-1");
    submitNewPassword("short");

    await waitFor(() => {
      expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    });
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("stays on the form and shows what better-auth refused", async () => {
    resetPassword.mockResolvedValue({ data: null, error: { message: "Token is expired" } });
    renderLogin("/login?token=reset-token-1");
    submitNewPassword("A-Brand-New-Password-1");

    await waitFor(() => {
      expect(screen.getByText("Token is expired")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("New password")).toBeInTheDocument();
  });

  it("explains an expired link instead of showing a dead form", () => {
    renderLogin("/login?error=INVALID_TOKEN");

    expect(screen.getByText(/expired or has already been used/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("leaves the ordinary sign-in form alone when there is no token", () => {
    renderLogin("/login");

    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("normalises a hash-form recovery callback into ?token=", async () => {
    renderLogin({ pathname: "/", hash: "#token=hash-token-1&type=recovery" });

    await waitFor(() => {
      expect(screen.getByLabelText("New password")).toBeInTheDocument();
    });
    submitNewPassword("A-Brand-New-Password-1");

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith({
        newPassword: "A-Brand-New-Password-1",
        token: "hash-token-1",
      });
    });
  });
});
