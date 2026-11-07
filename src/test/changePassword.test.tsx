import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "./render";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

/**
 * `AuthContext.changePassword` returned `{ error: null }` whatever happened.
 *
 * The better-auth client does not throw: it resolves with `{ data, error }`.
 * The `try/catch` here therefore caught nothing, so a wrong current password,
 * a server-side policy refusal and every other failure all came back as
 * success and ProfileSettings announced "Password updated successfully."
 * `signIn` and `signUp` in the same file destructure `error` correctly, which
 * is what made the omission visible.
 */

const changePassword = vi.fn();

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: { email: vi.fn(), magicLink: vi.fn() },
    signUp: { email: vi.fn() },
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: (...args: unknown[]) => changePassword(...args),
  },
}));

function Probe() {
  const { changePassword: run } = useAuth();
  return (
    <button
      type="button"
      onClick={async () => {
        const { error } = await run("old-password", "New-Password-1");
        const target = document.getElementById("result");
        if (target) target.textContent = error ? `ERROR: ${error.message}` : "OK";
      }}
    >
      run
    </button>
  );
}

function renderProbe() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <Probe />
        <div id="result" />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("AuthContext.changePassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("surfaces a refusal the client returns rather than reporting success", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { message: "Invalid password", code: "INVALID_PASSWORD" },
    });

    renderProbe();
    screen.getByRole("button", { name: "run" }).click();

    await waitFor(() => {
      expect(document.getElementById("result")?.textContent).toBe("ERROR: Invalid password");
    });
  });

  it("surfaces the server's policy refusal", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: {
        message:
          "Password must include at least one uppercase letter, one lowercase letter, and one number.",
        code: "PASSWORD_POLICY_NOT_MET",
      },
    });

    renderProbe();
    screen.getByRole("button", { name: "run" }).click();

    await waitFor(() => {
      expect(document.getElementById("result")?.textContent).toContain("uppercase");
    });
  });

  it("reports success when the client returns no error", async () => {
    changePassword.mockResolvedValue({ data: { status: true }, error: null });

    renderProbe();
    screen.getByRole("button", { name: "run" }).click();

    await waitFor(() => {
      expect(document.getElementById("result")?.textContent).toBe("OK");
    });
  });
});
