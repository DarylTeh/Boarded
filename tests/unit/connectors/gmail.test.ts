import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  createGmailAuth,
  GMAIL_SCOPE,
  type GmailApi,
  type GmailAuthFactory,
} from '../../../src/connectors/gmail/api';
import { authorizeViaLoopback } from '../../../src/connectors/gmail/loopback';
import { harness, mime } from './harness';

const DAY = 86_400;
const BASE = 1_700_000_000;

/** Plays the browser: follows the consent URL back to the loopback listener. */
async function approve(consent: string) {
  const url = new URL(consent);
  const back = new URL(url.searchParams.get('redirect_uri') ?? '');
  back.searchParams.set('state', url.searchParams.get('state') ?? '');
  back.searchParams.set('code', 'auth-code');
  await fetch(back);
}

function fakeGmail(ids: string[], scope = GMAIL_SCOPE) {
  const list = vi.fn<GmailApi['list']>(async ({ maxResults, pageToken }) => {
    const start = Number(pageToken ?? 0);
    const end = start + maxResults;
    return {
      messages: ids.slice(start, end).map((id) => ({ id })),
      nextPageToken: end < ids.length ? String(end) : null,
    };
  });
  const get = vi.fn<GmailApi['get']>(async ({ id, format }) => {
    if (format === 'raw') return { id, raw: mime(`body ${id}`).toString('base64url') };
    return {
      id,
      internalDate: String((BASE + ids.indexOf(id)) * 1000),
      payload: {
        headers: [
          { name: 'From', value: 'Scoot <itinerary@flyscoot.com>' },
          { name: 'Subject', value: `Itinerary ${id}` },
        ],
      },
    };
  });
  const api: GmailApi = {
    getProfile: async () => ({ emailAddress: 'alex@example.com' }),
    list,
    get,
  };
  let redirect = '';
  const exchange = vi.fn(async () => ({ refreshToken: 'refresh-value', scope }));
  const createAuth: GmailAuthFactory = (_id, _secret, redirectUri) => {
    redirect ||= redirectUri;
    return {
      consentUrl: ({ state, codeChallenge }) =>
        `https://consent.invalid/?${new URLSearchParams({
          redirect_uri: redirectUri,
          state,
          code_challenge: codeChallenge,
        })}`,
      exchange,
      api: () => api,
    };
  };
  return { createAuth, list, get, exchange };
}

const open = { openExternal: approve };

describe('gmail provider', () => {
  it('connects, pages through results, loads MIME and stores only the refresh token', async () => {
    const fake = fakeGmail(['g1', 'g2', 'g3']);
    const h = harness({ createGmailAuth: fake.createAuth, pageSize: 2 }, open);
    const account = await h.service.connect({ provider: 'gmail' });
    expect(account.emailAddress).toBe('alex@example.com');
    expect(await h.vault.get(account.accountId)).toBe('{"refreshToken":"refresh-value"}');

    await h.service.sync(account.accountId);
    expect(fake.list).toHaveBeenCalledTimes(2);
    expect(h.received.map((m) => [m.ref.messageId, m.content.text?.trim()])).toEqual([
      ['g1', 'body g1'],
      ['g2', 'body g2'],
      ['g3', 'body g3'],
    ]);
    const [saved] = await h.service.listAccounts();
    expect(saved?.syncCursor).toBe(String(BASE + 2));

    fake.list.mockResolvedValueOnce({});
    await h.service.sync(account.accountId);
    expect(fake.list.mock.lastCall?.[0].q).toContain(`after:${BASE + 2 - DAY}`);
    expect((await h.service.listAccounts())[0]?.syncCursor).toBe(String(BASE + 2));
  });

  it('retries rate limits and skips messages deleted mid-scan', async () => {
    const fake = fakeGmail(['g1', 'g2']);
    fake.list.mockRejectedValueOnce({ response: { status: 429 } });
    fake.get.mockRejectedValueOnce({ response: { status: 404 } });
    const h = harness({ createGmailAuth: fake.createAuth }, open);
    const { accountId } = await h.service.connect({ provider: 'gmail' });
    await h.service.sync(accountId);
    expect(h.received.map((m) => m.ref.messageId)).toEqual(['g2']);
  });

  it('marks the account for re-authorization when the grant is revoked', async () => {
    const fake = fakeGmail(['g1']);
    const h = harness({ createGmailAuth: fake.createAuth }, open);
    const { accountId } = await h.service.connect({ provider: 'gmail' });
    fake.list.mockRejectedValue({ message: 'invalid_grant' });
    await expect(h.service.sync(accountId)).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    expect((await h.service.listAccounts())[0]?.status).toBe('needs_auth');
    await h.service.disconnect(accountId);
    expect(await h.vault.get(accountId)).toBeNull();
  });

  it('refuses a grant without read access and stores nothing', async () => {
    const fake = fakeGmail([], 'openid');
    const h = harness({ createGmailAuth: fake.createAuth }, open);
    await expect(h.service.connect({ provider: 'gmail' })).rejects.toMatchObject({
      code: 'AUTH_FAILED',
    });
    expect(await h.service.listAccounts()).toEqual([]);
  });

  it('requests only gmail.readonly with S256 PKCE and state', () => {
    const auth = createGmailAuth('client-id', 'client-value', 'http://127.0.0.1:1/oauth2callback');
    const url = new URL(auth.consentUrl({ state: 'st', codeChallenge: 'cc' }));
    expect(url.searchParams.get('scope')).toBe(GMAIL_SCOPE);
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('code_challenge')).toBe('cc');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
  });
});

describe('loopback authorization', () => {
  it('rejects a wrong state, then accepts the right one and matches the PKCE verifier', async () => {
    let challenge = '';
    const statuses: number[] = [];
    const result = await authorizeViaLoopback({
      buildUrl: ({ redirectUri, state, codeChallenge }) => {
        challenge = codeChallenge;
        return `${redirectUri}?state=${state}&code=good`;
      },
      openExternal: async (url) => {
        const forged = new URL(url);
        forged.searchParams.set('state', 'forged');
        forged.searchParams.set('code', 'bad');
        statuses.push((await fetch(forged)).status);
        statuses.push((await fetch(url)).status);
      },
    });
    expect(statuses).toEqual([400, 200]);
    expect(result.code).toBe('good');
    expect(result.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth2callback$/);
    expect(createHash('sha256').update(result.codeVerifier).digest('base64url')).toBe(challenge);
  });

  it('fails when consent is denied or never answered', async () => {
    await expect(
      authorizeViaLoopback({
        buildUrl: ({ redirectUri, state }) => `${redirectUri}?state=${state}&error=access_denied`,
        openExternal: (url) => fetch(url),
      }),
    ).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await expect(
      authorizeViaLoopback({
        buildUrl: () => 'about:blank',
        openExternal: () => undefined,
        timeoutMs: 20,
      }),
    ).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });
});
