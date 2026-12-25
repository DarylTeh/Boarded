import { z } from 'zod';
import {
  FlightNumberSchema,
  IataSchema,
  IdSchema,
  InstantSchema,
  LocalDateSchema,
  LocalTimeSchema,
} from './primitives';

export const FlightStatusSchema = z.enum([
  'confirmed',
  'delayed',
  'cancelled',
  'changed',
  'superseded',
]);
export type FlightStatus = z.infer<typeof FlightStatusSchema>;

/** Statuses a user may set by hand. "superseded" only ever comes from a replacement link. */
export const UserStatusSchema = z.enum(['confirmed', 'delayed', 'cancelled', 'changed']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const FlightFieldSchema = z.enum([
  'flightNumber',
  'departureAirport',
  'departureTime',
  'arrivalAirport',
  'arrivalTime',
]);
export type FlightField = z.infer<typeof FlightFieldSchema>;

/** Times are kept as written; utc is a separate, derived value. */
export const FlightTimeSchema = z.strictObject({
  originalText: z.string().max(120),
  localDate: LocalDateSchema.nullable(),
  localTime: LocalTimeSchema.nullable(),
  timeZoneText: z.string().nullable(),
  timeZone: z.string().nullable(),
  utc: InstantSchema.nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
});
export type FlightTime = z.infer<typeof FlightTimeSchema>;

const coreFields = {
  flightNumber: FlightNumberSchema.nullable(),
  departureAirport: IataSchema.nullable(),
  departureTime: FlightTimeSchema.nullable(),
  arrivalAirport: IataSchema.nullable(),
  arrivalTime: FlightTimeSchema.nullable(),
  status: FlightStatusSchema,
  needsReview: z.boolean(),
  missingFields: z.array(FlightFieldSchema),
};

const reviewRule = (v: { needsReview: boolean; missingFields: string[] }) =>
  v.missingFields.length === 0 || v.needsReview;
const reviewMessage = { message: 'missingFields requires needsReview' };

export const ExtractedFlightSchema = z
  .strictObject({
    extractionId: IdSchema,
    ...coreFields,
    bookingReference: z.string().nullable(),
    /** Set when the email says this flight replaces another. */
    replaces: z
      .strictObject({
        flightNumber: FlightNumberSchema.nullable(),
        departureDate: LocalDateSchema.nullable(),
      })
      .nullable(),
    sourceMessageId: IdSchema,
    sourceReceivedAt: InstantSchema,
    ruleId: z.string(),
    extractorVersion: z.string(),
    originalValues: z.record(z.string(), z.string()),
  })
  .refine(reviewRule, reviewMessage);
export type ExtractedFlight = z.infer<typeof ExtractedFlightSchema>;

export const StatusChangeSchema = z.strictObject({
  status: FlightStatusSchema,
  sourceMessageId: IdSchema.nullable(),
  at: InstantSchema,
});

export const FlightLegSchema = z
  .strictObject({
    id: IdSchema,
    tripId: IdSchema,
    ...coreFields,
    sortKey: z.string(),
    sourceMessageIds: z.array(IdSchema),
    bookingReferences: z.array(z.string()),
    statusHistory: z.array(StatusChangeSchema),
    replacesLegId: IdSchema.nullable(),
    replacedByLegId: IdSchema.nullable(),
    ambiguousWithLegIds: z.array(IdSchema),
    userEdited: z.boolean(),
    /** Emails whose doubts the user has checked. A newer doubtful email flags the leg again. */
    reviewedMessageIds: z.array(IdSchema).default([]),
    /** A status the user set by hand. It wins over what the mail says until cleared. */
    userStatus: UserStatusSchema.nullable().default(null),
    deletedAt: InstantSchema.nullable(),
  })
  .refine(reviewRule, reviewMessage);
export type FlightLeg = z.infer<typeof FlightLegSchema>;

export const TripSchema = z.strictObject({
  id: IdSchema,
  legIds: z.array(IdSchema).min(1),
  startDate: LocalDateSchema.nullable(),
  endDate: LocalDateSchema.nullable(),
  origin: IataSchema.nullable(),
  destination: IataSchema.nullable(),
  totalDistanceKm: z.number().nonnegative(),
  /** True when a leg lacks coordinates, so the total is a lower bound. */
  distanceIncomplete: z.boolean(),
  needsReview: z.boolean(),
});
export type Trip = z.infer<typeof TripSchema>;

export const DeduplicationResultSchema = z.strictObject({
  legs: z.array(FlightLegSchema),
  merged: z.array(z.strictObject({ legId: IdSchema, extractionIds: z.array(IdSchema).min(2) })),
  ambiguous: z.array(z.strictObject({ legIds: z.array(IdSchema).min(2), reason: z.string() })),
});
export type DeduplicationResult = z.infer<typeof DeduplicationResultSchema>;
