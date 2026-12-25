import type { ConnectRequest, MailProvider, Provider } from '../shared/contracts';

export interface Connection {
  emailAddress: string;
  accountId: string;
  /** Goes to the CredentialVault and nowhere else. */
  secret: string | null;
}

export interface ConnectorProvider extends MailProvider {
  readonly provider: Provider;
  /** Authenticates without storing anything. `connected` lists account ids already present. */
  connect(request: ConnectRequest, connected: ReadonlySet<string>): Promise<Connection>;
  /** Frees any open connection for the account. */
  release(accountId: string): Promise<void>;
}
