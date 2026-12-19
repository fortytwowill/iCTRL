import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
import App from "./App";
import { theme } from "./theme";
import "@/i18n";
import surfaces from "./components/ui/surfaces.module.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Without an explicit default the toggle in theme-toggle.tsx had no
        baseline to switch against; "auto" follows the OS until the user picks. */}
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <Notifications classNames={{ root: surfaces.toasts }} />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MantineProvider>
  </StrictMode>,
);
