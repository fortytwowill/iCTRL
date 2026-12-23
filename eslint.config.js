import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "**/._*", ".source-aware"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // eslint-plugin-react-hooks 7 promotes the React Compiler rules to
      // errors, and this codebase syncs state in effects by design (26 sites:
      // settings forms, picker state, auth bootstrapping). Kept at warn so
      // the signal stays visible; tightening them means refactoring those
      // components, which is its own change, not a dependency bump.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/static-components": "warn",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // Without a host, a test server takes the IPv6 wildcard while tests call
    // 127.0.0.1. Another program holding that port on IPv4 then gets the
    // request, and the test times out or reads a stranger's 404 at random.
    files: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='listen'][arguments.0.value=0]:not([arguments.1.value=/^(127\\.0\\.0\\.1|::1)$/])",
          message: 'Bind test servers to loopback: listen(0, "127.0.0.1", ...).',
        },
      ],
    },
  },
);
