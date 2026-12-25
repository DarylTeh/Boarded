import { z } from 'zod';
import { ModuleNameSchema } from './primitives';

export const AppErrorSchema = z.strictObject({
  code: z.enum([
    'AUTH_FAILED',
    'AUTH_EXPIRED',
    'NETWORK',
    'RATE_LIMITED',
    'PROVIDER',
    'VALIDATION',
    'NOT_FOUND',
    'PERSISTENCE',
    'RENDER_FAILED',
    'UNKNOWN',
  ]),
  /** Safe to display and log: never contains credentials or email content. */
  message: z.string().max(300),
  retryable: z.boolean(),
  module: ModuleNameSchema,
});
export type AppError = z.infer<typeof AppErrorSchema>;
