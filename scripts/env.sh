# Sourced by scripts and hooks: finds tools installed under ~/tools when not already on PATH.
if ! command -v node >/dev/null 2>&1; then
  for d in "$HOME"/tools/node-v24*; do [ -d "$d" ] && PATH="$d:$PATH"; done
fi
PATH="$PATH:$HOME/tools/bin"
export PATH
