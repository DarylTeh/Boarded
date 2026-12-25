#!/usr/bin/env bash
# Stop hook: exit 2 blocks completion. After 3 consecutive failures it releases with a warning
# so an unfixable defect is reported instead of looping (circuit breaker).
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
. scripts/env.sh
cat >/dev/null
mkdir -p .claude/.state
counter=.claude/.state/stop-failures
if out=$(bash scripts/verify.sh 2>&1); then
  rm -f "$counter"
  exit 0
fi
n=$(($(cat "$counter" 2>/dev/null || echo 0) + 1))
echo "$n" >"$counter"
if [ "$n" -ge 3 ]; then
  rm -f "$counter"
  echo '{"systemMessage":"BOARDED: verification STILL FAILING after 3 attempts. Work is NOT verified; see .claude/.state/verify.log"}'
  exit 0
fi
{
  echo "$out"
  echo "Fix the failures (attempt $n of 3). Details: .claude/.state/verify.log"
} >&2
exit 2
