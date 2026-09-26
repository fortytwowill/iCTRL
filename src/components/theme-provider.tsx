import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ThemeProviderProps } from "next-themes";

// next-themes passes unknown stored values through unvalidated (they end up
// as garbage classes on <html>). Strip anything but the supported modes
// before the provider reads storage, so an invalid value resolves exactly
// like an absent one (defaultTheme).
const VALID_THEMES: Record<string, true> = {
  light: true,
  dark: true,
  system: true,
};

export function ThemeProvider({ children, storageKey = "theme", ...props }: ThemeProviderProps) {
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(storageKey);
    // hasOwnProperty call form: keys like "constructor"/"__proto__" would
    // truthy-hit the prototype chain and slip through as "valid".
    if (stored !== null && !Object.prototype.hasOwnProperty.call(VALID_THEMES, stored)) {
      window.localStorage.removeItem(storageKey);
    }
  }
  return (
    <NextThemesProvider storageKey={storageKey} {...props}>
      {children}
    </NextThemesProvider>
  );
}
