import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * The dev server's own port, and the API it proxies to. Both are overridable
 * so a second stack can run beside a developer's: the visual lane starts its
 * own web and API pair, and with the ports fixed it could not run at all
 * while `bun run dev` held 8080 and 3101.
 */
const WEB_PORT = Number(process.env.VITE_WEB_PORT ?? 8080);
const API_PROXY_TARGET = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:3101";

/**
 * This machine only by default. To test from a phone or another computer, set
 * VITE_HOST (for example 0.0.0.0) and, when it is opened by name, list that name
 * in VITE_ALLOWED_HOSTS. Vite always allows localhost and IP addresses.
 */
const WEB_HOST = process.env.VITE_HOST || "localhost";
const ALLOWED_HOSTS = (process.env.VITE_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig(({ mode }) => ({
  server: {
    host: WEB_HOST,
    allowedHosts: ALLOWED_HOSTS,
    port: WEB_PORT,
    hmr: {
      overlay: false,
      clientPort: WEB_PORT,
      protocol: "ws",
    },
    proxy: {
      "/api": {
        target: API_PROXY_TARGET,
        changeOrigin: true,
      },
    },
  },
  plugins: [
    // exceljs gets its Buffer global from src/lib/buffer-shim.ts, imported
    // before ExcelJS in exportExcel.ts. The old vite-plugin-node-polyfills was
    // dropped: its crypto polyfill chain (crypto-browserify) is the only path
    // to elliptic, which carries the unfixed GHSA-848j-6mx2-7j84 advisory.
    react(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
    // Without this, dev-mode pre-bundling can hand some dependencies their own
    // copy of React while the app source gets another, and every hook call
    // throws "Invalid hook call". The production build dedupes on its own, so
    // this only shows up under `bun run dev`.
    dedupe: ["react", "react-dom"],
  },
  // Dev-mode dependency pre-bundling, and the reason this block exists.
  //
  // Vite's first optimize pass only sees what it can crawl from index.html.
  // Every route in src/App.tsx is React.lazy, so a dependency used by just one
  // route was discovered on first navigation instead - at which point Vite
  // re-optimizes and reloads, and for a moment serves modules from two
  // dependency generations at once. Two generations means two copies of React,
  // which means "Invalid hook call" and a blank page.
  //
  // `entries` is the fix that scales: it makes Vite crawl every source file at
  // startup, so each lazy route's imports are in the first pass and there is
  // no second generation to fall between. `include` then names the two that
  // actually caused blank pages (@mantine/form on /login, qrcode.react on the
  // dashboard QR dialog) so a regression fails loudly
  // against a named list rather than silently.
  //
  // Verify after adding a dependency to any lazy route: delete
  // node_modules/.vite, run `bun run dev`, visit every route, and confirm the dev
  // server never logs "new dependencies optimized".
  //
  // None of this affects `bun run build`, which crawls the whole graph anyway.
  optimizeDeps: {
    entries: ["index.html", "src/**/*.{ts,tsx}"],
    include: ["@mantine/form", "qrcode.react"],
  },
}));
