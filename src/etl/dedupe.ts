import type { ExtractedFlight } from '../shared/contracts';
import { compareText } from './normalize';

/** All extractions judged to describe one flight, oldest first. */
export interface Cluster {
  records: ExtractedFlight[];
}

export const isForward = (f: ExtractedFlight) => f.originalValues['forwarded'] === 'true';

/** Copies and restatements carry no new status. */
export const isEcho = (f: ExtractedFlight) =>
  isForward(f) || f.originalValues['restated'] === 'true';

/** Forwards repeat old content, so they rank below every directly received email. */
export const compareRecords = (a: ExtractedFlight, b: ExtractedFlight) =>
  Number(isForward(b)) - Number(isForward(a)) ||
  compareText(a.sourceReceivedAt, b.sourceReceivedAt) ||
  compareText(a.sourceMessageId, b.sourceMessageId) ||
  compareText(a.extractionId, b.extractionId);

const completeness = (f: ExtractedFlight) =>
  [f.flightNumber, f.departureTime?.localDate, f.departureAirport, f.arrivalAirport].filter(Boolean)
    .length;

/** The status a sentence hinted at without plainly saying. */
export const doubtOf = (f: ExtractedFlight) => f.originalValues['doubt'];

/** A status, or a hint of one, for a named flight with no route to identify it by. */
export const isFlightNotice = (f: ExtractedFlight) =>
  !!f.flightNumber &&
  (f.status !== 'confirmed' || !!doubtOf(f)) &&
  !f.departureAirport &&
  !f.arrivalAirport &&
  !f.departureTime?.localTime;

export const isBookingNotice = (f: ExtractedFlight) =>
  !f.flightNumber && !f.departureAirport && !f.arrivalAirport && !f.departureTime;

const values = <T>(cluster: Cluster, read: (f: ExtractedFlight) => T | null | undefined) =>
  cluster.records.map(read).filter((v): v is T => v !== null && v !== undefined);

/** True when the candidate's value is absent or the cluster has seen it. */
function agrees(seen: string[], value: string | null | undefined): boolean {
  return !value || !seen.length || seen.includes(value);
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

function sharesBooking(cluster: Cluster, f: ExtractedFlight): boolean {
  return (
    !!f.bookingReference && values(cluster, (r) => r.bookingReference).includes(f.bookingReference)
  );
}

function datesMatch(cluster: Cluster, f: ExtractedFlight): boolean {
  const date = f.departureTime?.localDate;
  const seen = values(cluster, (r) => r.departureTime?.localDate);
  if (agrees(seen, date)) return true;
  // A delay or schedule change can move a booked flight to another day.
  const moved = [f, ...cluster.records].some(
    (r) => r.status === 'delayed' || r.status === 'changed',
  );
  const near = !!date && seen.some((d) => daysApart(d, date) <= 2);
  return moved && near && !f.replaces && sharesBooking(cluster, f);
}

function sameFlight(cluster: Cluster, f: ExtractedFlight): boolean {
  if (
    !agrees(
      values(cluster, (r) => r.departureAirport),
      f.departureAirport,
    )
  )
    return false;
  if (
    !agrees(
      values(cluster, (r) => r.arrivalAirport),
      f.arrivalAirport,
    )
  )
    return false;
  const numbers = values(cluster, (r) => r.flightNumber);
  const date = f.departureTime?.localDate;
  const dates = values(cluster, (r) => r.departureTime?.localDate);
  if (f.flightNumber && numbers.length) {
    if (!numbers.includes(f.flightNumber)) return false;
    // Without a date on either side only the booking can tie the two together.
    if (!date || !dates.length) return sharesBooking(cluster, f);
    return datesMatch(cluster, f);
  }
  // One side has no flight number: require the same route and day, and no clash of times.
  const route =
    !!f.departureAirport &&
    !!f.arrivalAirport &&
    values(cluster, (r) => r.departureAirport).length > 0 &&
    values(cluster, (r) => r.arrivalAirport).length > 0;
  return (
    route &&
    !!date &&
    dates.includes(date) &&
    agrees(
      values(cluster, (r) => r.departureTime?.localTime),
      f.departureTime?.localTime,
    )
  );
}

function compareFirst(a: Cluster, b: Cluster): number {
  const [x, y] = [a.records[0], b.records[0]];
  return x && y ? compareRecords(x, y) : 0;
}

/** The keys under which `sameFlight` could accept a record; nothing else needs checking. */
function lookupKeys(records: ExtractedFlight[]): string[] {
  const seen = <T>(read: (f: ExtractedFlight) => T | null | undefined) => [
    ...new Set(records.map(read).filter((v): v is T => !!v)),
  ];
  const numbers = seen((f) => f.flightNumber);
  const dates = seen((f) => f.departureTime?.localDate);
  const bookings = seen((f) => f.bookingReference);
  const froms = seen((f) => f.departureAirport);
  const tos = seen((f) => f.arrivalAirport);
  return [
    ...numbers.flatMap((n) => [
      ...dates.map((d) => `day|${n}|${d}`),
      ...bookings.map((b) => `ref|${n}|${b}`),
    ]),
    ...dates.flatMap((d) => froms.flatMap((a) => tos.map((b) => `route|${d}|${a}|${b}`))),
  ];
}

/**
 * Groups extractions into flights. Input order does not matter. A record that fits several
 * flights is left on its own, to be flagged as ambiguous rather than merged by guesswork.
 */
export function clusterFlights(flights: ExtractedFlight[]): Cluster[] {
  const ordered = [...flights].sort(
    (a, b) => completeness(b) - completeness(a) || compareRecords(a, b),
  );
  const clusters: Cluster[] = [];
  const index = new Map<string, Set<Cluster>>();
  for (const flight of ordered) {
    const candidates = new Set(lookupKeys([flight]).flatMap((k) => [...(index.get(k) ?? [])]));
    const [match, another] = [...candidates].filter((c) => sameFlight(c, flight));
    const home = match && !another ? match : { records: [] };
    if (!home.records.length) clusters.push(home);
    home.records.push(flight);
    for (const key of lookupKeys(home.records)) {
      const bucket = index.get(key);
      if (bucket) bucket.add(home);
      else index.set(key, new Set([home]));
    }
  }
  for (const cluster of clusters) cluster.records.sort(compareRecords);
  return clusters.sort(compareFirst);
}
