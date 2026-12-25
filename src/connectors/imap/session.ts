import { ConnectorError } from '../errors';
import { withRetry, type RetryOptions } from '../retry';
import { imapOptions, type ImapClient, type ImapClientFactory, type ImapLogin } from './client';

type Mailbox = Awaited<ReturnType<ImapClient['mailboxOpen']>>;
interface Open {
  client: ImapClient;
  mailbox: Mailbox;
}

/**
 * Gmail archives mail out of INBOX, so where the server marks an "all mail" folder that is the
 * one to search. Everywhere else INBOX is.
 */
async function mailboxPath(client: ImapClient): Promise<string> {
  try {
    const boxes = (await client.list?.()) ?? [];
    return boxes.find((b) => b.specialUse === '\\All')?.path ?? 'INBOX';
  } catch {
    return 'INBOX';
  }
}

/** One lazily opened, read-only mailbox connection that reconnects after a failure. */
export class ImapSession {
  private opening: Promise<Open> | null = null;
  private closed = false;

  constructor(
    private readonly createClient: ImapClientFactory,
    private readonly login: ImapLogin,
    private readonly retry: RetryOptions | undefined,
  ) {}

  private async open(): Promise<Open> {
    const client = this.createClient(imapOptions(this.login));
    // An unhandled 'error' event would end the process; failures also reject the pending call.
    client.on('error', () => undefined);
    try {
      await client.connect();
      const path = await mailboxPath(client);
      return { client, mailbox: await client.mailboxOpen(path, { readOnly: true }) };
    } catch (error) {
      client.close();
      throw error;
    }
  }

  run<T>(work: (client: ImapClient, mailbox: Mailbox) => Promise<T>): Promise<T> {
    return withRetry(async () => {
      if (this.closed)
        throw new ConnectorError('NOT_FOUND', 'The mail connection was closed.', true);
      const attempt = (this.opening ??= this.open());
      try {
        const { client, mailbox } = await attempt;
        return await work(client, mailbox);
      } catch (error) {
        const usable = await attempt.then(
          (o) => o.client.usable,
          () => false,
        );
        if (!usable && this.opening === attempt) this.opening = null;
        throw error;
      }
    }, this.retry);
  }

  async close(): Promise<void> {
    this.closed = true;
    const opening = this.opening;
    this.opening = null;
    if (!opening) return;
    try {
      const { client } = await opening;
      await client.logout().catch(() => client.close());
    } catch {
      // It never opened, so there is nothing to close.
    }
  }
}
