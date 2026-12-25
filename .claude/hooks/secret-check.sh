#!/usr/bin/env bash
# PreToolUse (Bash): scans for secrets before any git commit or push.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
. scripts/env.sh
command=$(jq -r '.tool_input.command // ""') || exit 2
echo "$command" | grep -Eq '\bgit\b.*\b(commit|push)\b' || exit 0
bash scripts/secret-scan.sh >&2 || { echo "Secret scan failed; commit/push blocked." >&2; exit 2; }
