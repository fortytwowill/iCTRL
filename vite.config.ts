import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
 server: {
 host: "::",
 allowedHosts: ['localhost', '192.168.1.69', '192.168.1.77', '100.96.105.10'],
 port: 8080,
 hmr: {
 overlay: false,
 clientPort: 8080,
 protocol: 'ws',
 },
 proxy: {
 '/api': {
 target: "http://localhost:3101",
 changeOrigin: true,
 },
 },
},
 plugins: [
   // Polyfill Node.js built-ins (Buffer, stream, zlib, etc.) required by ExcelJS
   // ExcelJS is a Node-first library; this plugin makes it work in the browser.
   nodePolyfills({
     globals: {
       Buffer: true,
       process: true,
     },
   }),
   react(),
 ].filter(Boolean),
 resolve: {
   alias: {
     "@": path.resolve(__dirname, "./src"),
   },
   // Without this, dev-mode pre-bundling can hand some dependencies their own
   // copy of React while the app source gets another, and every hook call
   // throws "Invalid hook call". The production build dedupes on its own, so
   // this only shows up under `pnpm dev`.
   dedupe: ["react", "react-dom"],
 },
 // Both are only imported from lazily-loaded routes, so Vite discovered them
 // after the first page load, re-optimized, and briefly served modules from
 // two different dependency generations - which means two copies of React and
 // an "Invalid hook call" on a blank page. Declaring them up front keeps the
 // first optimize pass complete.
 optimizeDeps: {
   include: ["@mantine/form", "motion/react"],
 },
}));
