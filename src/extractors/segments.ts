import type { ExtractedFlight } from '../shared/contracts';
import { findDate, findTime } from './datetime';
import { labelOf, type Field, type Label } from './labels';
import { sentencesOf } from './status';
import { parseFlightNumber, parseRoute, proseFlightNumber } from './values';

/** Raw strings of one flight, before any parsing. */
export type Segment = Partial<Record<Field, string>>;

export type Replaced = NonNullable<ExtractedFlight['replaces']>;

export interface Parsed {
  segments: Segment[];
  replaced: Replaced | null;
  /** True when the segments came from "Label: value" lines. */
  labelled: boolean;
  /** True when the segments came from unlabelled blocks around each flight number. */
  scanned?: boolean;
}

const OLD_HEADER = /^(original|previous|old|cancelled)( flight| itinerary| details)?\s*:?$/i;
const NEW_HEADER = /^(new|updated|revised|replacement)( flight| itinerary| details)?\s*:?$/i;
const REPLACEMENT = /\b(has been|have been|was) replaced\b|\breplaces\b|\bin place of\b/i;

function splitLabel(line: string): { label: Label; value: string } | null {
  const match = /^([A-Za-z][A-Za-z0-9 ./#&]{0,30}?)\s*(?::|\t)\s*(.*)$/.exec(line);
  const label = labelOf(match?.[1] ?? line);
  if (!label) return null;
  return { label, value: match?.[2]?.trim() ?? '' };
}

const onlyTime = (v: string) => !findDate(v) && findTime(v) !== null;
const onlyDate = (v: string) => findDate(v) !== null && !findTime(v);

/** Adds a value; returns false when it belongs to the next flight. */
function assign(segment: Segment, field: Field, value: string, updated: boolean): boolean {
  const held = segment[field];
  if (held === undefined || updated) {
    // "New departure: 15:40" keeps the date already read for this flight.
    const keepDate = updated && held !== undefined && onlyTime(value);
    segment[field] = keepDate ? `${findDate(held)?.matched ?? ''} ${value}`.trim() : value;
    return true;
  }
  const isWhen = field === 'departure' || field === 'arrival';
  if (isWhen && ((onlyDate(held) && onlyTime(value)) || (onlyTime(held) && onlyDate(value)))) {
    segment[field] = `${held} ${value}`;
    return true;
  }
  return false;
}

const hasContent = (s: Segment) => Object.keys(s).some((k) => k !== 'status' && k !== 'date');

function replacementIn(line: string): Replaced | null {
  for (const sentence of sentencesOf(line)) {
    if (!REPLACEMENT.test(sentence)) continue;
    const flightNumber = proseFlightNumber(sentence) ?? parseFlightNumber(sentence);
    const date = findDate(sentence)?.date ?? null;
    if (flightNumber || date) return { flightNumber, departureDate: date };
  }
  return null;
}

class Collector {
  readonly segments: Segment[] = [];
  replaced: Replaced | null = null;
  private current: Segment = {};
  private old = false;

  close(): void {
    if (hasContent(this.current)) {
      if (this.old) {
        this.replaced = {
          flightNumber: parseFlightNumber(this.current.flight ?? ''),
          departureDate: findDate(this.current.departure ?? this.current.date ?? '')?.date ?? null,
        };
      } else this.segments.push(this.current);
      this.current = {};
    }
  }

  section(old: boolean): void {
    this.close();
    this.old = old;
  }

  add(field: Field, value: string, updated: boolean): void {
    if (assign(this.current, field, value, updated)) return;
    const date = this.current.date;
    this.close();
    this.current = date && field !== 'date' ? { date, [field]: value } : { [field]: value };
  }

  /** A date standing alone under a route line is that flight's departure. */
  bareDate(departure: string): void {
    if (this.current.from !== undefined && this.current.date === undefined) {
      this.current.departure ??= departure;
    }
  }

  /** An unlabelled route line fills what the current flight does not yet have. */
  route(from: string, to: string, departure: string | null): void {
    if (this.current.from !== undefined) return;
    this.current.from = `(${from})`;
    this.current.to = `(${to})`;
    if (departure) this.current.departure ??= departure;
  }
}

/** Little besides a date and time: at most a weekday or a short connective. */
function isBareDate(line: string): boolean {
  const date = findDate(line);
  if (!date) return false;
  const rest = line.replace(date.matched, ' ');
  const time = findTime(rest);
  const words = (time ? rest.replace(time.matched, ' ') : rest)
    .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b(at|on|hrs|[ap]m)\b/gi, ' ')
    .replace(/[^A-Za-z]/g, '');
  return words.length <= 3;
}

/** A date, with any time, written on a route line. */
function departureIn(line: string): string | null {
  const date = findDate(line);
  if (!date) return null;
  const time = findTime(line.replace(date.matched, ' '));
  return `${date.matched} ${time?.matched ?? ''}`.trim();
}

export function parseLabelled(lines: string[]): Parsed {
  const collector = new Collector();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const replacement = replacementIn(line);
    if (replacement) {
      collector.replaced = replacement;
      continue;
    }
    if (OLD_HEADER.test(line) || NEW_HEADER.test(line)) {
      collector.section(OLD_HEADER.test(line));
      continue;
    }
    const found = splitLabel(line);
    if (!found) {
      const route = parseRoute(line);
      if (!route) {
        const departure = isBareDate(line) ? departureIn(line) : null;
        if (departure) collector.bareDate(departure);
        continue;
      }
      const flight = proseFlightNumber(line) ?? /^([A-Z0-9]{2} ?\d{1,4})\b/.exec(line)?.[1];
      if (flight) collector.add('flight', flight, false);
      collector.route(route.from, route.to, departureIn(line));
      continue;
    }
    const { label } = found;
    let { value } = found;
    // A label alone on its line takes the next line as its value.
    const next = lines[i + 1];
    if (!value && next && !splitLabel(next)) {
      value = next;
      i++;
    }
    // Addresses come from quoted mail headers, not from the itinerary.
    if (!value || value.includes('@') || label.stale) continue;
    collector.add(label.field, value, label.updated);
  }
  collector.close();
  return { segments: collector.segments, replaced: collector.replaced, labelled: true };
}

/** Fallback for unlabelled layouts: route lines and "flight XX123 on <date>" sentences. */
export function parseLoose(lines: string[]): Parsed {
  const segments: Segment[] = [];
  let replaced: Replaced | null = null;
  for (const line of lines.flatMap(sentencesOf)) {
    const replacement = replacementIn(line);
    if (replacement) {
      replaced = replacement;
      continue;
    }
    const route = parseRoute(line);
    const flight =
      proseFlightNumber(line) ??
      (route ? (/\b[A-Z0-9]{2} ?\d{2,4}\b/.exec(line)?.[0] ?? null) : null);
    if (!route && !flight) continue;
    const departure = departureIn(line);
    const segment: Segment = {};
    if (flight) segment.flight = flight;
    if (route) {
      segment.from = `(${route.from})`;
      segment.to = `(${route.to})`;
    }
    if (departure) segment.departure = departure;
    const known = segments.find(
      (s) => flight && parseFlightNumber(s.flight ?? '') === parseFlightNumber(flight),
    );
    if (known) Object.assign(known, { ...segment, ...known });
    else segments.push(segment);
  }
  return { segments, replaced, labelled: false };
}
