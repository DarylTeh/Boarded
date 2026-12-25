import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  IdSchema,
  InstantSchema,
  MessageContentSchema,
  MessageRefSchema,
  type InboxAccount,
  type MessageContent,
  type MessageRef,
} from '../shared/contracts';
import { ConnectorError, toConnectorError } from './errors';
import { matchedTerms } from './query';
import type { Connection, ConnectorProvider } from './types';

const MockMessageSchema = z.looseObject({
  messageId: IdSchema,
  accountId: IdSchema,
  sender: z.string(),
  subject: z.string(),
  receivedAt: InstantSchema,
  threadId: z.string().nullable(),
  content: MessageContentSchema,
});
type MockMessage = z.infer<typeof MockMessageSchema>;

/** Sortable and comparable, so it doubles as the incremental cursor. */
const sortKey = (m: MockMessage) => `${new Date(m.receivedAt).toISOString()}|${m.messageId}`;

function toRef(m: MockMessage): MessageRef {
  return MessageRefSchema.parse({
    messageId: m.messageId,
    accountId: m.accountId,
    provider: 'mock',
    sender: m.sender,
    subject: m.subject,
    receivedAt: m.receivedAt,
    threadId: m.threadId,
    providerReference: m.messageId,
    contentReference: m.messageId,
    searchMetadata: { matchedTerms: matchedTerms(m.sender, m.subject), query: 'mock' },
  });
}

/** Serves the synthetic inbox: one mock account per distinct accountId in the directory. */
export class MockProvider implements ConnectorProvider {
  readonly provider = 'mock';

  constructor(
    private readonly directory: string,
    private readonly pageSize = 5,
  ) {}

  private async messages(): Promise<MockMessage[]> {
    try {
      const files = (await readdir(this.directory)).filter((f) => f.endsWith('.json')).sort();
      const all = await Promise.all(
        files.map(async (file) =>
          MockMessageSchema.parse(JSON.parse(await readFile(join(this.directory, file), 'utf8'))),
        ),
      );
      return all.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
    } catch (error) {
      throw toConnectorError(error);
    }
  }

  /** Each call connects the next unconnected mock account; after that the first one again. */
  async connect(_request: unknown, connected: ReadonlySet<string>): Promise<Connection> {
    const ids = [...new Set((await this.messages()).map((m) => m.accountId))].sort();
    const accountId = ids.find((id) => !connected.has(id)) ?? ids[0];
    if (!accountId) throw new ConnectorError('NOT_FOUND', 'The mock inbox is empty.');
    const name = accountId.replace(/^acc-mock-/, '');
    return { accountId, emailAddress: `${name}@mock.example.com`, secret: null };
  }

  async *search(account: InboxAccount, cursor: string | null) {
    const found = (await this.messages()).filter(
      (m) => m.accountId === account.accountId && (cursor === null || sortKey(m) > cursor),
    );
    for (let start = 0; start < found.length; start += this.pageSize) {
      const page = found.slice(start, start + this.pageSize);
      const last = page[page.length - 1];
      yield { refs: page.map(toRef), nextCursor: last ? sortKey(last) : null };
    }
  }

  async load(ref: MessageRef): Promise<MessageContent> {
    const message = (await this.messages()).find(
      (m) => m.messageId === ref.contentReference && m.accountId === ref.accountId,
    );
    if (!message) throw new ConnectorError('NOT_FOUND', 'The message or mailbox is gone.');
    return message.content;
  }

  async release(): Promise<void> {}
}
