import {
  InboxAccountSchema,
  MessageRefSchema,
  type ConnectRequest,
  type CredentialVault,
  type InboxAccount,
  type InboxService,
  type MessageContentSource,
  type MessageRef,
  type PersistenceRepository,
  type Provider,
  type ScanProgressEvent,
} from '../shared/contracts';
import { createEmitter } from '../shared/events/emitter';
import { stableId } from '../shared/utils/ids';
import { createGmailAuth, type GmailAuthFactory } from './gmail/api';
import { GmailProvider } from './gmail/provider';
import { ConnectorError, toConnectorError } from './errors';
import { createImapClient, type ImapClientFactory } from './imap/client';
import { ImapProvider } from './imap/provider';
import { MockProvider } from './mock-provider';
import type { RetryOptions } from './retry';
import type { ConnectorProvider } from './types';

export interface InboxServiceOptions {
  repository: PersistenceRepository;
  vault: CredentialVault;
  mockDirectory: string;
  env: Readonly<Record<string, string | undefined>>;
  openExternal: (url: string) => unknown;
  onMessages: (refs: MessageRef[], contentSource: MessageContentSource) => Promise<void>;
}

/** Seams for tests. Production uses the defaults. */
export interface ConnectorDependencies {
  createGmailAuth?: GmailAuthFactory;
  createImapClient?: ImapClientFactory;
  retry?: RetryOptions;
  now?: () => Date;
  pageSize?: number;
}

interface Scan {
  cancelled: boolean;
  done: Promise<void>;
}

const isAuthFailure = (error: ConnectorError) =>
  error.code === 'AUTH_EXPIRED' || error.code === 'AUTH_FAILED';

export function buildInboxService(
  options: InboxServiceOptions,
  dependencies: ConnectorDependencies = {},
): InboxService {
  const { repository, vault, env, openExternal } = options;
  const { retry, pageSize, now = () => new Date() } = dependencies;
  const shared = { ...(retry ? { retry } : {}), ...(pageSize ? { pageSize } : {}) };
  const providers: Record<Provider, ConnectorProvider> = {
    mock: new MockProvider(options.mockDirectory, pageSize),
    gmail: new GmailProvider({
      vault,
      env,
      openExternal,
      createAuth: dependencies.createGmailAuth ?? createGmailAuth,
      ...shared,
    }),
    imap: new ImapProvider({
      vault,
      createClient: dependencies.createImapClient ?? createImapClient,
      ...shared,
    }),
  };
  const events = createEmitter<ScanProgressEvent>();
  const scans = new Map<string, Scan>();

  const listAccounts = async () =>
    (await repository.listAccounts()).sort((a, b) => (a.accountId < b.accountId ? -1 : 1));
  const findAccount = async (accountId: string) =>
    (await repository.listAccounts()).find((a) => a.accountId === accountId);

  async function connect(request: ConnectRequest): Promise<InboxAccount> {
    const accounts = await repository.listAccounts();
    const connected = new Set(accounts.map((a) => a.accountId));
    const provider = providers[request.provider];
    const { accountId, emailAddress, secret } = await provider.connect(request, connected);
    const existing = accounts.find((a) => a.accountId === accountId);
    const account = InboxAccountSchema.parse({
      accountId,
      provider: request.provider,
      emailAddress,
      status: 'connected',
      connectedAt: existing?.connectedAt ?? now().toISOString(),
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      syncCursor: existing?.syncCursor ?? null,
    });
    if (secret !== null) await vault.put(accountId, secret);
    try {
      await repository.saveAccount(account);
    } catch (error) {
      if (!existing) await vault.delete(accountId);
      throw error;
    }
    events.emit({ type: 'account.connected', accountId });
    return account;
  }

  async function scanPages(account: InboxAccount, taskId: string, scan: Scan): Promise<void> {
    const { accountId } = account;
    const provider = providers[account.provider];
    const seen = new Set<string>();
    let current = account;
    const pages = provider.search(account, account.syncCursor);
    for await (const page of pages) {
      if (scan.cancelled) return;
      const refs = page.refs
        .map((ref) => MessageRefSchema.parse(ref))
        .filter((ref) => !seen.has(ref.messageId) && seen.add(ref.messageId));
      if (refs.length) {
        await repository.saveMessageRefs(refs);
        for (const { messageId } of refs)
          events.emit({ type: 'scan.message_found', accountId, taskId, messageId });
        await options.onMessages(refs, provider);
      }
      if (scan.cancelled) return;
      // The cursor moves only after the page was processed.
      if (page.nextCursor !== null) {
        current = { ...current, syncCursor: page.nextCursor };
        await repository.saveAccount(current);
      }
      events.emit({
        type: 'scan.progress',
        accountId,
        taskId,
        processed: seen.size,
        total: null,
      });
    }
    if (scan.cancelled) return;
    await repository.saveAccount({
      ...current,
      status: 'connected',
      lastSyncedAt: now().toISOString(),
    });
    events.emit({ type: 'scan.completed', accountId, taskId, found: seen.size });
  }

  async function runScan(accountId: string, scan: Scan): Promise<void> {
    const account = await findAccount(accountId);
    if (!account) throw new ConnectorError('NOT_FOUND', 'That account is not connected.');
    const taskId = stableId('scan', accountId);
    events.emit({ type: 'scan.started', accountId, taskId });
    try {
      await scanPages(account, taskId, scan);
    } catch (error) {
      if (scan.cancelled) return;
      const failure = toConnectorError(error);
      // Re-read so a cursor saved by an earlier page survives.
      const latest = await findAccount(accountId);
      if (latest)
        await repository.saveAccount({
          ...latest,
          status: isAuthFailure(failure) ? 'needs_auth' : 'error',
        });
      events.emit({ type: 'scan.failed', accountId, taskId, error: failure.toAppError() });
      throw failure;
    }
  }

  /** Concurrent calls for one account share a single scan. */
  function sync(accountId: string): Promise<void> {
    const running = scans.get(accountId);
    if (running) return running.done;
    const scan: Scan = { cancelled: false, done: Promise.resolve() };
    scans.set(accountId, scan);
    scan.done = runScan(accountId, scan).finally(() => {
      if (scans.get(accountId) === scan) scans.delete(accountId);
    });
    return scan.done;
  }

  async function disconnect(accountId: string): Promise<void> {
    const account = await findAccount(accountId);
    const scan = scans.get(accountId);
    if (scan) scan.cancelled = true;
    // Credentials go first, so they are removed even if a later step fails.
    await vault.delete(accountId);
    if (account) await providers[account.provider].release(accountId);
    // Let a page that is already being processed finish before its records are removed.
    await scan?.done.catch(() => undefined);
    await repository.deleteAccount(accountId);
    events.emit({ type: 'account.disconnected', accountId });
  }

  return { listAccounts, connect, disconnect, sync, subscribe: events.subscribe };
}
