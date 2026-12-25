#!/usr/bin/env bash
# SubagentStop hook: records the finished agent and reminds the orchestrator. Never blocks.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
. scripts/env.sh
node .claude/hooks/subagent-report.mjs
