import type { FlightField, FlightLeg, HistorySnapshot, LegDraft } from '../../shared/contracts';

export type Patch = (snapshot: HistorySnapshot) => HistorySnapshot;

const FIELDS: FlightField[] = [
  'flightNumber',
  'departureAirport',
  'departureTime',
  'arrivalAirport',
  'arrivalTime',
];

export const draftOf = (leg: LegDraft): LegDraft => ({
  flightNumber: leg.flightNumber,
  departureAirport: leg.departureAirport,
  departureTime: leg.departureTime,
  arrivalAirport: leg.arrivalAirport,
  arrivalTime: leg.arrivalTime,
});

const withDraft = (leg: FlightLeg, draft: LegDraft): FlightLeg => {
  const missingFields = FIELDS.filter((f) => draft[f] === null);
  return {
    ...leg,
    ...draft,
    missingFields,
    needsReview: missingFields.length > 0,
    userEdited: true,
  };
};

export const addPatch =
  (tempId: string, draft: LegDraft): Patch =>
  (s) => ({
    ...s,
    legs: [
      ...s.legs,
      withDraft(
        {
          id: tempId,
          tripId: tempId,
          ...draft,
          status: 'confirmed',
          needsReview: false,
          missingFields: [],
          sortKey: tempId,
          sourceMessageIds: [],
          bookingReferences: [],
          statusHistory: [],
          replacesLegId: null,
          replacedByLegId: null,
          reviewedMessageIds: [],
          userStatus: null,
          ambiguousWithLegIds: [],
          userEdited: true,
          deletedAt: null,
        },
        draft,
      ),
    ],
  });

export const updatePatch =
  (legId: string, draft: LegDraft): Patch =>
  (s) => ({ ...s, legs: s.legs.map((l) => (l.id === legId ? withDraft(l, draft) : l)) });

export const deletePatch =
  (legId: string): Patch =>
  (s) => ({ ...s, legs: s.legs.filter((l) => l.id !== legId) });

export const restorePatch =
  (leg: FlightLeg): Patch =>
  (s) => ({ ...s, legs: [...s.legs.filter((l) => l.id !== leg.id), { ...leg, deletedAt: null }] });
