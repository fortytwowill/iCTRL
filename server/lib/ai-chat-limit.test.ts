// @vitest-environment node
import { describe, expect, it } from "vitest";
import { takeChatSlot, type ChatSlot } from "./ai-chat-limit.js";

function release(slot: ChatSlot): void {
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
