import { z } from 'zod';
import { CountryCodeSchema, IataSchema } from './primitives';

export const AirportSchema = z.strictObject({
  iata: IataSchema,
  icao: z.string().nullable(),
  name: z.string(),
  city: z.string(),
  country: z.string(),
  countryCode: CountryCodeSchema,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timeZone: z.string(),
  flagId: z.string(),
});
export type Airport = z.infer<typeof AirportSchema>;

export interface AirportDirectory {
  /** Returns null for unknown codes. Callers keep the record and never invent coordinates. */
  find(iata: string): Airport | null;
}
