// Detects contract edits made without re-locking. Only the orchestrator runs --write, after approval.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = 'src/shared/contracts';
const lock = 'contracts.lock';
const actual = readdirSync(dir)
  .sort()
  .map((f) => {
    const text = readFileSync(`${dir}/${f}`, 'utf8').replaceAll('\r\n', '\n');
    return `${createHash('sha256').update(text).digest('hex')}  ${dir}/${f}\n`;
  })
  .join('');

if (process.argv.includes('--write')) {
  writeFileSync(lock, actual);
  console.log('contracts locked');
} else if (readFileSync(lock, 'utf8').replaceAll('\r\n', '\n') !== actual) {
  console.error('Shared contracts differ from contracts.lock. Contract changes need approval.');
  process.exit(1);
} else console.log('contracts ok');
