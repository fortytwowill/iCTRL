import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";

// jsdom lacks matchMedia; install a controllable fake so tests can emulate
// the operating-system colour-scheme preference and notify its listeners.
function useSystemDark(initial: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  let matches = initial;
  const mediaQuery = "(prefers-color-scheme: dark)";
  const mediaList = {
    get matches() {
      return matches;
    },
    media: mediaQuery,
    onchange: null,
    // next-themes subscribes via the deprecated MediaQueryList API; route
    // both listener styles into one set.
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
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) =>
      query === mediaQuery ? mediaList : { ...mediaList, media: query },
  });
  return {
    setSystemDark(next: boolean) {
      matches = next;
      listeners.forEach((cb) => cb({ matches: next }));
    },
  };
}

function renderToggle() {
  return render(
    <ThemeProvider attribute="class" defaultTheme="system">
      <ThemeToggle />
    </ThemeProvider>,
  );
}

const pressed = (name: string) =>
  expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
const unpressed = (name: string) =>
  expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.className = "";
});

describe("ThemeToggle", () => {
  it("shows System selected by default and resolves the page from the OS preference", () => {
    useSystemDark(false);
    renderToggle();

    pressed("System");
    unpressed("Light");
    unpressed("Dark");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("System follows OS preference changes while staying selected", () => {
    const system = useSystemDark(false);
    renderToggle();

    fireEvent.click(screen.getByRole("button", { name: "System" }));
    expect(document.documentElement).not.toHaveClass("dark");

    act(() => {
      system.setSystemDark(true);
    });
    expect(document.documentElement).toHaveClass("dark");
    pressed("System");

    act(() => {
      system.setSystemDark(false);
    });
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("explicit Light persists across reload and overrides a dark OS preference", () => {
    const system = useSystemDark(false);
    renderToggle();

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(window.localStorage.getItem("theme")).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");

    cleanup();
    system.setSystemDark(true);
    renderToggle();

    pressed("Light");
    unpressed("System");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("explicit Dark persists across reload under a light OS preference", () => {
    useSystemDark(false);
    renderToggle();

    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement).toHaveClass("dark");

    cleanup();
    renderToggle();

    pressed("Dark");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("explicit Light is not overridden by an OS change while mounted", () => {
    const system = useSystemDark(false);
    renderToggle();

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement).not.toHaveClass("dark");

    act(() => {
      system.setSystemDark(true);
    });

    expect(document.documentElement).not.toHaveClass("dark");
    pressed("Light");
  });

  it("explicit Dark is not overridden by an OS change while mounted", () => {
    const system = useSystemDark(true);
    renderToggle();

    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement).toHaveClass("dark");

    act(() => {
      system.setSystemDark(false);
    });

    expect(document.documentElement).toHaveClass("dark");
    pressed("Dark");
  });

  it("an invalid stored value falls back to System", () => {
    useSystemDark(false);
    window.localStorage.setItem("theme", "blue");
    renderToggle();

    pressed("System");
  });
});
