import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "./render";
import { AuthProvider } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import i18n from "@/i18n";
import type * as ApiModule from "@/lib/api";

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({
      data: { session: { id: "s1" }, user: { id: "user-1", email: "owner@example.invalid" } },
    }),
  },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  api: { auth: { me: vi.fn(), updateProfile: vi.fn().mockResolvedValue({}) } },
}));

function signedIn(language: string | null) {
  vi.mocked(api.auth.me).mockResolvedValue({
    user: { id: "user-1", language },
    organization: null,
    membership: null,
  });
  render(
    <AuthProvider>
      <div />
    </AuthProvider>,
  );
}

describe("language saved on the account", () => {
  beforeEach(() => vi.mocked(api.auth.updateProfile).mockClear());
  afterEach(() => i18n.changeLanguage("en"));

  it("replaces this browser's language at sign-in, and records later switches", async () => {
    signedIn("es");
    await waitFor(() => expect(i18n.language).toBe("es"));
    expect(api.auth.updateProfile).not.toHaveBeenCalled();

    await waitFor(async () => {
      await i18n.changeLanguage("fr");
      expect(api.auth.updateProfile).toHaveBeenLastCalledWith({ language: "fr" });
    });
  });

  it("adopts this browser's language when the account has none", async () => {
    signedIn(null);
    await waitFor(() => expect(api.auth.updateProfile).toHaveBeenCalledWith({ language: "en" }));
  });
});
