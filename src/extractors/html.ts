import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { labelOf } from './labels';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const SKIPPED = new Set(['script', 'style', 'head', 'title', 'noscript', 'template', 'iframe']);
const BLOCKS = new Set(
  'address article blockquote br div footer h1 h2 h3 h4 h5 h6 header hr li main ol p pre section table tr ul'.split(
    ' ',
  ),
);
const MAX_DEPTH = 200;

const childrenOf = (node: Node): Node[] => ('childNodes' in node ? node.childNodes : []);
const isElement = (node: Node): node is Element => 'tagName' in node;

function rowsOf(node: Node, depth: number, out: Element[]): Element[] {
  if (depth > MAX_DEPTH) return out;
  for (const child of childrenOf(node)) {
    if (!isElement(child) || child.tagName === 'table') continue;
    if (child.tagName === 'tr') out.push(child);
    else rowsOf(child, depth + 1, out);
  }
  return out;
}

const cellsOf = (row: Element, depth: number): string[] =>
  childrenOf(row)
    .filter(isElement)
    .filter((c) => c.tagName === 'td' || c.tagName === 'th')
    .map((c) => textOf(c, depth + 1).trim());

/** A header row of known labels turns every later row into its own "label: value" block. */
function tableText(table: Element, depth: number): string {
  const rows = rowsOf(table, depth, []).map((r) => cellsOf(r, depth));
  const header = rows[0] ?? [];
  const isHeader =
    rows.length > 1 && header.length >= 3 && header.every((h) => labelOf(h) !== null);
  if (isHeader) {
    return rows
      .slice(1)
      .map((cells) => cells.map((c, i) => `${header[i] ?? ''}: ${c}`).join('\n'))
      .join('\n\n');
  }
  return rows
    .map((cells) => {
      const [first = '', second = ''] = cells;
      if (cells.length !== 2 || first.includes('\n') || second.includes('\n')) {
        return cells.join(cells.some((c) => c.includes('\n')) ? '\n' : ' ');
      }
      return `${first.replace(/\s*:$/, '')}: ${second}`;
    })
    .join('\n');
}

/** Preformatted text keeps its own line breaks: printed tickets are laid out with them. */
function rawText(node: Node, depth: number): string {
  if (depth > MAX_DEPTH) return '';
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  if (isElement(node) && SKIPPED.has(node.tagName)) return '';
  const inner = childrenOf(node)
    .map((c) => rawText(c, depth + 1))
    .join('');
  return isElement(node) && node.tagName === 'br' ? '\n' : inner;
}

function textOf(node: Node, depth: number): string {
  if (depth > MAX_DEPTH) return '';
  if (node.nodeName === '#text') {
    return (node as DefaultTreeAdapterTypes.TextNode).value.replace(/\s+/g, ' ');
  }
  if (isElement(node)) {
    if (SKIPPED.has(node.tagName)) return '';
    if (node.tagName === 'table') return `\n${tableText(node, depth)}\n`;
    if (node.tagName === 'pre') return `\n${rawText(node, depth)}\n`;
  }
  const inner = childrenOf(node)
    .map((c) => textOf(c, depth + 1))
    .join('');
  return isElement(node) && BLOCKS.has(node.tagName) ? `\n${inner}\n` : inner;
}

/** HTML to plain text. Nothing is executed, rendered or fetched. */
export function htmlToText(html: string): string {
  return textOf(parse(html), 0);
}
