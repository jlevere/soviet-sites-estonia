import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";

export default defineConfig([
  { ignores: ["site/vendor/**"] },
  {
    files: ["**/*.js"],
    extends: [js.configs.recommended],
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-shadow": "error",
      "no-implicit-globals": "error",
      "no-unreachable-loop": "error",
      "no-unused-expressions": "error",
      "prefer-const": "error",
    },
  },
  {
    files: ["site/**/*.js"],
    languageOptions: { globals: { ...globals.browser, L: "readonly", proj4: "readonly" } },
  },
  {
    files: ["tests/**/*.js", "eslint.config.js"],
    languageOptions: { globals: globals.node },
  },
]);
