import { z } from 'zod';
import {
  MessageRefSchema,
  type ConnectRequest,
  type CredentialVault,
  type InboxAccount,
  type MessageContent,
  type MessageRef,
} from '../../shared/contracts';
import { stableId } from '../../shared/utils/ids';
import { ConnectorError, toConnectorError } from '../errors';
import { MAX_RAW_BYTES, parseMime } from '../mime';
import { imapCriteria, matchedTerms } from '../query';
import type { RetryOptions } from '../retry';
import type { Connection, ConnectorProvider } from '../types';
import type { ImapClientFactory, ImapLogin, ImapMessage } from './client';
import { ImapSession } from './session';

const LoginSchema = z.object({
  host: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65535),
  user: z.email().max(320),
  password: z.string().min(1),
});

export interface ImapProviderOptions {
  vault: CredentialVault;
  createClient: ImapClientFactory;
  retry?: RetryOptions;
  pageSize?: number;
}

/** Cursor and provider reference share the form `uidValidity:uid`. */
function parsePosition(value: string): { validity: string; uid: number } {
  const match = /^(\d+):(\d+)$/.exec(value);
  if (!match) throw new ConnectorError('VALIDATION', 'The stored mail position is invalid.', true);
  return { validity: String(match[1]), uid: Number(match[2]) };
}

function toRef(account: InboxAccount, validity: string, message: ImapMessage): MessageRef {
  const from = message.envelope?.from?.[0];
  const address = from?.address ?? '';
  const sender = (from?.name ? `${from.name} <${address}>` : address).slice(0, 320);
  const subject = (message.envelope?.subject ?? '').slice(0, 998);
  const position = `${validity}:${message.uid}`;
  return MessageRefSchema.parse({
    messageId: stableId('imap', account.accountId, position),
    accountId: account.accountId,
    provider: 'imap',
    sender,
    subject,
    receivedAt: new Date(message.internalDate ?? 0).toISOString(),
    threadId: message.threadId ?? null,
    providerReference: position,
    contentReference: position,
    searchMetadata: { matchedTerms: matchedTerms(sender, subject), query: 'imap-targeted' },
  });
}

export class ImapProvider implements ConnectorProvider {
  readonly provider = 'imap';
  private readonly sessions = new Map<string, ImapSession>();

  constructor(private readonly options: ImapProviderOptions) {}

  private session(login: ImapLogin): ImapSession {
    return new ImapSession(this.options.createClient, login, this.options.retry);
  }

  private async storedSession(accountId: string): Promise<ImapSession> {
    const stored = await this.options.vault.get(accountId);
    if (!stored)
      throw new ConnectorError('AUTH_EXPIRED', 'Authorization expired. Reconnect the account.');
    return this.session(LoginSchema.parse(JSON.parse(stored)));
  }

  async connect(request: ConnectRequest): Promise<Connection> {
    if (request.provider !== 'imap')
      throw new ConnectorError('VALIDATION', 'IMAP settings are missing.');
    const parsed = LoginSchema.safeParse({
      host: request.host,
      port: request.port,
      user: request.emailAddress,
      password: request.appPassword,
    });
    if (!parsed.success)
      throw new ConnectorError('VALIDATION', 'Check the IMAP host, port, address and password.');
    const login = parsed.data;
    const session = this.session(login);
    try {
      await session.run(async () => undefined);
    } finally {
      await session.close();
    }
    const accountId = stableId('acc', 'imap', login.host.toLowerCase(), login.user.toLowerCase());
    return { accountId, emailAddress: login.user, secret: JSON.stringify(login) };
  }

  async *search(account: InboxAccount, cursor: string | null) {
    const previous = cursor === null ? null : parsePosition(cursor);
    const session = await this.storedSession(account.accountId);
    this.sessions.set(account.accountId, session);
    try {
      const box = await session.run(async (_client, mailbox) => mailbox);
      const validity = String(box.uidValidity);
      // A changed UIDVALIDITY renumbers the mailbox, so the old position means nothing.
      const after = previous?.validity === validity ? previous.uid : 0;
      const uids = await session.run(async (client) => {
        const found = await client.search(
          { ...(after ? { uid: `${after + 1}:*` } : {}), or: imapCriteria() },
          { uid: true },
        );
        if (!found) throw new ConnectorError('PROVIDER', 'The mailbox search failed.', true);
        // `n:*` always includes the newest message, even when its uid is below n.
        return found.filter((uid) => uid > after).sort((a, b) => a - b);
      });
      const end = Math.max(after, box.uidNext - 1, uids[uids.length - 1] ?? 0);
      const size = this.options.pageSize ?? 50;
      let start = 0;
      do {
        const page = uids.slice(start, start + size);
        const messages = page.length
          ? await session.run((client) =>
              client.fetchAll(
                page,
                { uid: true, envelope: true, internalDate: true, threadId: true },
                { uid: true },
              ),
            )
          : [];
        start += size;
        const last = start >= uids.length ? end : page[page.length - 1];
        yield {
          refs: messages.sort((a, b) => a.uid - b.uid).map((m) => toRef(account, validity, m)),
          nextCursor: `${validity}:${last}`,
        };
      } while (start < uids.length);
    } finally {
      this.sessions.delete(account.accountId);
      await session.close();
    }
  }

  /** Every failure leaves as a ConnectorError: a raw one would look skippable to the consumer. */
  async load(ref: MessageRef): Promise<MessageContent> {
    let temporary: ImapSession | undefined;
    try {
      const { validity, uid } = parsePosition(ref.contentReference);
      const session =
        this.sessions.get(ref.accountId) ?? (temporary = await this.storedSession(ref.accountId));
      const source = await session.run(async (client, mailbox) => {
        // The next sync sees the new UIDVALIDITY and reads the mailbox again.
        if (String(mailbox.uidValidity) !== validity)
          throw new ConnectorError('PROVIDER', 'The mailbox was renumbered. Sync again.', true);
        const message = await client.fetchOne(
          String(uid),
          { source: { maxLength: MAX_RAW_BYTES } },
          { uid: true },
        );
        if (!message) throw new ConnectorError('NOT_FOUND', 'The message or mailbox is gone.');
        if (!message.source)
          throw new ConnectorError('PROVIDER', 'The message could not be downloaded.', true);
        return message.source;
      });
      return await parseMime(source);
    } catch (error) {
      throw toConnectorError(error);
    } finally {
      await temporary?.close();
    }
  }

  async release(accountId: string): Promise<void> {
    await this.sessions.get(accountId)?.close();
    this.sessions.delete(accountId);
  }
}
