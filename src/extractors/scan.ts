import { addDays, type DateContext } from './datetime';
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

const LINES_ABOVE = 12;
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
  /** The day the flight lands, for a connection that prints no date of its own. */
  lastDate: string | null;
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
  const labelled = labelledRoute(lines, facts, start, end);
  if (labelled) return labelled;
  const besideTimes =
    firstTwo(coded.filter((code) => beside(code.line))) ??
    firstTwo(coded.filter((code) => times.some((t) => Math.abs(t.line - code.line) <= 2 * NEAR)));
  if (besideTimes) return besideTimes;
  // Next, airports the lines beside the times name, such as "Heathrow (London)".
  const named: Placed<string>[] = [];
  for (let line = start; line <= end; line++) {
    if (!beside(line)) continue;
    const codes = facts[line]?.airports ?? [];
    const value = codes[0] ?? airportNamed(lines[line] ?? '');
    if (value) named.push({ line, value });
  }
  // Last, codes anywhere in the block: a route in a heading or a footnote.
  const both = firstTwo(named) ?? firstTwo(coded);
  if (both) return both;
  const only = named[0];
  if (!only) return [null, null];
  // One airport: it is the destination only when it sits with the second time.
  const second = times[1];
  const isArrival =
    !!second && Math.abs(only.line - second.line) < Math.abs(only.line - (times[0]?.line ?? 0));
  return isArrival ? [null, only.value] : [only.value, null];
}

const FROM_LABEL = /^(from|depart(ure|s|ing)?|origin)\s*:/i;
const TO_LABEL = /^(to|arriv(al|e|es|ing)|destination)\s*:/i;

/** "Departure: Manila - Ninoy Aquino Intl": lines that say which end they are. */
function labelledRoute(
  lines: string[],
  facts: LineFacts[],
  start: number,
  end: number,
): [string, string] | null {
  let from: string | null = null;
  let to: string | null = null;
  for (let line = start; line <= end; line++) {
    const text = (lines[line] ?? '').trim();
    const isFrom = FROM_LABEL.test(text);
    if (!isFrom && !TO_LABEL.test(text)) continue;
    const place = facts[line]?.airports[0] ?? airportNamed(text);
    if (isFrom) from ??= place ?? null;
    else to ??= place ?? null;
  }
  return from && to && from !== to ? [from, to] : null;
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
  inherited: string | null,
): Block | null {
  const other = (line: number) => (facts[line]?.flights ?? []).some((f) => f !== flight);
  const same = (line: number) => (facts[line]?.flights ?? []).includes(flight);

  let start = anchor;
  while (start - 1 >= Math.max(floor, anchor - LINES_ABOVE)) {
    const above = facts[start - 1];
    if (!above || other(start - 1) || above.heading || above.meta) break;
    // What the flight used to be is not part of what it is now.
    if (above.superseded !== facts[anchor]?.superseded) break;
    start--;
  }

  const times: Placed<string>[] = [];
  const dates: Placed<{ date: string; arrivalOnly: boolean }>[] = [];
  const codes = new Set<string>();
  const nextDay: number[] = [];
  let status: string | null = null;
  let former: Placed<string> | null = null;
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
    if (fact.former) former ??= { line, value: fact.former };
    if (!settled && times.length >= 2 && codes.size >= 2 && dates.length) stop = line + GRACE;
  }

  const [departs = former ?? undefined, arrives] = times;
  // A date printed beside the arrival time, on a line of its own, is the arrival's.
  const besideArrival = (line: number) =>
    !!arrives && line === arrives.line && line !== departs?.line;
  const own = dates.filter((d) => !d.value.arrivalOnly && !besideArrival(d.line));
  // The departure's date is printed before the arrival time; one further down is another flight's.
  const reach =
    arrives && arrives.line > (departs?.line ?? 0) ? arrives.line : (departs?.line ?? 0) + 1;
  const early = own.filter((d) => d.line <= reach);
  const departure = departs
    ? closest(early.length ? early : own, departs.line, false)
    : (own[0] ?? null);
  const departureDate = departure?.value.date ?? (dates.length ? null : inherited);
  let arrivalDate: string | null = null;
  if (arrives && !departure && departureDate) {
    const marked = nextDay.some((line) => line >= arrives.line && line <= arrives.line + NEAR);
    arrivalDate = marked ? addDays(departureDate, 1) : departureDate;
  }
  if (arrives && departure && departureDate) {
    const later = dates.filter(
      (d) =>
        (d.line > departure.line || d.value.arrivalOnly || besideArrival(d.line)) &&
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
        lastDate: arrivalDate ?? departureDate,
        lastLine: Math.max(anchor, ...used),
      }
    : null;
}

/** Flights laid out as blocks of text. `carrier` is the sender's own code, if it is an airline. */
export function scanItinerary(
  lines: string[],
  context: DateContext,
  carrier: string | null,
): Segment[] {
  const facts = readLines(lines, context, carrier);
  const found: { flight: string; block: Block }[] = [];
  let floor = 0;
  facts.forEach((fact, line) => {
    for (const flight of fact.flights) {
      const earlier = found.filter((entry) => entry.flight === flight);
      if (line < floor && earlier.length) continue;
      // What the booking used to be is skipped when the same flight is given again as it is now.
      const restated = facts.some((other) => !other.superseded && other.flights.includes(flight));
      if (fact.superseded && restated) continue;
      // A connection printed straight after another flight flies on the day that one lands.
      const before = found.at(-1)?.block;
      const inherited = before && line - before.lastLine <= LINES_ABOVE ? before.lastDate : null;
      const block = readBlock(lines, facts, line, flight, floor, inherited);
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
