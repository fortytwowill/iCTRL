import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "./render";
import UserManagement from "@/components/UserManagement";
import { AuthProvider } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import "@/i18n";

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({
      data: { session: { id: "s1" }, user: { id: "user-1", email: "owner@example.invalid" } },
    }),
  },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    auth: {
      me: vi.fn().mockResolvedValue({
        user: { id: "user-1" },
        organization: { id: "org-1", name: "Acme" },
        membership: { id: "m1", organization_id: "org-1", user_id: "user-1", role: "master_admin" },
      }),
    },
    users: { list: vi.fn().mockRejectedValue(new Error("db down")) },
    invitations: { list: vi.fn().mockRejectedValue(new Error("db down")) },
  },
}));

const USERS_FAILED = "Couldn't load your organization's users. Please try again.";

describe("users and invitations that failed to load", () => {
  it("says so instead of showing none, and retries", async () => {
    render(
      <AuthProvider>
        <UserManagement />
      </AuthProvider>,
    );

    const usersMessage = await screen.findByText(USERS_FAILED);
    expect(
      await screen.findByText("Couldn't load pending invitations. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("No users found in your organization.")).not.toBeInTheDocument();

    vi.mocked(api.users.list).mockResolvedValue([
      {
        id: "m2",
        user_id: "user-2",
        full_name: "Dana Second",
        email: "dana@example.invalid",
        role: "user",
        created_at: "2026-01-01T00:00:00Z",
      },
    ]);
    const card = usersMessage.closest<HTMLElement>('[role="alert"]')!;
    fireEvent.click(within(card).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("dana@example.invalid")).toBeInTheDocument();
  });
});
