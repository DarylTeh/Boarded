import type { FlightLeg } from '../shared/contracts';
import { indexBy } from './index-by';
import { compareText } from './normalize';

const same = (a: string | null | undefined, b: string | null | undefined) => !!a && a === b;

/** How likely a freshly computed leg is the one the user edited or deleted. */
function affinity(user: FlightLeg, leg: FlightLeg): number {
  if (user.id === leg.id) return 100;
  const flight = same(user.flightNumber, leg.flightNumber);
  const date = same(user.departureTime?.localDate, leg.departureTime?.localDate);
  const route =
    same(user.departureAirport, leg.departureAirport) &&
    same(user.arrivalAirport, leg.arrivalAirport);
  const sharesMail = user.sourceMessageIds.some((m) => leg.sourceMessageIds.includes(m));
  // A manual entry has no mail to go by, so it needs both the flight and the day.
  if (!sharesMail) return !user.sourceMessageIds.length && flight && date && route ? 7 : 0;
  return (flight ? 4 : 0) + (route ? 2 : 0) + (date ? 1 : 0);
}

/** Pairs computed legs (by index) with user-edited or deleted legs, best match first. */
export function matchUserLegs(
  computed: FlightLeg[],
  existing: FlightLeg[],
): Map<number, FlightLeg> {
  const users = existing.filter(
    (l) =>
      l.userEdited ||
      l.userStatus !== null ||
      (l.deletedAt !== null && l.sourceMessageIds.length > 0),
  );
  // Only legs sharing an id, a message or (for manual entries) a flight and day can score.
  const indexed = computed.map((leg, index) => ({ leg, index }));
  const keys = (leg: FlightLeg) => [
    `id|${leg.id}`,
    ...leg.sourceMessageIds.map((m) => `mail|${m}`),
    `day|${leg.flightNumber}|${leg.departureTime?.localDate}`,
  ];
  const near = indexBy(indexed, ({ leg }) => keys(leg));
  const pairs = users.flatMap((user) =>
    [...new Set(keys(user).flatMap(near))].map(({ leg, index }) => ({
      user,
      index,
      score: affinity(user, leg),
    })),
  );
  pairs.sort((a, b) => b.score - a.score || compareText(a.user.id, b.user.id) || a.index - b.index);
  const matches = new Map<number, FlightLeg>();
  const used = new Set<string>();
  for (const { user, index, score } of pairs) {
    if (!score || used.has(user.id) || matches.has(index)) continue;
    matches.set(index, user);
    used.add(user.id);
  }
  return matches;
}

/**
 * The user's flight details and deletion always win. Mail may still add sources, booking
 * references and status changes, none of which the user can edit.
 */
export function mergeUserLeg(
  user: FlightLeg,
  computed: FlightLeg,
  doubts: ReadonlySet<string>,
): FlightLeg {
  const merged: FlightLeg = { ...computed, id: user.id, deletedAt: user.deletedAt };
  if (!user.userEdited) return merged;
  return {
    ...merged,
    flightNumber: user.flightNumber,
    departureAirport: user.departureAirport,
    departureTime: user.departureTime,
    arrivalAirport: user.arrivalAirport,
    arrivalTime: user.arrivalTime,
    // Saving the leg settles earlier doubts; a new doubtful email raises the flag again.
    needsReview: user.needsReview || [...doubts].some((m) => !user.sourceMessageIds.includes(m)),
    missingFields: user.missingFields,
    sortKey: user.sortKey,
    ambiguousWithLegIds: [],
    userEdited: true,
  };
}

/** The editable facts of a leg, ignoring how a time was written. */
const facts = (leg: FlightLeg) =>
  JSON.stringify([
    leg.flightNumber,
    leg.departureAirport,
    leg.departureTime?.localDate ?? null,
    leg.departureTime?.localTime ?? null,
    leg.arrivalAirport,
    leg.arrivalTime?.localDate ?? null,
    leg.arrivalTime?.localTime ?? null,
  ]);

/** Whether the user's values are exactly what the mail alone would produce for this leg. */
export function matchesSource(user: FlightLeg, fromMail: FlightLeg[]): boolean {
  const [index] = matchUserLegs(fromMail, [{ ...user, userEdited: true }]).keys();
  const source = index === undefined ? undefined : fromMail[index];
  return !!source && facts(source) === facts(user);
}
