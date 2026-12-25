/** Interfaces between modules. src/app wires implementations to consumers. */
import type { ScanProgressEvent } from './events';
import type { ExtractedFlight, FlightLeg, Trip, UserStatus } from './flight';
import type { InboxAccount, MessageContent, MessageRef, Provider } from './inbox';
import type { RendererInput, RendererProgress } from './video';

export type Unsubscribe = () => void;

export interface MessageContentSource {
  load(ref: MessageRef): Promise<MessageContent>;
}

export interface MailProvider extends MessageContentSource {
  readonly provider: Provider;
  search(
    account: InboxAccount,
    cursor: string | null,
  ): AsyncIterable<{ refs: MessageRef[]; nextCursor: string | null }>;
}

export interface FlightExtractor {
  extract(ref: MessageRef, content: MessageContent): ExtractedFlight[];
}

/** Secrets are encrypted at rest and never returned to the browser. */
export interface CredentialVault {
  put(accountId: string, secret: string): Promise<void>;
  get(accountId: string): Promise<string | null>;
  delete(accountId: string): Promise<void>;
}

export interface PersistenceRepository {
  listAccounts(): Promise<InboxAccount[]>;
  saveAccount(account: InboxAccount): Promise<void>;
  deleteAccount(accountId: string): Promise<void>;
  saveMessageRefs(refs: MessageRef[]): Promise<void>;
  saveExtractions(flights: ExtractedFlight[]): Promise<void>;
  listExtractions(): Promise<ExtractedFlight[]>;
  listLegs(options?: { includeDeleted?: boolean }): Promise<FlightLeg[]>;
  saveLegs(legs: FlightLeg[]): Promise<void>;
  replaceTrips(trips: Trip[]): Promise<void>;
  listTrips(): Promise<Trip[]>;
}

export interface InboxService {
  listAccounts(): Promise<InboxAccount[]>;
  connect(request: ConnectRequest): Promise<InboxAccount>;
  disconnect(accountId: string): Promise<void>;
  sync(accountId: string): Promise<void>;
  subscribe(listener: (event: ScanProgressEvent) => void): Unsubscribe;
}

export type ConnectRequest =
  | { provider: 'gmail' }
  | { provider: 'mock' }
  | {
      provider: 'imap';
      host: string;
      port: number;
      emailAddress: string;
      appPassword: string;
    };

export type LegDraft = Pick<
  FlightLeg,
  'flightNumber' | 'departureAirport' | 'departureTime' | 'arrivalAirport' | 'arrivalTime'
>;

export interface HistorySnapshot {
  legs: FlightLeg[];
  trips: Trip[];
}

export interface FlightHistoryService {
  snapshot(): Promise<HistorySnapshot>;
  addLeg(draft: LegDraft): Promise<HistorySnapshot>;
  updateLeg(legId: string, draft: LegDraft): Promise<HistorySnapshot>;
  deleteLeg(legId: string): Promise<HistorySnapshot>;
  restoreLeg(legId: string): Promise<HistorySnapshot>;
  /** Dismisses the leg's current warnings. Missing fields still need filling in. */
  markReviewed(legId: string): Promise<HistorySnapshot>;
  /** Sets the status by hand and marks the leg reviewed; null returns to what the mail says. */
  setStatus(legId: string, status: UserStatus | null): Promise<HistorySnapshot>;
}

export interface RenderService {
  start(input: RendererInput): Promise<string>;
  subscribe(renderId: string, listener: (progress: RendererProgress) => void): Unsubscribe;
  downloadUrl(renderId: string): string;
}
