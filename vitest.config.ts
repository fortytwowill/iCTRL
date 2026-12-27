import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        // localStorage requires a non-opaque origin (about:blank omits it).
        url: "http://localhost/",
      },
    },
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // Server tests opt into the node environment with a per-file
    // `// @vitest-environment node` pragma.
    include: ["src/**/*.{test,spec}.{ts,tsx}", "server/**/*.{test,spec}.ts", "shared/**/*.test.ts", "scripts/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
});
