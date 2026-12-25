import { z } from 'zod';
import { IdSchema, InstantSchema } from './primitives';

export const ProviderSchema = z.enum(['gmail', 'imap', 'mock']);
export type Provider = z.infer<typeof ProviderSchema>;

export const InboxAccountSchema = z.strictObject({
  accountId: IdSchema,
  provider: ProviderSchema,
  emailAddress: z.string().max(320),
  status: z.enum(['connected', 'needs_auth', 'error', 'disconnected']),
  connectedAt: InstantSchema,
  lastSyncedAt: InstantSchema.nullable(),
  /** Opaque provider cursor for incremental sync. */
  syncCursor: z.string().nullable(),
});
export type InboxAccount = z.infer<typeof InboxAccountSchema>;

export const MessageRefSchema = z.strictObject({
  messageId: IdSchema,
  accountId: IdSchema,
  provider: ProviderSchema,
  sender: z.string().max(320),
  subject: z.string().max(998),
  receivedAt: InstantSchema,
  threadId: z.string().nullable(),
  providerReference: z.string(),
  /** Opaque key for MessageContentSource. Bodies never travel between modules. */
  contentReference: z.string(),
  searchMetadata: z.strictObject({
    matchedTerms: z.array(z.string()),
    query: z.string(),
  }),
});
export type MessageRef = z.infer<typeof MessageRefSchema>;

export const MessageContentSchema = z.strictObject({
  text: z.string().max(2_000_000).nullable(),
  html: z.string().max(5_000_000).nullable(),
});
export type MessageContent = z.infer<typeof MessageContentSchema>;
