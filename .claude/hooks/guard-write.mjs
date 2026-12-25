import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const target = input.tool_input?.file_path;
if (!target) process.exit(0);

const file = resolve(input.cwd ?? '.', target);
let dir = dirname(file);
while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
const git = (...args) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

let top;
let branch;
try {
  top = git('rev-parse', '--show-toplevel');
  branch = git('branch', '--show-current');
} catch {
  process.exit(0); // not in a repository
}
// Compare canonical paths: Windows 8.3 short names would otherwise look outside the repository.
const canonical = resolve(realpathSync.native(dir), relative(dir, file));
const path = relative(realpathSync.native(top), canonical).replaceAll('\\', '/');
if (path.startsWith('..')) process.exit(0);

const OWNED = {
  'inbox-connector-dev': ['src/connectors/', 'tests/unit/connectors/'],
  'etl-regex-engineer': ['src/extractors/', 'src/etl/', 'tests/unit/extractors/', 'tests/unit/etl/'],
  'ui-ux-designer': ['src/ui/', 'tests/unit/ui/'],
  'remotion-3d-renderer': ['src/renderer/', 'tests/unit/renderer/'],
  'qa-perf-reviewer': [],
};

let reason = null;
if (branch === 'main') reason = 'Direct work on main is prohibited. Switch to a feature branch.';
else if (path.startsWith('src/shared/contracts/') || path === 'contracts.lock') {
  if (input.agent_type || !existsSync(resolve(top, '.claude/.state/contract-change-approved')))
    reason = 'Shared contracts are frozen. Propose the change in your handoff; it needs user approval.';
} else if (Object.hasOwn(OWNED, input.agent_type ?? '')) {
  if (!OWNED[input.agent_type].some((p) => path.startsWith(p)))
    reason = `${input.agent_type} may not write ${path}. Request it from the orchestrator.`;
}

if (reason)
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
