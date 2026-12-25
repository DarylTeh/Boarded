import type { ExtractedFlight, FlightField, FlightTime, MessageRef } from '../shared/contracts';
import { stableId } from '../shared/utils/ids';
import { findDate, parseFlightTime } from './datetime';
import type { Replaced, Segment } from './segments';
import { classify, statusFor, type NoticeStatus, type StatusNotice } from './status';
import { parseAirport, parseFlightNumber } from './values';

export const EXTRACTOR_VERSION = '1.0.0';

export interface MessageFacts {
  ref: MessageRef;
  bookingReference: string | null;
  notices: StatusNotice[];
  forwarded: boolean;
  ruleId: string;
}

function departureOf(segment: Segment): FlightTime | null {
  const { departure, date } = segment;
  if (departure && date && !findDate(departure)) return parseFlightTime(`${date} ${departure}`);
  return parseFlightTime(departure ?? date ?? '');
}

const isComplete = (t: FlightTime | null) => !!t?.localDate && !!t.localTime;

/** How many identifying facts a segment carries; fewer than two is not a flight. */
export function evidence(segment: Segment): number {
  return [
    parseFlightNumber(segment.flight ?? ''),
    parseAirport(segment.from ?? ''),
    parseAirport(segment.to ?? ''),
    departureOf(segment)?.localDate,
  ].filter(Boolean).length;
}

function labelledStatus(value: string | undefined): NoticeStatus | null {
  if (!value) return null;
  if (/^\W*cancell?ed\b/i.test(value)) return 'cancelled';
  if (/^\W*delayed\b/i.test(value)) return 'delayed';
  if (/^\W*(changed|rebooked|rescheduled)\b/i.test(value)) return 'changed';
  const verdict = classify(value);
  return verdict?.certain ? verdict.status : null;
}

export function buildFlight(
  segment: Segment,
  index: number | 'booking',
  facts: MessageFacts,
  replaces: Replaced | null,
): ExtractedFlight {
  const flightNumber = parseFlightNumber(segment.flight ?? '');
  const departureAirport = parseAirport(segment.from ?? '');
  const arrivalAirport = parseAirport(segment.to ?? '');
  const departureTime = departureOf(segment);
  const arrivalTime = parseFlightTime(segment.arrival ?? '');
  const present: [FlightField, boolean][] = [
    ['flightNumber', !!flightNumber],
    ['departureAirport', !!departureAirport],
    ['departureTime', isComplete(departureTime)],
    ['arrivalAirport', !!arrivalAirport],
    ['arrivalTime', isComplete(arrivalTime)],
  ];
  const missingFields = present.filter(([, ok]) => !ok).map(([field]) => field);
  const originalValues = Object.fromEntries(
    Object.entries(segment).map(([k, v]) => [k, v.slice(0, 200)]),
  );
  if (facts.forwarded) originalValues['forwarded'] = 'true';
  const { ref } = facts;
  const noted = statusFor(flightNumber, facts.notices);
  const labelled = labelledStatus(segment.status);
  // A status field that cannot be read is itself a reason to look.
  const unread = !labelled && segment.status && classify(segment.status)?.status;
  const doubt = labelled ? null : unread || noted.doubt;
  let status = labelled ?? noted.status;
  if (replaces && status === 'confirmed') status = 'changed';
  // A status mail that restates another flight says nothing new about that flight.
  else if (status === 'confirmed' && facts.notices.length) originalValues['restated'] = 'true';
  if (doubt) originalValues['doubt'] = doubt;
  if (!labelled && index !== 'booking') {
    // A cancellation that does not name this flight reached it only by being listed.
    if (status === 'cancelled' && !noted.named) originalValues['statusTarget'] = 'listed';
    if (noted.unsettled) originalValues['unsettled'] = 'booking';
  }
  return {
    extractionId: extractionId(ref, index),
    flightNumber,
    departureAirport,
    departureTime,
    arrivalAirport,
    arrivalTime,
    status,
    needsReview: missingFields.length > 0 || !!doubt,
    missingFields,
    bookingReference: facts.bookingReference,
    replaces,
    sourceMessageId: ref.messageId,
    sourceReceivedAt: ref.receivedAt,
    ruleId: facts.ruleId,
    extractorVersion: EXTRACTOR_VERSION,
    originalValues,
  };
}

const extractionId = (ref: MessageRef, index: number | 'booking') =>
  stableId('ext', ref.accountId, ref.messageId, String(index));
