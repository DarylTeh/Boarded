import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { createFlightExtractor } from '../../../src/extractors';
import { MessageContentSchema, type ExtractedFlight } from '../../../src/shared/contracts';
import { ref } from './helpers';

/** Synthetic emails laid out the way airlines and travel agents write them. */
export const SAMPLES_DIR = 'data/airline-samples';

const ExpectedFlightSchema = z.strictObject({
  flightNumber: z.string(),
  from: z.string(),
  to: z.string(),
  departureDate: z.string(),
  departureTime: z.string().nullable(),
  arrivalDate: z.string().nullable(),
  arrivalTime: z.string().nullable(),
  status: z.enum(['confirmed', 'delayed', 'cancelled', 'changed']),
  bookingReference: z.string().nullable(),
});
export type ExpectedFlight = z.infer<typeof ExpectedFlightSchema>;

const SampleSchema = z.strictObject({
  id: z.string(),
  basedOn: z.string(),
  sender: z.string(),
  subject: z.string(),
  receivedAt: z.string(),
  content: MessageContentSchema,
  expected: z.strictObject({ flights: z.array(ExpectedFlightSchema) }),
});
export type Sample = z.infer<typeof SampleSchema>;

export function loadSamples(dir: string = SAMPLES_DIR): Sample[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => SampleSchema.parse(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'))));
}

const read = (flight: ExtractedFlight): ExpectedFlight => ({
  flightNumber: flight.flightNumber ?? '',
  from: flight.departureAirport ?? '',
  to: flight.arrivalAirport ?? '',
  departureDate: flight.departureTime?.localDate ?? '',
  departureTime: flight.departureTime?.localTime ?? null,
  arrivalDate: flight.arrivalTime?.localDate ?? null,
  arrivalTime: flight.arrivalTime?.localTime ?? null,
  status: flight.status as ExpectedFlight['status'],
  bookingReference: flight.bookingReference,
});

export interface SampleResult {
  id: string;
  /** One line per difference from what a careful reader would take from the email. */
  problems: string[];
  /** Differences the app would show the user as "needs review" rather than present as fact. */
  flagged: boolean;
  expected: number;
  found: number;
}

const extractor = createFlightExtractor();

export function checkSample(sample: Sample): SampleResult {
  const extracted = extractor.extract(
    ref({
      messageId: sample.id,
      sender: sample.sender,
      subject: sample.subject,
      receivedAt: sample.receivedAt,
    }),
    sample.content,
  );
  const found = extracted.map(read);
  const unmatched = [...found];
  const problems: string[] = [];
  for (const want of sample.expected.flights) {
    const index = unmatched.findIndex((f) => f.flightNumber === want.flightNumber);
    const got = index < 0 ? null : unmatched.splice(index, 1)[0];
    if (!got) {
      problems.push(`missed ${want.flightNumber} ${want.from}-${want.to} ${want.departureDate}`);
      continue;
    }
    for (const key of Object.keys(want) as (keyof ExpectedFlight)[]) {
      if (got[key] !== want[key]) {
        problems.push(
          `${want.flightNumber} ${key}: got ${String(got[key])}, want ${String(want[key])}`,
        );
      }
    }
  }
  for (const extra of unmatched) {
    problems.push(
      `extra ${extra.flightNumber || '?'} ${extra.from}-${extra.to} ${extra.departureDate}`,
    );
  }
  return {
    id: sample.id,
    problems,
    flagged: extracted.some((flight) => flight.needsReview),
    expected: sample.expected.flights.length,
    found: found.length,
  };
}
