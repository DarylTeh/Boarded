#!/usr/bin/env bash
# PreToolUse (Edit|Write): enforces contract protection, agent ownership and "no work on main".
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
. scripts/env.sh
node .claude/hooks/guard-write.mjs || exit 2
