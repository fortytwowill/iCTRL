import { beforeEach, describe, expect, it, vi } from "vitest";

const fresh = () => import("@/lib/staleChunk");

describe("the reload for a new release", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("reloads once, not again straight after", async () => {
    const { reloadForNewRelease, isReloadingForNewRelease } = await fresh();
    const reload = vi.fn();
    expect(isReloadingForNewRelease()).toBe(false);
    reloadForNewRelease(reload);
    reloadForNewRelease(reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(isReloadingForNewRelease()).toBe(true);
  });

  it("reloads again once the window has passed", async () => {
    const { reloadForNewRelease } = await fresh();
    const reload = vi.fn();
    reloadForNewRelease(reload);
    const later = Date.now() + 61_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    reloadForNewRelease(reload);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does nothing while offline", async () => {
    const { reloadForNewRelease, isReloadingForNewRelease } = await fresh();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const reload = vi.fn();
    reloadForNewRelease(reload);
    expect(reload).not.toHaveBeenCalled();
    expect(isReloadingForNewRelease()).toBe(false);
  });
});
