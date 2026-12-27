import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "./render";
import Login from "@/pages/Login";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";


const signInEmail = vi.fn();
const signUpEmail = vi.fn();
const getSession = vi.fn().mockResolvedValue({ data: null });

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: {
      email: (...args: unknown[]) => signInEmail(...args),
      magicLink: vi.fn().mockResolvedValue({}),
    },
    signUp: { email: (...args: unknown[]) => signUpEmail(...args) },
    requestPasswordReset: vi.fn().mockResolvedValue({}),
    changePassword: vi.fn(),
  },
}));

type Entry = string | { pathname: string; search?: string; state?: unknown };

function Account() {
  return <output data-testid="account">{useAuth().user?.email ?? "signed out"}</output>;
}

function renderLogin(entry: Entry) {
  return render(
    <AuthProvider>
      <Account />
      <MemoryRouter initialEntries={[entry as never]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>ROOT SENTINEL</div>} />
          <Route path="/locations" element={<div>LOCATIONS SENTINEL</div>} />
          <Route path="/logs/input" element={<div>INPUT LOGS SENTINEL</div>} />
          <Route path="*" element={<div>NOT FOUND SENTINEL</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function fill(input: Element, value: string) {
  fireEvent.change(input, { target: { value } });
}

async function signIn() {
  const submit = screen.getByRole("button", { name: "Sign In" });
  const form = submit.closest("form")!;
  fill(form.querySelector('input:not([type="password"])')!, "auditor@example.invalid");
  fill(form.querySelector('input[type="password"]')!, "not-a-real-password");
  fireEvent.submit(form);
}

async function signUp() {
  fireEvent.click(screen.getByRole("tab", { name: "Sign Up" }));
  const form = (await screen.findByRole("button", { name: "Create Account" })).closest("form")!;
  const texts = form.querySelectorAll('input:not([type="password"])');
  fill(texts[0]!, "Rosalind Achebe");
  fill(texts[1]!, "auditor@example.invalid");
  fill(form.querySelector('input[type="password"]')!, "Str0ng-Password-1");
  fireEvent.submit(form);
}

describe("the login tabs", () => {
  it("mounts one panel at a time, so a password manager sees one form", async () => {
    renderLogin("/login");

    // Mantine keeps every Tabs.Panel mounted by default, and a password manager then fills
    // the hidden pair.
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Create Account" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Sign Up" }));
    await screen.findByRole("button", { name: "Create Account" });

    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
  });
});

describe("where the login form lands after authenticating", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ data: null });
    signInEmail.mockResolvedValue({ error: null });
    signUpEmail.mockResolvedValue({ error: null });
  });

  it("sends a signed-in user to the application root, not /dashboard", async () => {
    renderLogin("/login");
    await signIn();

    await waitFor(() => {
      expect(screen.getByText("ROOT SENTINEL")).toBeInTheDocument();
    });
    expect(screen.queryByText("NOT FOUND SENTINEL")).toBeNull();
  });

  it("shows the signed-in account without a reload", async () => {
    signInEmail.mockImplementation(async () => {
      getSession.mockResolvedValue({
        data: { session: { id: "s1" }, user: { id: "user-1", email: "auditor@example.invalid" } },
      });
      return { error: null };
    });
    renderLogin("/login");
    expect(screen.getByTestId("account")).toHaveTextContent("signed out");
    await signIn();

    await waitFor(() => expect(screen.getByTestId("account")).toHaveTextContent("auditor@example.invalid"));
  });

  it("sends a signed-up user to the application root, not /dashboard", async () => {
    renderLogin("/login");
    await signUp();

    await waitFor(() => {
      expect(screen.getByText("ROOT SENTINEL")).toBeInTheDocument();
    });
    expect(screen.queryByText("NOT FOUND SENTINEL")).toBeNull();
  });

  it("honours ?next= on sign in", async () => {
    renderLogin("/login?next=%2Flocations");
    await signIn();

    await waitFor(() => {
      expect(screen.getByText("LOCATIONS SENTINEL")).toBeInTheDocument();
    });
  });

  it("honours ?next= on sign up", async () => {
    renderLogin("/login?next=%2Flocations");
    await signUp();

    await waitFor(() => {
      expect(screen.getByText("LOCATIONS SENTINEL")).toBeInTheDocument();
    });
  });

  it("honours the location state ProtectedRoute sets when no ?next= is given", async () => {
    renderLogin({ pathname: "/login", state: { from: { pathname: "/logs/input" } } });
    await signIn();

    await waitFor(() => {
      expect(screen.getByText("INPUT LOGS SENTINEL")).toBeInTheDocument();
    });
  });

  it.each(["//evil.example", "https%3A%2F%2Fevil.example", "%2Flogin"])(
    "refuses %j as a destination and falls back to the root",
    async (next) => {
      renderLogin(`/login?next=${next}`);
      await signIn();

      await waitFor(() => {
        expect(screen.getByText("ROOT SENTINEL")).toBeInTheDocument();
      });
    },
  );

  it("stays on the form when the credentials are refused", async () => {
    signInEmail.mockResolvedValue({ error: { message: "Invalid email or password" } });
    renderLogin("/login?next=%2Flocations");
    await signIn();

    await waitFor(() => {
      expect(screen.getByText("Invalid email or password")).toBeInTheDocument();
    });
    expect(screen.queryByText("LOCATIONS SENTINEL")).toBeNull();
    expect(screen.queryByText("ROOT SENTINEL")).toBeNull();
  });

  it("says the session expired, then returns to where the user was", async () => {
    renderLogin("/login?expired=1&next=%2Flocations");
    expect(
      await screen.findByText("Your session has expired. Sign in again to continue."),
    ).toBeInTheDocument();
    await signIn();
    expect(await screen.findByText("LOCATIONS SENTINEL")).toBeInTheDocument();
  });
});
