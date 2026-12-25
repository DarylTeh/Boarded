import { describe, expect, it } from 'vitest';
import {
  AppErrorSchema,
  FlightNumberSchema,
  FlightLegSchema,
  ScanProgressEventSchema,
  VideoConfigSchema,
} from '../../src/shared/contracts';

const partialLeg = {
  id: 'leg-1',
  tripId: 'trip-1',
  flightNumber: null,
  departureAirport: 'SIN',
  departureTime: null,
  arrivalAirport: 'DPS',
  arrivalTime: null,
  status: 'confirmed',
  needsReview: true,
  missingFields: ['flightNumber', 'departureTime', 'arrivalTime'],
  sortKey: '2026-08-22|leg-1',
  sourceMessageIds: ['m11'],
  bookingReferences: [],
  statusHistory: [],
  replacesLegId: null,
  replacedByLegId: null,
  ambiguousWithLegIds: [],
  userEdited: false,
  deletedAt: null,
};

describe('contracts', () => {
  it('accepts a partial flight record', () => {
    expect(FlightLegSchema.safeParse(partialLeg).success).toBe(true);
  });

  it('rejects missing fields that are not flagged for review', () => {
    expect(FlightLegSchema.safeParse({ ...partialLeg, needsReview: false }).success).toBe(false);
  });

  it('keeps leading zeros and rejects unnormalized flight numbers', () => {
    expect(FlightNumberSchema.parse('EK003')).toBe('EK003');
    expect(FlightNumberSchema.safeParse('SQ 123').success).toBe(false);
  });

  it('allows only 15, 30 or 60 second videos', () => {
    expect(VideoConfigSchema.shape.durationSeconds.safeParse(45).success).toBe(false);
  });

  it('rejects unknown keys so email content cannot ride along on events', () => {
    const event = { type: 'scan.message_found', accountId: 'a', taskId: 't', messageId: 'm' };
    expect(ScanProgressEventSchema.safeParse(event).success).toBe(true);
    expect(ScanProgressEventSchema.safeParse({ ...event, subject: 'x' }).success).toBe(false);
    expect(AppErrorSchema.safeParse({ code: 'NETWORK' }).success).toBe(false);
  });
});
