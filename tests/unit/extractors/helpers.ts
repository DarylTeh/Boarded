import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { createFlightExtractor } from '../../../src/extractors';
import {
  MessageContentSchema,
  type MessageContent,
  type MessageRef,
} from '../../../src/shared/contracts';

const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

export function ref(overrides: Partial<MessageRef> = {}): MessageRef {
  return {
    messageId: 'msg-1',
    accountId: 'acc-1',
    provider: 'mock',
    sender: 'Singapore Airlines <no-reply@singaporeair.com>',
    subject: 'Your itinerary',
    receivedAt: '2026-01-01T00:00:00Z',
    threadId: null,
    providerReference: 'p',
    contentReference: 'c',
    searchMetadata: { matchedTerms: [], query: '' },
    ...overrides,
  };
}

const extractor = createFlightExtractor();

export const extractText = (text: string, overrides: Partial<MessageRef> = {}) =>
  extractor.extract(ref(overrides), { text, html: null });

export const extractHtml = (html: string, overrides: Partial<MessageRef> = {}) =>
  extractor.extract(ref(overrides), { text: null, html });

export function mockMessage(id: string): { ref: MessageRef; content: MessageContent } {
  const raw = z
    .looseObject({ content: MessageContentSchema })
    .parse(json(`data/mock-inbox/${id}.json`)) as unknown as MessageRef & {
    content: MessageContent;
  };
  const { messageId, accountId, provider, sender, subject, receivedAt } = raw;
  return {
    ref: ref({ messageId, accountId, provider, sender, subject, receivedAt }),
    content: raw.content,
  };
}

export const extractMock = (id: string) => {
  const message = mockMessage(id);
  return extractor.extract(message.ref, message.content);
};

/** The item at an index, failing the test when it is absent. */
export function at<T>(items: readonly T[], index = 0): T {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at index ${index}`);
  return item;
}
