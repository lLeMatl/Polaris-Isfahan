import globals from "globals";

const RULES = {
  "no-undef": "error",
  "no-dupe-keys": "error",
  "no-unreachable": "error",
  "no-const-assign": "error",
  "no-import-assign": "error",
  "no-redeclare": "error",
};

export default [
  {
    ignores: ["dist/**", ".dev/**", ".e2e-*/**", "_site/**", "node_modules/**", "test-results/**"],
  },
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser },
    },
    rules: RULES,
  },
  {
    files: ["scripts/**/*.mjs", "tests/unit/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: RULES,
  },
  {
    // page.evaluate() / frame.evaluate() callbacks execute inside Chromium.
    files: ["tests/e2e/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node, ...globals.browser },
    },
    rules: RULES,
  },
];
