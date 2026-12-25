#!/usr/bin/env bash
# Every mandatory check. Exits nonzero if any fails. Full output: .claude/.state/verify.log
set -uo pipefail
cd "$(dirname "$0")/.."
. scripts/env.sh
mkdir -p .claude/.state
log=.claude/.state/verify.log
: >"$log"
failed=()

run() {
  local name=$1
  shift
  echo "== $name" >>"$log"
  if "$@" >>"$log" 2>&1; then echo "PASS $name" | tee -a "$log"; else
    echo "FAIL $name" | tee -a "$log"
    failed+=("$name")
  fi
}

run settings-json jq empty .claude/settings.json
run typecheck npm run -s typecheck
run lint npm run -s lint
run format npm run -s format:check
run unit-tests npm run -s test:unit
run integration-tests npm run -s test:integration
run build npm run -s build
run secret-scan bash scripts/secret-scan.sh
run boundaries node scripts/check-boundaries.mjs
run contracts-lock node scripts/contracts-lock.mjs
run file-size node scripts/check-file-size.mjs

if [ ${#failed[@]} -gt 0 ]; then
  echo "verify failed: ${failed[*]}" >&2
  exit 1
fi
echo "verify passed"
