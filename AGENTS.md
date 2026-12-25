# Agents

| Agent | Module | Owns | Branch | Tools |
|---|---|---|---|---|
| inbox-connector-dev | M1 | src/connectors, tests/unit/connectors | feature/m1-inbox | Read Write Edit Glob Grep Bash |
| etl-regex-engineer | M2, M3 | src/extractors, src/etl and their tests | feature/m2-m3-extraction-etl | same |
| ui-ux-designer | M4 | src/ui, tests/unit/ui | feature/m4-ui | same |
| remotion-3d-renderer | M5 | src/renderer, public/globe, tests/unit/renderer | feature/m5-renderer | same |
| qa-perf-reviewer | review | nothing | integrated tree | Read Glob Grep |

Orchestrator owns: contracts, package and tool config, src/app, src/persistence, src/shared, scripts,
data, docs, integration tests, e2e, performance tests, release.

## Context each agent needs
CLAUDE.md, ARCHITECTURE.md, its definition, the contracts, and for M1-M3 the mock inbox and
expected outcomes. Nothing else from the conversation.

## Isolation
`isolation: worktree`, based on local HEAD (`worktree.baseRef: head`), so commit shared work before
spawning. Agents switch to their named branch, commit there, and never merge or push. Each worktree
runs `npm ci` first. No two agents share mutable files.

## Handoff
The exact headings at the end of each agent definition. SubagentStop flags a missing handoff.

## Contract and dependency changes
Agent proposes -> orchestrator assesses -> user approves (contracts) -> orchestrator edits, locks,
commits -> affected agents rebase.

## Review
Orchestrator reads each diff and reruns checks before merging into integration. QA then reviews the
integrated tree with fresh context. Every FAIL is fixed and rechecked.
