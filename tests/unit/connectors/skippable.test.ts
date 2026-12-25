/** Only a failure that belongs to one message may be non-retryable: the consumer skips those. */
import PostalMime from 'postal-mime';
import { describe, expect, it, vi } from 'vitest';
import { GMAIL_SCOPE, type GmailApi } from '../../../src/connectors/gmail/api';
import { GmailProvider } from '../../../src/connectors/gmail/provider';
import type { ImapClient } from '../../../src/connectors/imap/client';
import { ImapProvider } from '../../../src/connectors/imap/provider';
import { MAX_RAW_BYTES } from '../../../src/connectors/mime';
import type { CredentialVault, MessageRef } from '../../../src/shared/contracts';
import { mime } from './harness';

const retry = { sleep: async () => undefined };
const vaultWith = (secret: string | null): CredentialVault => ({
  put: async () => undefined,
  get: async () => secret,
  delete: async () => undefined,
});

const ref = (provider: 'gmail' | 'imap', contentReference: string): MessageRef => ({
  messageId: 'm1',
  accountId: 'a1',
  provider,
  sender: '',
  subject: '',
  receivedAt: '2026-01-01T00:00:00Z',
  threadId: null,
  providerReference: contentReference,
  contentReference,
  searchMetadata: { matchedTerms: [], query: '' },
});

function gmail(get: GmailApi['get'], vault = vaultWith('{"refreshToken":"r"}')) {
  return new GmailProvider({
    vault,
    env: { GOOGLE_OAUTH_CLIENT_ID: 'id', GOOGLE_OAUTH_CLIENT_SECRET: 'value' },
    openExternal: () => undefined,
    retry,
    createAuth: () => ({
      consentUrl: () => '',
      exchange: async () => ({ refreshToken: 'r', scope: GMAIL_SCOPE }),
      api: () => ({ getProfile: async () => ({}), list: async () => ({}), get }),
    }),
  });
}

const login = '{"host":"h","port":993,"user":"alex@example.com","password":"p"}';

function imap(client: Partial<ImapClient>, vault = vaultWith(login)) {
  return new ImapProvider({
    vault,
    retry,
    createClient: () => ({
      usable: true,
      on: () => undefined,
      connect: async () => undefined,
      logout: async () => undefined,
      close: () => undefined,
      mailboxOpen: async () => ({ uidValidity: 7n, uidNext: 2 }),
      search: async () => [1],
      fetchAll: async () => [],
      fetchOne: async () => ({ uid: 1, source: mime('ok') }),
      ...client,
    }),
  });
}

const transport = [
  ['gaxios timeout', { code: 'TimeoutError', config: {} }],
  ['abort', new DOMException('aborted', 'AbortError')],
  ['reset', { code: 'ECONNRESET' }],
  ['dns', { code: 'EAI_AGAIN' }],
  ['unrecognized code', { code: 'WHATEVER' }],
  ['unrecognized error', new Error('boom')],
] as const;

describe('load failures the consumer must not skip', () => {
  it.each(transport)('gmail %s is retryable', async (_name, failure) => {
    const get = vi.fn<GmailApi['get']>().mockRejectedValue(failure);
    await expect(gmail(get).load(ref('gmail', 'g1'))).rejects.toMatchObject({ retryable: true });
    expect(get).toHaveBeenCalledTimes(4);
  });

  it.each(transport)('imap %s is retryable', async (_name, failure) => {
    const provider = imap({ fetchOne: async () => Promise.reject(failure) });
    await expect(provider.load(ref('imap', '7:1'))).rejects.toMatchObject({ retryable: true });
  });

  it('treats unreadable credentials and missing data as retryable', async () => {
    const get: GmailApi['get'] = async () => ({});
    for (const load of [
      gmail(get).load(ref('gmail', 'g1')),
      gmail(get, vaultWith('not json')).load(ref('gmail', 'g1')),
      gmail(get, vaultWith('{}')).load(ref('gmail', 'g1')),
      imap({}, vaultWith('not json')).load(ref('imap', '7:1')),
      imap({ fetchOne: async () => ({ uid: 1 }) }).load(ref('imap', '7:1')),
      imap({}).load(ref('imap', '6:1')),
    ])
      await expect(load).rejects.toMatchObject({ retryable: true, module: 'connectors' });
  });
});

describe('load failures that belong to one message', () => {
  it('are not retryable when the message is too large or gone', async () => {
    const large = gmail(async () => ({ raw: 'eA', sizeEstimate: MAX_RAW_BYTES + 1 }));
    await expect(large.load(ref('gmail', 'g1'))).rejects.toMatchObject({ retryable: false });
    const gone = imap({ fetchOne: async () => false });
    await expect(gone.load(ref('imap', '7:1'))).rejects.toMatchObject({
      code: 'NOT_FOUND',
      retryable: false,
    });
  });

  it('are not retryable when the message cannot be parsed', async () => {
    const parse = vi.spyOn(PostalMime, 'parse').mockRejectedValue(new Error('bad mime'));
    const providers = [
      gmail(async () => ({ raw: 'eA' })).load(ref('gmail', 'g1')),
      imap({}).load(ref('imap', '7:1')),
    ];
    for (const load of providers)
      await expect(load).rejects.toMatchObject({ code: 'VALIDATION', retryable: false });
    parse.mockRestore();
  });
});
