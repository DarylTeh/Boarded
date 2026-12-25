import { z } from 'zod';
import {
  MessageRefSchema,
  type CredentialVault,
  type InboxAccount,
  type MessageContent,
  type MessageRef,
} from '../../shared/contracts';
import { stableId } from '../../shared/utils/ids';
import { ConnectorError, toConnectorError } from '../errors';
import { MAX_RAW_BYTES, parseMime } from '../mime';
import { buildGmailQuery, matchedTerms } from '../query';
import { withRetry, type RetryOptions } from '../retry';
import type { Connection, ConnectorProvider } from '../types';
import { GMAIL_SCOPE, type GmailApi, type GmailAuthFactory } from './api';
import { authorizeViaLoopback } from './loopback';

/** Re-reads the last day so late-indexed mail is not missed; consumers upsert by id. */
const OVERLAP_SECONDS = 86_400;

const SecretSchema = z.object({ refreshToken: z.string().min(1) });

export interface GmailProviderOptions {
  vault: CredentialVault;
  env: Readonly<Record<string, string | undefined>>;
  openExternal: (url: string) => unknown;
  createAuth: GmailAuthFactory;
  retry?: RetryOptions;
  pageSize?: number;
  authTimeoutMs?: number;
}

export class GmailProvider implements ConnectorProvider {
  readonly provider = 'gmail';
  private readonly apis = new Map<string, GmailApi>();

  constructor(private readonly options: GmailProviderOptions) {}

  private credentials(): [string, string] {
    const { GOOGLE_OAUTH_CLIENT_ID: id, GOOGLE_OAUTH_CLIENT_SECRET: secret } = this.options.env;
    if (!id || !secret)
      throw new ConnectorError(
        'VALIDATION',
        'Gmail is not configured. Set the Google OAuth client.',
        true,
      );
    return [id, secret];
  }

  async connect(): Promise<Connection> {
    const [clientId, clientSecret] = this.credentials();
    const auth = (redirectUri: string) =>
      this.options.createAuth(clientId, clientSecret, redirectUri);
    let pending: ReturnType<GmailAuthFactory> | undefined;
    const { code, codeVerifier } = await authorizeViaLoopback({
      openExternal: this.options.openExternal,
      ...(this.options.authTimeoutMs ? { timeoutMs: this.options.authTimeoutMs } : {}),
      buildUrl: ({ redirectUri, state, codeChallenge }) => {
        pending = auth(redirectUri);
        return pending.consentUrl({ state, codeChallenge });
      },
    });
    try {
      if (!pending) throw new ConnectorError('AUTH_FAILED', 'Sign in failed.');
      const { refreshToken, scope } = await pending.exchange(code, codeVerifier);
      if (!refreshToken || !scope.split(' ').includes(GMAIL_SCOPE))
        throw new ConnectorError('AUTH_FAILED', 'Gmail read access was not granted.');
      const api = pending.api(refreshToken);
      const profile = await withRetry(() => api.getProfile(), this.options.retry);
      const emailAddress = z.email().parse(profile.emailAddress);
      const accountId = stableId('acc', 'gmail', emailAddress.toLowerCase());
      this.apis.set(accountId, api);
      return { accountId, emailAddress, secret: JSON.stringify({ refreshToken }) };
    } catch (error) {
      throw toConnectorError(error);
    }
  }

  private async api(accountId: string): Promise<GmailApi> {
    const cached = this.apis.get(accountId);
    if (cached) return cached;
    const [clientId, clientSecret] = this.credentials();
    const stored = await this.options.vault.get(accountId);
    if (!stored)
      throw new ConnectorError('AUTH_EXPIRED', 'Authorization expired. Reconnect the account.');
    const { refreshToken } = SecretSchema.parse(JSON.parse(stored));
    const api = this.options.createAuth(clientId, clientSecret, '').api(refreshToken);
    this.apis.set(accountId, api);
    return api;
  }

  private async ref(
    api: GmailApi,
    account: InboxAccount,
    id: string,
    query: string,
  ): Promise<MessageRef | null> {
    let message;
    try {
      message = await withRetry(
        () => api.get({ id, format: 'metadata', metadataHeaders: ['From', 'Subject'] }),
        this.options.retry,
      );
    } catch (error) {
      // Deleted between listing and reading.
      if (toConnectorError(error).code === 'NOT_FOUND') return null;
      throw error;
    }
    const header = (name: string) =>
      message.payload?.headers?.find((h) => h.name?.toLowerCase() === name)?.value ?? '';
    const sender = header('from').slice(0, 320);
    const subject = header('subject').slice(0, 998);
    return MessageRefSchema.parse({
      messageId: id,
      accountId: account.accountId,
      provider: 'gmail',
      sender,
      subject,
      receivedAt: new Date(Number(message.internalDate)).toISOString(),
      threadId: message.threadId ?? null,
      providerReference: id,
      contentReference: id,
      searchMetadata: { matchedTerms: matchedTerms(sender, subject), query },
    });
  }

  /** Gmail lists newest first, so only the final page carries the new cursor. */
  async *search(account: InboxAccount, cursor: string | null) {
    const api = await this.api(account.accountId);
    const since = cursor === null ? null : z.coerce.number().int().nonnegative().parse(cursor);
    const q = buildGmailQuery(since === null ? null : Math.max(0, since - OVERLAP_SECONDS));
    const maxResults = this.options.pageSize ?? 50;
    let newest = since ?? 0;
    let pageToken: string | undefined;
    do {
      const token = pageToken;
      const page = await withRetry(
        () => api.list({ q, maxResults, ...(token ? { pageToken: token } : {}) }),
        this.options.retry,
      );
      const refs: MessageRef[] = [];
      for (const { id } of page.messages ?? []) {
        const ref = id ? await this.ref(api, account, id, q) : null;
        if (!ref) continue;
        refs.push(ref);
        newest = Math.max(newest, Math.floor(Date.parse(ref.receivedAt) / 1000));
      }
      pageToken = page.nextPageToken ?? undefined;
      yield { refs, nextCursor: pageToken || newest === 0 ? null : String(newest) };
    } while (pageToken);
  }

  /** Every failure leaves as a ConnectorError: a raw one would look skippable to the consumer. */
  async load(ref: MessageRef): Promise<MessageContent> {
    try {
      const api = await this.api(ref.accountId);
      const message = await withRetry(
        () => api.get({ id: ref.contentReference, format: 'raw' }),
        this.options.retry,
      );
      if ((message.sizeEstimate ?? 0) > MAX_RAW_BYTES)
        throw new ConnectorError('PROVIDER', 'The message is too large to read.');
      if (!message.raw)
        throw new ConnectorError('PROVIDER', 'The message could not be downloaded.', true);
      return await parseMime(Buffer.from(message.raw, 'base64url'));
    } catch (error) {
      throw toConnectorError(error);
    }
  }

  async release(accountId: string): Promise<void> {
    this.apis.delete(accountId);
  }
}
