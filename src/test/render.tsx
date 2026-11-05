import type { ReactElement, ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { render as rtlRender, type RenderOptions } from "@testing-library/react";
import { theme } from "@/theme";

/**
 * Every Mantine component calls useMantineTheme, which throws outside a
 * MantineProvider. Tests that render a component directly therefore fail the
 * moment that component starts using Mantine primitives — which is what
 * happened to the legal documents and the log period picker during the
 * shadcn-to-Mantine conversion.
 *
 * Re-export everything from @testing-library/react so a test file only has to
 * change its import path, and use the real app theme so tests see the same
 * default props (radius, fonts, Card variants) that production does.
 */
function Providers({ children }: { children: ReactNode }) {
  return <MantineProvider theme={theme}>{children}</MantineProvider>;
}

function render(ui: ReactElement, options?: Omit<RenderOptions, "wrapper">) {
  return rtlRender(ui, { wrapper: Providers, ...options });
}

export * from "@testing-library/react";
export { render };
