import "@fontsource-variable/outfit";
import "@fontsource-variable/jetbrains-mono";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
import "./global.css";
import App from "./App";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { reloadForNewRelease } from "./lib/staleChunk";
import { cssVariablesResolver, theme } from "./theme";
import "@/i18n";
import surfaces from "./components/ui/surfaces.module.css";

// Vite's own event for an import that failed to load; see src/lib/staleChunk.ts.
window.addEventListener("vite:preloadError", () => reloadForNewRelease(() => window.location.reload()));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Without an explicit default the toggle in theme-toggle.tsx had no
        baseline to switch against; "auto" follows the OS until the user picks. */}
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="auto">
      <Notifications classNames={{ root: surfaces.toasts }} />
      <ErrorBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </MantineProvider>
  </StrictMode>,
);
