import {
  ShellSyntax,
  type ShellCommand,
} from "./node_modules/@effected/shell/index.js"
import { Option } from "effect"

export type GuardKind = "grep" | "find" | "rg-replace" | "rg-follow"

export interface GuardResult {
  kind: GuardKind
  message: string
}

const GREP_MESSAGE =
  "Blocked: bare `grep` is disabled. Use `rg` (ripgrep) or the built-in grep tool instead. " +
  '`rg` is recursive by default and respects .gitignore: `rg -n "pattern" path`, `rg -g \'*.ts\' "pattern"`. ' +
  "Never pass `-r` to `rg` (it means --replace). Need GNU grep? Call `/usr/bin/grep` directly."

const FIND_MESSAGE =
  "Blocked: bare `find` is disabled. Use `fd` or the built-in glob tool instead. " +
  "Examples: `fd -t f`, `fd -e ts`, `fd -g '*.json' path`. Add `-H -I` to include hidden and ignored files. " +
  "Need GNU find? Call `/usr/bin/find` directly."

const RG_REPLACE_MESSAGE =
  "Blocked: `rg -r` means --replace, not recursive. ripgrep is recursive by default. " +
  "Drop `-r` and rerun; use `rg --replace` explicitly if you really meant replacement."

const RG_FOLLOW_MESSAGE =
  "Blocked: `rg -L` means --follow, not --files-without-match. " +
  "Use `--files-without-match` or `--follow` explicitly."

const RG_SHORT_VALUE_FLAGS = new Set([
  "e",
  "f",
  "g",
  "t",
  "T",
  "A",
  "B",
  "C",
  "m",
  "d",
  "E",
  "M",
  "j",
  "r",
])

const RG_LONG_VALUE_FLAGS = new Set([
  "--regexp",
  "--file",
  "--glob",
  "--iglob",
  "--type",
  "--type-not",
  "--after-context",
  "--before-context",
  "--context",
  "--max-count",
  "--max-depth",
  "--encoding",
  "--max-columns",
  "--threads",
  "--replace",
])

function literalArgs(command: ShellCommand): Array<string | null> {
  return command.args.map((word) => Option.getOrNull(word.literal))
}

function hasShortFlag(
  args: ReadonlyArray<string | null>,
  target: string,
): boolean {
  let i = 0
  while (i < args.length) {
    const token = args[i]
    if (token === null) {
      i++
      continue
    }
    if (token === "--") break
    if (token === "-") {
      i++
      continue
    }
    if (token.startsWith("--")) {
      if (!token.includes("=") && RG_LONG_VALUE_FLAGS.has(token)) i++
      i++
      continue
    }
    if (!token.startsWith("-")) {
      i++
      continue
    }

    const chars = token.slice(1)
    for (let j = 0; j < chars.length; j++) {
      const ch = chars[j]
      if (ch === target) return true
      if (RG_SHORT_VALUE_FLAGS.has(ch)) {
        if (j === chars.length - 1) i++
        break
      }
    }
    i++
  }
  return false
}

export function checkCommand(command: string): GuardResult | null {
  const commands = ShellSyntax.parse(command).allCommands().commands()

  for (const cmd of commands) {
    const name = Option.getOrNull(cmd.name)
    if (name === "grep" || name === "egrep" || name === "fgrep") {
      return { kind: "grep", message: GREP_MESSAGE }
    }
    if (name === "find") {
      return { kind: "find", message: FIND_MESSAGE }
    }
    if (name === "rg") {
      const args = literalArgs(cmd)
      if (hasShortFlag(args, "r"))
        return { kind: "rg-replace", message: RG_REPLACE_MESSAGE }
      if (hasShortFlag(args, "L"))
        return { kind: "rg-follow", message: RG_FOLLOW_MESSAGE }
    }
  }

  return null
}
