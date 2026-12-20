#!/bin/sh
# Format one file with oxfmt, honoring the nearest project config.
# OpenCode passes the edited file as $1; run from the config's directory so
# bun resolves the project-local oxfmt install.
set -e
file=$1
case "$file" in
  /*) ;;
  *) file="$(pwd)/$file" ;;
esac
dir=$(dirname "$file")
while [ "$dir" != "/" ]; do
  for name in oxfmt.config.json .oxfmtrc.json; do
    if [ -f "$dir/$name" ]; then
      cd "$dir"
      exec bun x --bun oxfmt -c "$dir/$name" "$file"
    fi
  done
  dir=$(dirname "$dir")
done
exec bun x --bun oxfmt -c /Users/dmontague/.important/dotfiles/.config/opencode/oxfmt.global.json "$file"
