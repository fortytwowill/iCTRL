import { describe, expect, it, vi } from "vitest";

describe("i18n init with throwing localStorage getter", () => {
  it("imports cleanly and translates when accessing localStorage throws", async () => {
    const globalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const hasWindow = typeof window !== "undefined";
    const windowDescriptor = hasWindow
      ? Object.getOwnPropertyDescriptor(window, "localStorage")
      : undefined;

    const throwing: PropertyDescriptor = {
      configurable: true,
      get() {
        throw new Error("denied");
      },
    };
    try {
      Object.defineProperty(globalThis, "localStorage", throwing);
      if (hasWindow && (window as unknown) !== (globalThis as unknown)) {
        Object.defineProperty(window, "localStorage", throwing);
      }
      vi.resetModules();
      // Dynamic import required: static import would evaluate before the throwing getter is installed.
      const { default: i18n } = await import("@/i18n");
      expect(i18n.t("misc.loading")).toBe("Loading iCTRL...");
    } finally {
      vi.resetModules();
      if (globalDescriptor) {
        Object.defineProperty(globalThis, "localStorage", globalDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
      if (hasWindow && (window as unknown) !== (globalThis as unknown)) {
        if (windowDescriptor) {
          Object.defineProperty(window, "localStorage", windowDescriptor);
        } else {
          delete (window as unknown as Record<string, unknown>).localStorage;
        }
      }
    }
  });
});
