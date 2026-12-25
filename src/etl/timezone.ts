import type { FlightTime } from '../shared/contracts';

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock time in the zone at an instant, expressed as if it were UTC milliseconds. */
function wallClock(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(instant)
      .map((p) => [p.type, Number(p.value)]),
  );
  const { year = 0, month = 1, day, hour, minute } = parts;
  return Date.UTC(year, month - 1, day, hour, minute);
}

const DAY = 86_400_000;

/** Instants that read as `local` in the zone: none in a DST gap, two in an overlap. */
function instantsFor(local: number, timeZone: string): number[] {
  const offsets = [-DAY, 0, DAY].map((d) => wallClock(local + d, timeZone) - (local + d));
  const candidates = offsets.map((offset) => local - offset);
  return [...new Set(candidates)]
    .filter((c) => wallClock(c, timeZone) === local)
    .sort((a, b) => a - b);
}

const toInstant = (ms: number) => new Date(ms).toISOString().replace('.000Z', 'Z');

function writtenOffset(zoneText: string | null): number | null {
  if (!zoneText) return null;
  if (zoneText === 'Z') return 0;
  const match = /^(?:UTC|GMT)?\s*([+-])(\d{1,2}):?(\d{2})?$/.exec(zoneText);
  if (!match) return /^(UTC|GMT)$/.test(zoneText) ? 0 : null;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return minutes > 14 * 60 ? null : (match[1] === '-' ? -minutes : minutes) * 60_000;
}

/**
 * Derives utc without touching the written text. A numeric offset in the text wins; otherwise the
 * airport zone applies. Abbreviations such as "IST" are ambiguous and are not interpreted.
 */
export function deriveUtc(time: FlightTime, airportZone: string | null): FlightTime {
  const result: FlightTime = { ...time, timeZone: airportZone, utc: null };
  if (!time.localDate || !time.localTime) return result;
  const local = Date.parse(`${time.localDate}T${time.localTime}:00Z`);
  const offset = writtenOffset(time.timeZoneText);
  if (offset !== null) return { ...result, utc: toInstant(local - offset) };
  if (!airportZone) return result;
  const instants = instantsFor(local, airportZone);
  const first = instants[0];
  if (first === undefined) return { ...result, confidence: 'low' };
  return {
    ...result,
    utc: toInstant(first),
    confidence: instants.length > 1 ? 'low' : time.confidence,
  };
}
