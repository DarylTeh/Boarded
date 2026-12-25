// Runs the local API server and the Vite dev server together.
import { spawn } from 'node:child_process';

const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
const children = [
  run(['node_modules/tsx/dist/cli.mjs', 'watch', 'src/app/server/main.ts']),
  run(['node_modules/vite/bin/vite.js']),
];
const stop = (code) => {
  for (const child of children) child.kill();
  process.exit(code);
};
for (const child of children) child.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop(0));
