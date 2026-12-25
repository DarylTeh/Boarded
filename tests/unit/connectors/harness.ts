import { randomBytes } from 'node:crypto';
import {
  buildInboxService,
  type ConnectorDependencies,
  type InboxServiceOptions,
} from '../../../src/connectors/service';
import { createSqliteRepository, createVault, openDatabase } from '../../../src/persistence';
import type { MessageContent, MessageRef, ScanProgressEvent } from '../../../src/shared/contracts';

export function harness(
  dependencies: ConnectorDependencies = {},
  overrides: Partial<InboxServiceOptions> = {},
) {
  const db = openDatabase(':memory:');
  const repository = createSqliteRepository(db);
  const vault = createVault(db, randomBytes(32));
  const received: { ref: MessageRef; content: MessageContent }[] = [];
  const events: ScanProgressEvent[] = [];
  const service = buildInboxService(
    {
      repository,
      vault,
      mockDirectory: 'data/mock-inbox',
      env: { GOOGLE_OAUTH_CLIENT_ID: 'client-id', GOOGLE_OAUTH_CLIENT_SECRET: 'client-value' },
      openExternal: () => undefined,
      onMessages: async (refs, source) => {
        for (const ref of refs) received.push({ ref, content: await source.load(ref) });
      },
      ...overrides,
    },
    { retry: { sleep: async () => undefined }, ...dependencies },
  );
  service.subscribe((event) => events.push(event));
  const storedRefs = () =>
    Number(db.prepare('SELECT count(*) AS n FROM message_refs').get()?.['n']);
  return { service, repository, vault, received, events, storedRefs };
}

export const mime = (body: string) =>
  Buffer.from(
    `From: a@example.com\r\nSubject: s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}`,
  );
