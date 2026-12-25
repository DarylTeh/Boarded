import type { FlightLeg } from '../shared/contracts';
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
    (l) => l.userEdited || (l.deletedAt !== null && l.sourceMessageIds.length > 0),
  );
  const pairs = users.flatMap((user) =>
    computed.map((leg, index) => ({ user, index, score: affinity(user, leg) })),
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
export function mergeUserLeg(user: FlightLeg, computed: FlightLeg): FlightLeg {
  const merged: FlightLeg = { ...computed, id: user.id, deletedAt: user.deletedAt };
  if (!user.userEdited) return merged;
  return {
    ...merged,
    flightNumber: user.flightNumber,
    departureAirport: user.departureAirport,
    departureTime: user.departureTime,
    arrivalAirport: user.arrivalAirport,
    arrivalTime: user.arrivalTime,
    needsReview: user.needsReview,
    missingFields: user.missingFields,
    sortKey: user.sortKey,
    ambiguousWithLegIds: [],
    userEdited: true,
  };
}
