import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "./render";
import Login from "@/pages/Login";

/** The better-auth client returns a refusal as `res.error` instead of throwing it. */

const magicLink = vi.fn();

vi.mock("@/contexts/AuthContext", async () => {
  const { authClient } = await import("@/lib/authClient");
  const viaClient = async (run: Promise<{ error?: { message?: string } | null }>) => {
    const res = await run;
    return { error: res?.error ? new Error(res.error.message ?? "failed") : null };
  };
  return {
    useAuth: () => ({
      signIn: (email: string, password: string) => viaClient(authClient.signIn.email({ email, password })),
      signUp: async () => ({ error: null, verificationSent: true }),
    }),
  };
});

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: {
      email: vi.fn().mockResolvedValue({ error: null }),
      magicLink: (...args: unknown[]) => magicLink(...args),
    },
    signUp: { email: vi.fn().mockResolvedValue({ error: null }) },
    requestPasswordReset: vi.fn().mockResolvedValue({}),
    changePassword: vi.fn(),
  },
}));

const SUCCESS_ALERT = "Check your email for the magic link!";

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<div>OFF THE FORM SENTINEL</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function requestMagicLink() {
  fireEvent.click(screen.getByText("Sign in with magic link"));
  const submit = await screen.findByRole("button", { name: "Send magic link" });
  const form = submit.closest("form")!;
  fireEvent.change(form.querySelector("input")!, {
    target: { value: "auditor@example.invalid" },
  });
  fireEvent.submit(form);
}

describe("the magic-link form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // A successful send remembers the method, which would reopen every later
    // case on the magic-link form.
    window.localStorage.clear();
  });

  it("confirms the send when the request succeeded", async () => {
    magicLink.mockResolvedValue({ error: null });
    renderLogin();
    await requestMagicLink();

    expect(await screen.findByText(SUCCESS_ALERT)).toBeInTheDocument();
  });

  it("reports a refusal returned as res.error instead of claiming the mail was sent", async () => {
    magicLink.mockResolvedValue({ error: { message: "Too many requests" } });
    renderLogin();
    await requestMagicLink();

    await waitFor(() => {
      expect(screen.getByText("Too many requests")).toBeInTheDocument();
    });
    expect(screen.queryByText(SUCCESS_ALERT)).toBeNull();
  });

  it("keeps the form usable after a refusal so the request can be retried", async () => {
    magicLink.mockResolvedValue({ error: { message: "Too many requests" } });
    renderLogin();
    await requestMagicLink();

    await waitFor(() => {
      expect(screen.getByText("Too many requests")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Send magic link" })).toBeEnabled();
  });

  it("falls back to a message of its own when the refusal carries none", async () => {
    magicLink.mockResolvedValue({ error: {} });
    renderLogin();
    await requestMagicLink();

    await waitFor(() => {
      expect(screen.getByText("Failed to send magic link")).toBeInTheDocument();
    });
    expect(screen.queryByText(SUCCESS_ALERT)).toBeNull();
  });

  it("tells a new account to confirm its address instead of leaving the page", async () => {
    renderLogin();
    fireEvent.click(screen.getByRole("tab", { name: "Sign up" }));
    const password = await screen.findByLabelText(/^Password/, { selector: "input" });
    const form = password.closest("form")!;
    const texts = form.querySelectorAll('input:not([type="password"])');
    fireEvent.change(texts[0]!, { target: { value: "Rosalind Achebe" } });
    fireEvent.change(texts[1]!, { target: { value: "auditor@example.invalid" } });
    fireEvent.change(password, { target: { value: "Str0ng-Password-1" } });
    fireEvent.submit(form);

    expect(await screen.findByText(/Check your email to confirm your address/)).toBeInTheDocument();
    expect(screen.queryByText("OFF THE FORM SENTINEL")).toBeNull();
  });

  it("reopens on the method used last time", async () => {
    magicLink.mockResolvedValue({ error: null });
    const first = renderLogin();
    await requestMagicLink();
    expect(await screen.findByText(SUCCESS_ALERT)).toBeInTheDocument();
    first.unmount();

    renderLogin();
    expect(screen.getByRole("button", { name: "Send magic link" })).toBeInTheDocument();
  });

  it("still reports an error that was thrown rather than returned", async () => {
    magicLink.mockRejectedValue(new Error("Network request failed"));
    renderLogin();
    await requestMagicLink();

    await waitFor(() => {
      expect(screen.getByText("Network request failed")).toBeInTheDocument();
    });
    expect(screen.queryByText(SUCCESS_ALERT)).toBeNull();
  });
});
