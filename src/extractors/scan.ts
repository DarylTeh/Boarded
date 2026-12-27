import { addDays } from './datetime';
import { airportNamed } from './places';
import { readLines, type LineFacts } from './scan-lines';
import type { Segment } from './segments';

/**
 * Reads itineraries that have no "Label: value" pairs, which is how most airlines write them: a
 * flight number with its airports, dates and times scattered over the neighbouring lines.
 *
 * Each flight number anchors a block. The block runs from a few lines above the number, where
 * some senders put the date or the route, down to the point where two airports and two times have
 * been seen. Lines about the booking itself, offers, check-in and boarding are left out.
 */

const LINES_ABOVE = 8;
const LINES_BELOW = 18;
/** After the last time, an arrival date or a status may still follow. */
const GRACE = 3;
const NEAR = 2;

interface Placed<T> {
  line: number;
  value: T;
}

interface Block {
  segment: Segment;
  /** How many of route, date and times were read. */
  filled: number;
  complete: boolean;
  departureDate: string | null;
  lastLine: number;
}

const firstTwo = (codes: Placed<string>[]): [string, string] | null => {
  const from = codes[0]?.value;
  const to = codes.find((code) => code.value !== from)?.value;
  return from && to ? [from, to] : null;
};

/** Airports beside a time are the flight's own; a route in a heading is only a fallback. */
function route(
  lines: string[],
  facts: LineFacts[],
  span: [number, number],
  times: Placed<string>[],
): [string | null, string | null] {
  const [start, end] = span;
  const beside = (line: number) => times.some((time) => Math.abs(time.line - line) <= NEAR);
  const coded: Placed<string>[] = [];
  for (let line = start; line <= end; line++) {
    for (const value of facts[line]?.airports ?? []) coded.push({ line, value });
  }
  const pair = firstTwo(coded.filter((code) => beside(code.line))) ?? firstTwo(coded);
  if (pair) return pair;
  // No codes: fall back on airports the lines name, such as "Heathrow (London)".
  const named: Placed<string>[] = [];
  for (let line = start; line <= end; line++) {
    if (!beside(line)) continue;
    const codes = facts[line]?.airports ?? [];
    const value = codes[0] ?? airportNamed(lines[line] ?? '');
    if (value) named.push({ line, value });
  }
  const both = firstTwo(named);
  if (both) return both;
  const only = named[0];
  if (!only) return [null, null];
  // One airport: it is the destination only when it sits with the second time.
  const second = times[1];
  const isArrival =
    !!second && Math.abs(only.line - second.line) < Math.abs(only.line - (times[0]?.line ?? 0));
  return isArrival ? [null, only.value] : [only.value, null];
}

const closest = <T>(items: Placed<T>[], line: number, preferLater: boolean): Placed<T> | null =>
  items.reduce<Placed<T> | null>((best, item) => {
    if (!best) return item;
    const gap = Math.abs(item.line - line) - Math.abs(best.line - line);
    return gap < 0 || (gap === 0 && preferLater) ? item : best;
  }, null);

