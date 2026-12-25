import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const agent = input.agent_type || 'unknown';
const id = input.agent_id || 'no-id';
const last = input.last_assistant_message ?? '';
const handoff = /^STATUS:/m.test(last) && /^NEXT ACTION:/m.test(last) ? 'complete' : 'MISSING';
const next =
  /Next action:\s*(.+)/i.exec(readFileSync('.claude/plans/active-plan.md', 'utf8'))?.[1] ?? 'see active plan';

mkdirSync('.claude/.state', { recursive: true });
const log = '.claude/.state/handoffs.log';
if (!existsSync(log) || !readFileSync(log, 'utf8').includes(`id=${id} `))
  appendFileSync(log, `agent=${agent} id=${id} handoff=${handoff}\n`);

console.log(
  JSON.stringify({
    systemMessage: `Agent ${agent} finished. Handoff: ${handoff}. Next queued: ${next}. Update .claude/plans/active-plan.md.`,
  }),
);
