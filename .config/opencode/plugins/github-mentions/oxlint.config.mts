import {
  base,
  betterResult,
  cloudflare,
  landmines,
  typescript,
  vitest,
} from "@day-mon/oxlint-config"
import { defineConfig } from "oxlint"

const quality = cloudflare.jsPlugins?.filter(
  (entry) => typeof entry !== "string" && entry.name === "quality",
)
const qualityRules = Object.entries(cloudflare.rules ?? {})

export default defineConfig({
  extends: [base, typescript, betterResult, vitest, landmines],
  options: { typeAware: true, typeCheck: true },
  categories: { correctness: "error", suspicious: "warn" },
  plugins: ["import"],
  jsPlugins: [...(quality ?? []), "./lint/ownership.ts"],
  rules: {
    ...Object.fromEntries(
      qualityRules.filter(([rule]) => rule.startsWith("quality/")),
    ),
    "import/no-cycle": "error",
    "import/no-absolute-path": "error",
    "typescript/unbound-method": "error",
    "no-void": "error",
    "no-restricted-globals": [
      "error",
      { name: "fetch", message: "Use the GitHub client." },
    ],
    "ownership/no-promise-field": "error",
    "max-lines": [
      "error",
      { max: 650, skipBlankLines: true, skipComments: true },
    ],
  },
  overrides: [
    {
      files: ["tests/fixtures.ts"],
      rules: { "no-empty-pattern": "off" },
    },
    {
      files: ["**/*.service.ts", "**/*.repository.ts"],
      rules: { "ownership/no-free-functions": "error" },
    },
    {
      files: ["gui/**/*.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: ["**/server/**", "effect", "effect/*", "node:*", "bun:*"],
          },
        ],
      },
    },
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
