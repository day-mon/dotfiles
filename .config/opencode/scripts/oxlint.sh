#!/bin/sh
# Start oxlint LSP. Use the project's .oxlintrc.json when present; otherwise
# use the global rules (type-aware only when tsgolint exists).
if [ "$#" -gt 0 ]; then
  exec bun x --bun oxlint "$@"
fi

dir=$(pwd)
d=$dir
while [ "$d" != "/" ]; do
  if [ -f "$d/.oxlintrc.json" ]; then
    exec bun x --bun oxlint --lsp
  fi
  d=$(dirname "$d")
done

base=/Users/dmontague/.important/dotfiles/.config/opencode
cfg="$base/oxlint.global.json"
d=$dir
while [ "$d" != "/" ]; do
  if [ -x "$d/node_modules/.bin/tsgolint" ] || [ -x "$d/node_modules/.bin/oxlint-tsgolint" ]; then
    break
  fi
  d=$(dirname "$d")
done
if [ "$d" = "/" ] && ! command -v tsgolint >/dev/null 2>&1; then
  cfg="$base/oxlint.global.untyped.json"
fi
exec bun x --bun oxlint -c "$cfg" --lsp
