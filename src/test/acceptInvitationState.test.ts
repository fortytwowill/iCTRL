import { describe, expect, it } from "vitest";
import { isInvitationCompletionSuccessful } from "@/lib/acceptInvitationState";

describe("isInvitationCompletionSuccessful", () => {
  it("returns true when invitation is accepted and profile matches submitted data", () => {
    expect(
      isInvitationCompletionSuccessful({
        invitationStatus: "accepted",
        invitedOrganizationId: "org-1",
        profileOrganizationId: "org-1",
        profileFullName: "Rick Example",
        submittedFullName: "Rick Example",
      })
    ).toBe(true);
  });

  it("returns false when invitation is still pending", () => {
    expect(
      isInvitationCompletionSuccessful({
        invitationStatus: "pending",
        invitedOrganizationId: "org-1",
        profileOrganizationId: "org-1",
        profileFullName: "Rick Example",
        submittedFullName: "Rick Example",
      })
    ).toBe(false);
  });

  it("returns false when the profile belongs to a different organization", () => {
    expect(
      isInvitationCompletionSuccessful({
        invitationStatus: "accepted",
        invitedOrganizationId: "org-1",
        profileOrganizationId: "org-2",
        profileFullName: "Rick Example",
        submittedFullName: "Rick Example",
      })
    ).toBe(false);
  });

  it("returns false when the stored profile name does not match the submitted name", () => {
    expect(
      isInvitationCompletionSuccessful({
        invitationStatus: "accepted",
        invitedOrganizationId: "org-1",
        profileOrganizationId: "org-1",
        profileFullName: "Rick Example",
        submittedFullName: "Other Name",
      })
    ).toBe(false);
  });
});
