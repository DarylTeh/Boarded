import type {
  AirportDirectory,
  ExtractedFlight,
  FlightField,
  FlightLeg,
  FlightTime,
  LegDraft,
} from '../shared/contracts';
import { deriveUtc } from './timezone';

/** "sq-638" and "SQ 638" become "SQ638"; "BA0012" and "BA12" are one flight, so padding goes. */
export function normalizeFlightNumber(value: string | null): string | null {
  const compact = value?.toUpperCase().replace(/[\s-]/g, '') ?? '';
  if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(compact)) return null;
  return compact.slice(0, 2) + compact.slice(2).replace(/^0+(?=\d)/, '');
}

const zoneOf = (code: string | null, airports: AirportDirectory) =>
  (code ? airports.find(code)?.timeZone : null) ?? null;

export function normalizeDraft(draft: LegDraft, airports: AirportDirectory): LegDraft {
  const code = (v: string | null) => v?.trim().toUpperCase() || null;
  const time = (t: FlightTime | null, airport: string | null) =>
    t ? deriveUtc(t, zoneOf(airport, airports)) : null;
  const departureAirport = code(draft.departureAirport);
  const arrivalAirport = code(draft.arrivalAirport);
  return {
    flightNumber: normalizeFlightNumber(draft.flightNumber),
    departureAirport,
    departureTime: time(draft.departureTime, departureAirport),
    arrivalAirport,
    arrivalTime: time(draft.arrivalTime, arrivalAirport),
  };
}

export const normalizeExtraction = (
  flight: ExtractedFlight,
  airports: AirportDirectory,
): ExtractedFlight => ({ ...flight, ...normalizeDraft(flight, airports) });

export function missingFieldsOf(leg: LegDraft): FlightField[] {
  const complete = (t: FlightTime | null) => !!t?.localDate && !!t.localTime;
  const present: [FlightField, boolean][] = [
    ['flightNumber', !!leg.flightNumber],
    ['departureAirport', !!leg.departureAirport],
    ['departureTime', complete(leg.departureTime)],
    ['arrivalAirport', !!leg.arrivalAirport],
    ['arrivalTime', complete(leg.arrivalTime)],
  ];
  return present.filter(([, ok]) => !ok).map(([field]) => field);
}

export const hasUnknownAirport = (leg: LegDraft, airports: AirportDirectory) =>
  [leg.departureAirport, leg.arrivalAirport].some((c) => c !== null && !airports.find(c));

export function sortKeyOf(leg: LegDraft): string {
  const t = leg.departureTime;
  const local = `${t?.localDate ?? '9999-99-99'}T${t?.localTime ?? '99:99'}`;
  return [
    t?.utc?.slice(0, 16) ?? local,
    leg.flightNumber ?? '',
    leg.departureAirport ?? '',
    leg.arrivalAirport ?? '',
  ].join('|');
}

export const compareLegs = (a: FlightLeg, b: FlightLeg) =>
  compareText(a.sortKey, b.sortKey) || compareText(a.id, b.id);

export const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
