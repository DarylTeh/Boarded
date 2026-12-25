import type { ExtractedFlight, FlightField, FlightTime, MessageRef } from '../shared/contracts';
import { stableId } from '../shared/utils/ids';
import { findDate, parseFlightTime } from './datetime';
import type { Replaced, Segment } from './segments';
import { statusFor, statusOf, type NoticeStatus, type StatusNotice } from './status';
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
  if (/cancell?ed/i.test(value)) return 'cancelled';
  if (/delayed/i.test(value)) return 'delayed';
  if (/changed|rebooked|rescheduled/i.test(value)) return 'changed';
  return statusOf(value);
}

export function buildFlight(
  segment: Segment,
  index: number,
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
  let status = labelledStatus(segment.status) ?? statusFor(flightNumber, facts.notices);
  if (replaces && status === 'confirmed') status = 'changed';
  // A status mail that restates another flight says nothing new about that flight.
  else if (status === 'confirmed' && facts.notices.length) originalValues['restated'] = 'true';
  return {
    extractionId: extractionId(ref, index),
    flightNumber,
    departureAirport,
    departureTime,
    arrivalAirport,
    arrivalTime,
    status,
    needsReview: missingFields.length > 0,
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

const extractionId = (ref: MessageRef, index: number) =>
  stableId('ext', ref.accountId, ref.messageId, String(index));
