// @vitest-environment node
import { describe, expect, it } from "vitest";
import { takeChatSlot, takeInvitationSlot, takeStockAlertSlot, type Slot } from "./rate-limit.js";

function release(slot: Slot): void {
  if ("refusal" in slot) throw new Error(slot.refusal);
  slot.release();
}

describe("takeChatSlot", () => {
  it("still counts an answer that has been running for longer than the window", () => {
    const first = takeChatSlot("slow", "org", 0);
    const second = takeChatSlot("slow", "org", 0);

    // Past the window, where idle entries are dropped.
    expect(takeChatSlot("slow", "org", 120_000)).toHaveProperty("refusal");

    release(first);
    release(second);
    release(takeChatSlot("slow", "org", 120_000));
  });
});

describe("takeInvitationSlot", () => {
  const HOUR = 3_600_000;

  it("allows a member thirty an hour, whichever organisation they invite to", () => {
    for (let i = 0; i < 30; i++) release(takeInvitationSlot("inviter", `org-${i}`, 0));

    expect(takeInvitationSlot("inviter", "another-org", HOUR - 1)).toHaveProperty("refusal");
    release(takeInvitationSlot("inviter", "another-org", HOUR));
  });

  it("caps an organisation at a hundred a day, however many administrators send", () => {
    const start = 10 * HOUR;
    for (let i = 0; i < 100; i++) release(takeInvitationSlot(`admin-${i % 5}`, "big-org", start));

    // Still counted after the hourly window and the sweep of idle entries.
    expect(takeInvitationSlot("newcomer", "big-org", start + 2 * HOUR)).toHaveProperty("refusal");
    release(takeInvitationSlot("newcomer", "big-org", start + 24 * HOUR));
  });
});

describe("takeStockAlertSlot", () => {
  it("caps an organisation's channel at two hundred messages a day", () => {
    const HOUR = 3_600_000;
    const start = 100 * HOUR;
    for (let i = 0; i < 200; i++) release(takeStockAlertSlot("noisy", "SMS", start + Math.floor(i / 60) * HOUR));

    expect(takeStockAlertSlot("noisy", "SMS", start + 5 * HOUR)).toHaveProperty("refusal");
    release(takeStockAlertSlot("noisy", "email", start + 5 * HOUR));
    release(takeStockAlertSlot("noisy", "SMS", start + 24 * HOUR));
  });
});
