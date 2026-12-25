import { z } from 'zod';
import { AppErrorSchema } from './errors';
import { IdSchema } from './primitives';

const account = { accountId: IdSchema };
const scan = { ...account, taskId: IdSchema };
const count = z.number().int().nonnegative();

export const ScanProgressEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('scan.started'), ...scan }),
  z.strictObject({
    type: z.literal('scan.progress'),
    ...scan,
    processed: count,
    total: count.nullable(),
  }),
  z.strictObject({ type: z.literal('scan.message_found'), ...scan, messageId: IdSchema }),
  z.strictObject({ type: z.literal('scan.completed'), ...scan, found: count }),
  z.strictObject({ type: z.literal('scan.failed'), ...scan, error: AppErrorSchema }),
  z.strictObject({ type: z.literal('account.connected'), ...account }),
  z.strictObject({ type: z.literal('account.disconnected'), ...account }),
]);
export type ScanProgressEvent = z.infer<typeof ScanProgressEventSchema>;

export const ToastEventSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('show'),
    /** Stable id: showing an existing taskId updates it instead of adding a duplicate. */
    taskId: IdSchema,
    kind: z.enum(['info', 'progress', 'success', 'warning', 'error']),
    title: z.string().max(80),
    message: z.string().max(200).nullable(),
    progress: z.number().min(0).max(1).nullable(),
    dismissible: z.boolean(),
  }),
  z.strictObject({ action: z.literal('dismiss'), taskId: IdSchema }),
]);
export type ToastEvent = z.infer<typeof ToastEventSchema>;
