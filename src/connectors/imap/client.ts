import { ImapFlow, type ImapFlowOptions, type SearchObject } from 'imapflow';

export interface ImapMessage {
  uid: number;
  internalDate?: Date | string | undefined;
  threadId?: string | undefined;
  envelope?:
    | {
        subject?: string | undefined;
        from?: { name?: string | undefined; address?: string | undefined }[] | undefined;
      }
    | undefined;
  source?: Buffer | undefined;
}

/** The read-only slice of ImapFlow this connector uses. */
export interface ImapClient {
  readonly usable: boolean;
  on(event: 'error', listener: (error: unknown) => void): unknown;
  connect(): Promise<unknown>;
  logout(): Promise<unknown>;
  close(): void;
  /** Optional so that servers and test doubles without folder listing still work. */
  list?(): Promise<{ path: string; specialUse?: string | undefined }[]>;
  mailboxOpen(
    path: string,
    options: { readOnly: boolean },
  ): Promise<{ uidValidity: bigint; uidNext: number }>;
  search(query: SearchObject, options: { uid: true }): Promise<number[] | false | undefined>;
  fetchAll(
    range: number[],
    query: { uid: true; envelope: true; internalDate: true; threadId: true },
    options: { uid: true },
  ): Promise<ImapMessage[]>;
  fetchOne(
    seq: string,
    query: { source: { maxLength: number } },
    options: { uid: true },
  ): Promise<ImapMessage | false>;
}

export type ImapClientFactory = (options: ImapFlowOptions) => ImapClient;

export const createImapClient: ImapClientFactory = (options) => new ImapFlow(options);

export interface ImapLogin {
  host: string;
  port: number;
  user: string;
  password: string;
}

/** TLS is mandatory: implicit on 993, otherwise STARTTLS must succeed before login. */
export function imapOptions({ host, port, user, password }: ImapLogin): ImapFlowOptions {
  const implicit = port === 993;
  return {
    host,
    port,
    secure: implicit,
    ...(implicit ? {} : { doSTARTTLS: true }),
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    auth: { user, pass: password },
    // The library logger would record protocol traffic, including message content.
    logger: false,
    disableAutoIdle: true,
  };
}
