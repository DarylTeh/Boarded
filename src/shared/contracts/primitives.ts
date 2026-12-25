import { z } from 'zod';

export const IdSchema = z.string().min(1).max(200);
export const IataSchema = z.string().regex(/^[A-Z]{3}$/);
export const CountryCodeSchema = z.string().regex(/^[A-Z]{2}$/);
/** Airline designator plus 1-4 digits and optional suffix. Leading zeros are significant. */
export const FlightNumberSchema = z.string().regex(/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/);
export const InstantSchema = z.iso.datetime({ offset: true });
export const LocalDateSchema = z.iso.date();
export const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const ModuleNameSchema = z.enum([
  'connectors',
  'extractors',
  'etl',
  'ui',
  'renderer',
  'persistence',
  'app',
]);
export type ModuleName = z.infer<typeof ModuleNameSchema>;
