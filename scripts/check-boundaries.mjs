// Fails on cross-module imports, file import cycles, and useFrame anywhere in src.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(process.argv[2] ?? '.');
const src = join(root, 'src');
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(d, e.name)] : [],
  );
const rel = (f) => relative(root, f).replaceAll('\\', '/');
const moduleOf = (f) => {
  const parts = rel(f).split('/');
  return parts.length === 2 ? 'main' : parts[1];
};
const allowed = (from, to) =>
  from === to || to === 'shared' || from === 'app' || (from === 'main' && to === 'app');
const resolveImport = (from, spec) => {
  const base = resolve(dirname(from), spec);
  return [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find(
    (c) => existsSync(c) && statSync(c).isFile(),
  );
};

const problems = [];
const graph = new Map();
for (const file of walk(src)) {
  const text = readFileSync(file, 'utf8');
  const code = text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  if (/\buseFrame\b/.test(code)) problems.push(`${rel(file)}: useFrame is prohibited`);
  const edges = [];
  for (const { fileName: spec } of ts.preProcessFile(text, true, true).importedFiles) {
    if (!spec.startsWith('.')) continue;
    const target = resolveImport(file, spec);
    if (!target) continue;
    if (!target.startsWith(src)) {
      if (!rel(target).startsWith('data/'))
        problems.push(`${rel(file)}: imports outside src: ${spec}`);
      continue;
    }
    edges.push(target);
    if (!allowed(moduleOf(file), moduleOf(target)))
      problems.push(`${rel(file)}: ${moduleOf(file)} may not import ${moduleOf(target)}`);
  }
  graph.set(file, edges);
}

const state = new Map();
const visit = (node, stack) => {
  if (state.get(node) === 'done') return;
  if (state.get(node) === 'open') {
    problems.push(`cycle: ${[...stack.slice(stack.indexOf(node)), node].map(rel).join(' -> ')}`);
    return;
  }
  state.set(node, 'open');
  for (const next of graph.get(node) ?? []) visit(next, [...stack, node]);
  state.set(node, 'done');
};
for (const node of graph.keys()) visit(node, []);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`boundaries ok (${graph.size} files)`);
