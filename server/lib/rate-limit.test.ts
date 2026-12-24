// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { takeAccountMailSlot, takeChatSlot, takeDeploymentMailSlot, takeInvitationSlot, takeStockAlertSlot, type Slot } from "./rate-limit.js";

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

describe("takeDeploymentMailSlot", () => {
  const DAY = 24 * 3_600_000;
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  let days = 1000;
  function taken(now: number): number {
    let sent = 0;
    while (sent < 5000 && "release" in takeDeploymentMailSlot(now)) sent++;
    return sent;
  }

  it.each([
    [undefined, 500],
    ["3", 3],
    ["0", 0],
    ["lots", 500],
    ["-1", 500],
  ])("with ORGANIZATION_MAIL_DAILY_LIMIT=%s allows %i messages a day in total", (value, allowed) => {
    // The count is shared by the whole process, so each case starts on a later day.
    const start = (days += 10) * DAY;
    vi.stubEnv("ORGANIZATION_MAIL_DAILY_LIMIT", value);

    expect(taken(start)).toBe(allowed);
    expect(taken(start + DAY - 1)).toBe(0);
    expect(taken(start + DAY)).toBe(allowed);
  });
});

describe("takeAccountMailSlot", () => {
  const HOUR = 3_600_000;

  it("allows an address five messages of each kind an hour, however it is spelled", () => {
    for (let i = 0; i < 5; i++) release(takeAccountMailSlot("reset", "Owner@Example.test", 0));

    expect(takeAccountMailSlot("reset", " owner@example.test", HOUR - 1)).toHaveProperty("refusal");
    // Another kind and another address have their own count.
    release(takeAccountMailSlot("magic-link", "owner@example.test", HOUR - 1));
    release(takeAccountMailSlot("reset", "else@example.test", HOUR - 1));
    release(takeAccountMailSlot("reset", "owner@example.test", HOUR));
  });
});
