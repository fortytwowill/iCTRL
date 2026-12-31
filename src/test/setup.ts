import i18n, { i18nReady } from "@/i18n";

await i18nReady;
await i18n.changeLanguage("en");

// jest-dom 8's root entry augments Jest's `expect`; the /vitest entry is the
// one that extends vitest's expect with the same matchers.
import "@testing-library/jest-dom/vitest";

// Node ≥22 exposes an experimental global `localStorage` getter that returns
// undefined without --localstorage-file, shadowing jsdom's Storage in this
// environment. Install a Map-backed Web Storage implementation so tests get
// the browser contract (getItem/setItem/removeItem/clear/key/length).
class MemoryStorage {
  #store = new Map<string, string>();

  get length() {
    return this.#store.size;
  }

  key(index: number) {
    return [...this.#store.keys()][index] ?? null;
  }

  getItem(key: string) {
    return this.#store.has(key) ? this.#store.get(key)! : null;
  }

  setItem(key: string, value: string) {
    this.#store.set(String(key), String(value));
  }

  removeItem(key: string) {
    this.#store.delete(key);
  }

  clear() {
    this.#store.clear();
  }
}

// Install on both the Node global (bare `localStorage` in modules) and the
// test `window` object; the targets may or may not be the same object.
// defineProperty, not assignment: jsdom 31 exposes window.localStorage as a
// getter only, so plain assignment throws in strict mode.
const storage = new MemoryStorage();
Object.defineProperty(globalThis, "localStorage", {
  value: storage,
  writable: true,
  configurable: true,
  enumerable: true,
});

// Server tests run under `// @vitest-environment node`, where this same setup
// file still executes but no `window` exists. Everything below is browser-only.
const hasWindow = typeof window !== "undefined";
if (!hasWindow) {
  // Nothing further to install for node-environment suites.
} else {
  Object.defineProperty(window, "localStorage", {
    value: storage,
    writable: true,
    configurable: true,
    enumerable: true,
  });

  // jsdom has no FontFaceSet; Mantine Textarea subscribes to its loading events.
  if (!document.fonts) {
    Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true });
  }

  // jsdom ships no ResizeObserver. Mantine's FloatingIndicator (used by Tabs,
  // SegmentedControl and the AppShell nav) constructs one in a layout effect, so
  // without this every render of those components throws an unhandled error that
  // escapes the test and can mark unrelated suites as failed.
  class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  if (!("ResizeObserver" in window)) {
    (window as unknown as Record<string, unknown>).ResizeObserver = NoopResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = NoopResizeObserver;
  }

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => {
      const listeners = new Set<(event: { matches: boolean }) => void>();
      return {
        matches: false,
        media: query,
        onchange: null,
        // Route the deprecated MediaQueryList API into the same set as
        // addEventListener so legacy-API consumers receive change events.
        addListener: (cb: (event: { matches: boolean }) => void) => {
          listeners.add(cb);
        },
        removeListener: (cb: (event: { matches: boolean }) => void) => {
          listeners.delete(cb);
        },
        addEventListener: (_: string, cb: (event: { matches: boolean }) => void) => {
          listeners.add(cb);
        },
        removeEventListener: (_: string, cb: (event: { matches: boolean }) => void) => {
          listeners.delete(cb);
        },
        dispatchEvent: () => false,
      };
    },
  });
}
