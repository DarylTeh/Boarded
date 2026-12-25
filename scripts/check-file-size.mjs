// Source, test and script files stay at or under 500 lines; CLAUDE.md at or under 200.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);
const problems = [];
for (const file of files) {
  const limit =
    file === 'CLAUDE.md'
      ? 200
      : /^(src|tests|scripts|\.claude\/hooks)\/.*\.(ts|tsx|mjs|sh|css|py)$/.test(file)
        ? 500
        : null;
  if (limit === null || !existsSync(file)) continue;
  const lines = readFileSync(file, 'utf8').split('\n').length - 1;
  if (lines > limit) problems.push(`${file}: ${lines} lines (limit ${limit})`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('file sizes ok');
