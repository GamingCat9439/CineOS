import ts from "typescript-eslint";
export default [
  {
    files: ["src/**/*.ts*", "desktop/*.cjs", "scripts/*.mjs", "tests/*.mjs"],
    languageOptions: { parser: ts.parser },
    plugins: { "@typescript-eslint": ts.plugin },
    rules: {
      "no-unreachable": "error",
      "no-duplicate-case": "error",
      "no-constant-condition": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
];
