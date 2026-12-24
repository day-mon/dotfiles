import { base, typescript, vitest } from "@day-mon/oxlint-config"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [base, typescript, vitest],
  ignorePatterns: ["server/pricing/models.generated.ts"],
  overrides: [
    {
      files: ["server/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { patterns: ["**/gui/**", "@opencode/ui", "@rune/*"] },
        ],
      },
    },
    {
      files: ["gui/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: ["**/server/**", "effect", "effect/*", "bun:*", "node:*"],
          },
        ],
      },
    },
    {
      files: ["contracts/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          { patterns: ["**/gui/**", "**/server/**"] },
        ],
      },
    },
  ],
})
