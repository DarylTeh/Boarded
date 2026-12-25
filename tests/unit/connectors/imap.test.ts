import type { ImapFlowOptions, SearchObject } from 'imapflow';
import { describe, expect, it, vi } from 'vitest';
import {
  createImapClient,
  imapOptions,
  type ImapClient,
} from '../../../src/connectors/imap/client';
import { harness, mime } from './harness';

const PASSWORD = 'app-password-value';
const request = {
  provider: 'imap',
  host: 'imap.example.com',
  port: 993,
  emailAddress: 'alex@example.com',
  appPassword: PASSWORD,
} as const;

function fakeServer(initial: number[]) {
  const state = { uids: [...initial], validity: 7n, password: PASSWORD, drops: 0, logouts: 0 };
  const options: ImapFlowOptions[] = [];
  const search = vi.fn<(query: SearchObject) => void>();
  const createClient = (config: ImapFlowOptions): ImapClient => {
    options.push(config);
    let usable = false;
    return {
      get usable() {
        return usable;
      },
      on: () => undefined,
      connect: async () => {
        if (config.auth?.pass !== state.password) throw { authenticationFailed: true };
        usable = true;
      },
      logout: async () => void state.logouts++,
      close: () => void (usable = false),
      mailboxOpen: async (_path, { readOnly }) => {
        expect(readOnly).toBe(true);
        return { uidValidity: state.validity, uidNext: Math.max(0, ...state.uids) + 1 };
      },
      search: async (query) => {
        search(query);
        if (state.drops-- > 0) {
          usable = false;
          throw { code: 'NoConnection' };
        }
        const from = Number(String(query.uid ?? '1').split(':')[0]);
        const max = Math.max(...state.uids);
        return state.uids.filter((uid) => uid >= from || uid === max);
      },
      fetchAll: async (uids) =>
        uids.map((uid) => ({
          uid,
          internalDate: new Date('2026-01-01T00:00:00Z'),
          envelope: {
            subject: `Itinerary ${uid}`,
            from: [{ name: 'Scoot', address: 'itinerary@flyscoot.com' }],
          },
        })),
      fetchOne: async (seq) => ({ uid: Number(seq), source: mime(`body ${seq}`) }),
    };
  };
  return { state, options, search, createClient };
}

describe('imap provider', () => {
  it('searches server side, pages, loads MIME and syncs incrementally', async () => {
    const fake = fakeServer([3, 1, 2]);
    const h = harness({ createImapClient: fake.createClient, pageSize: 2 });
    const account = await h.service.connect(request);
    expect(account).not.toHaveProperty('appPassword');
    expect(await h.vault.get(account.accountId)).toContain(PASSWORD);

    await h.service.sync(account.accountId);
    expect(h.received.map((m) => m.content.text?.trim())).toEqual(['body 1', 'body 2', 'body 3']);
    expect(h.received[0]?.ref.sender).toBe('Scoot <itinerary@flyscoot.com>');
    expect(fake.search.mock.lastCall?.[0].or?.length).toBeGreaterThan(10);
    expect((await h.service.listAccounts())[0]?.syncCursor).toBe('7:3');
    expect(fake.options).toHaveLength(2);
    expect(fake.state.logouts).toBe(2);
    expect(JSON.stringify([h.events, await h.service.listAccounts()])).not.toContain(PASSWORD);

    h.received.length = 0;
    await h.service.sync(account.accountId);
    expect(h.received).toEqual([]);
    fake.state.uids.push(9);
    await h.service.sync(account.accountId);
    expect(h.received.map((m) => m.ref.providerReference)).toEqual(['7:9']);
    expect(fake.search.mock.lastCall?.[0].uid).toBe('4:*');
  });

  it('reads everything again when UIDVALIDITY changes', async () => {
    const fake = fakeServer([1]);
    const h = harness({ createImapClient: fake.createClient });
    const { accountId } = await h.service.connect(request);
    await h.service.sync(accountId);
    fake.state.validity = 8n;
    await h.service.sync(accountId);
    expect(h.received.map((m) => m.ref.providerReference)).toEqual(['7:1', '8:1']);
  });

  it('reconnects after a dropped connection', async () => {
    const fake = fakeServer([1]);
    fake.state.drops = 1;
    const h = harness({ createImapClient: fake.createClient });
    const { accountId } = await h.service.connect(request);
    await h.service.sync(accountId);
    expect(h.received).toHaveLength(1);
    expect(fake.options).toHaveLength(3);
  });

  it('rejects a bad password without storing it, and flags a later rejection', async () => {
    const fake = fakeServer([1]);
    const h = harness({ createImapClient: fake.createClient });
    await expect(h.service.connect({ ...request, appPassword: 'wrong' })).rejects.toMatchObject({
      code: 'AUTH_FAILED',
    });
    expect(await h.service.listAccounts()).toEqual([]);
    const { accountId } = await h.service.connect(request);
    fake.state.password = 'rotated';
    await expect(h.service.sync(accountId)).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect((await h.service.listAccounts())[0]?.status).toBe('needs_auth');
    await h.service.disconnect(accountId);
    expect(await h.vault.get(accountId)).toBeNull();
  });

  it('validates the settings', async () => {
    const h = harness({ createImapClient: fakeServer([]).createClient });
    await expect(h.service.connect({ ...request, port: 0 })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('requires TLS and silences the library logger', () => {
    const login = { host: 'h', user: 'u', password: 'p' };
    expect(imapOptions({ ...login, port: 993 })).toMatchObject({ secure: true, logger: false });
    const startTls = imapOptions({ ...login, port: 143 });
    expect(startTls).toMatchObject({
      secure: false,
      doSTARTTLS: true,
      tls: { rejectUnauthorized: true },
    });
    // Constructing the real client opens no connection.
    expect(createImapClient(startTls).usable).toBeFalsy();
  });
});
