import { describe, expect, it } from "vitest";
import {
  buildConsumedInvitationMetadata,
  hasInvitationMetadata,
} from "../../supabase/functions/accept-invitation/invitationMetadata";

describe("hasInvitationMetadata", () => {
  it("returns true when invite-specific metadata is present", () => {
    expect(
      hasInvitationMetadata({
        invitation_token: "invite-token",
        full_name: "Invited User",
      })
    ).toBe(true);
  });

  it("returns false for unrelated metadata", () => {
    expect(
      hasInvitationMetadata({
        full_name: "Invited User",
        theme: "light",
      })
    ).toBe(false);
  });
});

describe("buildConsumedInvitationMetadata", () => {
  it("nulls invite-specific fields while preserving unrelated metadata", () => {
    expect(
      buildConsumedInvitationMetadata({
        invitation_token: "invite-token",
        invited_org_id: "org-1",
        invited_org_name: "Warehouse",
        invited_role: "user",
        invited_by_name: "Admin",
        theme: "light",
      })
    ).toMatchObject({
      invitation_token: null,
      invited_org_id: null,
      invited_org_name: null,
      invited_role: null,
      invited_by_name: null,
      theme: "light",
    });
  });

  it("keeps the resolved full name when consuming metadata", () => {
    expect(
      buildConsumedInvitationMetadata(
        {
          invitation_token: "invite-token",
          full_name: "Old Name",
        },
        "New Name"
      )
    ).toMatchObject({
      full_name: "New Name",
      invitation_token: null,
    });
  });
});
