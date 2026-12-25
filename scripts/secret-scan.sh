#!/usr/bin/env bash
# Scans every file git would commit, plus history. Fails closed if gitleaks is missing.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/env.sh
command -v gitleaks >/dev/null || { echo "gitleaks not installed" >&2; exit 1; }

envfiles=$(git ls-files -co --exclude-standard | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' || true)
[ -z "$envfiles" ] || { echo "env files would be committed: $envfiles" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git ls-files -co --exclude-standard -z | while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue
  mkdir -p "$tmp/$(dirname "$f")"
  cp "$f" "$tmp/$f"
done
gitleaks dir "$tmp" --config .gitleaks.toml --redact --no-banner
if git rev-parse --verify -q HEAD >/dev/null; then
  gitleaks git . --config .gitleaks.toml --redact --no-banner
fi
