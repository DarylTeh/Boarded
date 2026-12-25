import { describe, expect, it } from 'vitest';
import type { ImapClient } from '../../../src/connectors/imap/client';
import { ImapSession } from '../../../src/connectors/imap/session';

const login = { host: 'imap.example.com', port: 993, user: 'me@example.com', password: 'x' };

async function opened(list?: ImapClient['list']): Promise<string[]> {
  const paths: string[] = [];
  const client: ImapClient = {
    usable: true,
    on: () => undefined,
    connect: async () => undefined,
    logout: async () => undefined,
    close: () => undefined,
    mailboxOpen: async (path) => {
      paths.push(path);
      return { uidValidity: 1n, uidNext: 1 };
    },
    search: async () => [],
    fetchAll: async () => [],
    fetchOne: async () => false,
    ...(list ? { list } : {}),
  };
  const session = new ImapSession(() => client, login, { attempts: 1 });
  await session.run(async () => undefined);
  await session.close();
  return paths;
}

describe('which mailbox is searched', () => {
  it('uses the "all mail" folder where the server has one, so archived mail is found', async () => {
    const list = async () => [
      { path: 'INBOX' },
      { path: '[Gmail]/All Mail', specialUse: '\\All' },
      { path: '[Gmail]/Sent Mail', specialUse: '\\Sent' },
    ];
    expect(await opened(list)).toEqual(['[Gmail]/All Mail']);
  });

  it.each([
    ['there is no such folder', async () => [{ path: 'INBOX' }]],
    ['listing fails', async () => Promise.reject(new Error('no'))],
    ['the server cannot list', undefined],
  ])('uses INBOX when %s', async (_name, list) => {
    expect(await opened(list)).toEqual(['INBOX']);
  });
});
