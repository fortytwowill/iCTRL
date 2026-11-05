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
 },
}));