function readBlock(
  lines: string[],
  facts: LineFacts[],
  anchor: number,
  flight: string,
  floor: number,
): Block | null {
  const other = (line: number) => (facts[line]?.flights ?? []).some((f) => f !== flight);
  const same = (line: number) => (facts[line]?.flights ?? []).includes(flight);

  let start = anchor;
  while (start - 1 >= Math.max(floor, anchor - LINES_ABOVE)) {
    const above = facts[start - 1];
    if (!above || other(start - 1) || above.heading || above.meta) break;
    start--;
  }

  const times: Placed<string>[] = [];
  const dates: Placed<{ date: string; arrivalOnly: boolean }>[] = [];
  const codes = new Set<string>();
  const nextDay: number[] = [];
  let status: string | null = null;
  let limit = anchor + LINES_BELOW;
  let stop = Number.POSITIVE_INFINITY;
  let end = start;
  for (let line = start; line < lines.length && line <= Math.min(limit, stop); line++) {
    const fact = facts[line];
    if (!fact || (line > anchor && (other(line) || fact.heading))) break;
    end = line;
    if (same(line)) limit = Math.max(limit, line + LINES_BELOW);
    const settled = Number.isFinite(stop);
    if (!settled) {
      const slot = fact.replaces === 'departure' ? 0 : fact.replaces === 'arrival' ? 1 : -1;
      const updated = fact.times[0];
      if (slot >= 0 && updated && times.length > slot) times[slot] = { line, value: updated };
      else {
        for (const value of fact.times) {
          const last = times.at(-1);
          // The same time repeated on the next line is a second language, not a second time.
          if (last && last.value === value && line - last.line <= 1) continue;
          times.push({ line, value });
        }
      }
      fact.airports.forEach((code) => codes.add(code));
    }
    for (const value of fact.dates) dates.push({ line, value });
    if (fact.nextDay) nextDay.push(line);
    status ??= fact.status;
    if (!settled && times.length >= 2 && codes.size >= 2 && dates.length) stop = line + GRACE;
  }

  const [departs, arrives] = times;
  const own = dates.filter((d) => !d.value.arrivalOnly);
  const departure = departs ? closest(own, departs.line, false) : (own[0] ?? null);
  const departureDate = departure?.value.date ?? null;
  let arrivalDate: string | null = null;
  if (arrives && departure && departureDate) {
    const later = dates.filter(
      (d) =>
        (d.line > departure.line || d.value.arrivalOnly) &&
        d.value.date >= departureDate &&
        d.value.date <= addDays(departureDate, 2),
    );
    const stated = closest(later, arrives.line, true)?.value.date ?? null;
    const marked = nextDay.some((line) => line >= arrives.line && line <= arrives.line + NEAR);
    arrivalDate =
      stated && stated > departureDate
        ? stated
        : marked
          ? addDays(departureDate, 1)
          : departureDate;
  }
  const [from, to] = route(lines, facts, [start, end], times.slice(0, 2));

  const segment: Segment = { flight };
  if (from) segment.from = `(${from})`;
  if (to) segment.to = `(${to})`;
  if (departureDate) segment.departure = `${departureDate} ${departs?.value ?? ''}`.trim();
  if (arrives && arrivalDate) segment.arrival = `${arrivalDate} ${arrives.value}`;
  if (status) segment.status = status;
  const used = [departs?.line, arrives?.line, departure?.line].filter((n) => n !== undefined);
  const parts = [from, to, departureDate, departs, arrives && arrivalDate];
  const filled = parts.filter(Boolean).length;
  return departureDate && (departs || from || to)
    ? {
        segment,
        filled,
        complete: filled === parts.length,
        departureDate,
        lastLine: Math.max(anchor, ...used),
      }
    : null;
}

/** Flights laid out as blocks of text. `reference` is the local date the mail was received. */
export function scanItinerary(lines: string[], reference: string | null): Segment[] {
  const facts = readLines(lines, reference);
  const found: { flight: string; block: Block }[] = [];
  let floor = 0;
  facts.forEach((fact, line) => {
    for (const flight of fact.flights) {
      const earlier = found.filter((entry) => entry.flight === flight);
      if (line < floor && earlier.length) continue;
      const block = readBlock(lines, facts, line, flight, floor);
      if (!block) continue;
      const repeat = earlier.find((entry) => entry.block.departureDate === block.departureDate);
      const partial = earlier.find((entry) => !entry.block.complete);
      if (repeat || (partial && !block.complete)) {
        // The same flight mentioned again: keep whichever reading is fuller.
        const held = repeat ?? partial;
        if (held && block.filled > held.block.filled) held.block = block;
        else continue;
      } else if (earlier.length && !block.complete) continue;
      else found.push({ flight, block });
      floor = Math.max(floor, block.lastLine + 1);
    }
  });
  return found.map((entry) => entry.block.segment);
}
