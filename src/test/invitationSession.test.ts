import type { Session } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { doesSessionMatchInvitation } from "@/lib/invitationSession";

function createSession(overrides?: Partial<Session>): Session {
  return {
    access_token: "access-token",
    refresh_token: "refresh-token",
    expires_in: 3600,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: "user-1",
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  } as Session;
}

describe("doesSessionMatchInvitation", () => {
  it("returns true when the current session already has the invitation token", () => {
    const session = createSession({
      user: {
        ...createSession().user,
        user_metadata: { invitation_token: "invite-token" },
      },
    });

    expect(doesSessionMatchInvitation(session, "invite-token", "other-access-token")).toBe(true);
  });

  it("returns true when the callback access token already matches the current session", () => {
    const session = createSession({ access_token: "callback-access-token" });

    expect(doesSessionMatchInvitation(session, "other-token", "callback-access-token")).toBe(true);
  });

  it("returns false when the current session belongs to a different invitation", () => {
    const session = createSession({
      access_token: "old-access-token",
      user: {
        ...createSession().user,
        user_metadata: { invitation_token: "old-token" },
      },
    });

    expect(doesSessionMatchInvitation(session, "new-token", "new-access-token")).toBe(false);
  });

  it("returns false when there is no current session", () => {
    expect(doesSessionMatchInvitation(null, "invite-token", "callback-access-token")).toBe(false);
  });
});
