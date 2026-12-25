import PostalMime from 'postal-mime';
import { MessageContentSchema, type MessageContent } from '../shared/contracts';
import { ConnectorError } from './errors';

/** Larger messages are refused before parsing. Flight mail with attachments is far smaller. */
export const MAX_RAW_BYTES = 30_000_000;

export async function parseMime(raw: Uint8Array): Promise<MessageContent> {
  try {
    const mail = await PostalMime.parse(raw);
    return MessageContentSchema.parse({
      text: mail.text?.slice(0, 2_000_000) ?? null,
      html: mail.html?.slice(0, 5_000_000) ?? null,
    });
  } catch {
    // Specific to this message, so not retryable.
    throw new ConnectorError('VALIDATION', 'The message could not be parsed.');
  }
}
