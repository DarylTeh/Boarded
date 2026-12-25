import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import type {
  Airport,
  ConnectRequest,
  FlightHistoryService,
  FlightLeg,
  FlightTime,
  HistorySnapshot,
  InboxAccount,
  InboxService,
  LegDraft,
  RendererInput,
  RendererProgress,
  RenderService,
  ScanProgressEvent,
  Trip,
  UserStatus,
} from '../../../src/shared/contracts';
import { createEmitter } from '../../../src/shared/events/emitter';
import { createAirportDirectory } from '../../../src/shared/utils/airport-directory';
import { BoardedApp } from '../../../src/ui/BoardedApp';

const airport = (iata: string, city: string, cc: string, lat: number, lon: number): Airport => ({
  iata,
  icao: null,
  name: `${city} Airport`,
  city,
  country: `Country ${cc}`,
  countryCode: cc,
  latitude: lat,
  longitude: lon,
  timeZone: `Zone/${city}`,
  flagId: cc.toLowerCase(),
});

export const airports = createAirportDirectory([
  airport('SIN', 'Singapore', 'SG', 1.36, 103.99),
  airport('NRT', 'Tokyo', 'JP', 35.77, 140.39),
  airport('LHR', 'London', 'GB', 51.47, -0.45),
  airport('DPS', 'Denpasar', 'ID', -8.75, 115.17),
]);

export const time = (date: string, clock = '09:00'): FlightTime => ({
  originalText: `${date} at ${clock}`,
  localDate: date,
  localTime: clock,
  timeZoneText: null,
  timeZone: null,
  utc: null,
  confidence: 'high',
});

export function leg(id: string, over: Partial<FlightLeg> = {}): FlightLeg {
  return {
    id,
    tripId: `trip-${id}`,
    flightNumber: 'SQ638',
    departureAirport: 'SIN',
    departureTime: time('2026-03-10'),
    arrivalAirport: 'NRT',
    arrivalTime: time('2026-03-10', '17:00'),
    status: 'confirmed',
    needsReview: false,
    missingFields: [],
    sortKey: id,
    sourceMessageIds: [],
    bookingReferences: [],
    statusHistory: [],
    replacesLegId: null,
    replacedByLegId: null,
    reviewedMessageIds: [],
    userStatus: null,
    ambiguousWithLegIds: [],
    userEdited: false,
    deletedAt: null,
    ...over,
  };
}

const tripOf = (l: FlightLeg): Trip => ({
  id: l.tripId,
  legIds: [l.id],
  startDate: l.departureTime?.localDate ?? null,
  endDate: l.arrivalTime?.localDate ?? null,
  origin: l.departureAirport,
  destination: l.arrivalAirport,
  totalDistanceKm: 1000,
  distanceIncomplete: false,
  needsReview: l.needsReview,
});

export function fakeHistory(initial: FlightLeg[]) {
  let legs = initial;
  let next = 1;
  const snap = (): HistorySnapshot => {
    const live = legs.filter((l) => l.deletedAt === null);
    const trips = new Map<string, Trip>();
    for (const l of live) {
      const trip = trips.get(l.tripId);
      if (trip) trip.legIds.push(l.id);
      else trips.set(l.tripId, tripOf(l));
    }
    return { legs: live, trips: [...trips.values()] };
  };
  const edit = async (id: string, change: Partial<FlightLeg>) => {
    legs = legs.map((l) => (l.id === id ? { ...l, ...change } : l));
    return snap();
  };
  return {
    snapshot: vi.fn(async () => snap()),
    addLeg: vi.fn(async (draft: LegDraft) => {
      legs = [...legs, leg(`new-${next++}`, draft)];
      return snap();
    }),
    updateLeg: vi.fn((id: string, draft: LegDraft) => edit(id, draft)),
    deleteLeg: vi.fn((id: string) => edit(id, { deletedAt: '2026-01-01T00:00:00Z' })),
    restoreLeg: vi.fn((id: string) => edit(id, { deletedAt: null })),
    markReviewed: vi.fn((id: string) => edit(id, { needsReview: false })),
    setStatus: vi.fn((id: string, status: UserStatus | null) =>
      edit(id, { needsReview: false, userStatus: status, status: status ?? 'confirmed' }),
    ),
  } satisfies FlightHistoryService;
}

export const account = (over: Partial<InboxAccount> = {}): InboxAccount => ({
  accountId: 'acc-1',
  provider: 'mock',
  emailAddress: 'demo@example.com',
  status: 'connected',
  connectedAt: '2026-01-01T00:00:00Z',
  lastSyncedAt: null,
  syncCursor: null,
  ...over,
});

export function fakeInbox(initial: InboxAccount[] = []) {
  let accounts = initial;
  const events = createEmitter<ScanProgressEvent>();
  return {
    events,
    listAccounts: vi.fn(async () => accounts),
    connect: vi.fn(async (request: ConnectRequest) => {
      const n = accounts.length + 1;
      const created = account({
        accountId: `acc-${n}`,
        provider: request.provider,
        emailAddress: `user${n}@example.com`,
      });
      accounts = [...accounts, created];
      return created;
    }),
    disconnect: vi.fn(async (id: string) => {
      accounts = accounts.filter((a) => a.accountId !== id);
    }),
    sync: vi.fn<InboxService['sync']>(async () => {}),
    subscribe: (listener: (e: ScanProgressEvent) => void) => events.subscribe(listener),
  } satisfies InboxService & { events: unknown };
}

export function fakeRender() {
  const events = createEmitter<RendererProgress>();
  let next = 1;
  return {
    events,
    start: vi.fn<RenderService['start']>(async () => `render-${next++}`),
    subscribe: (_id: string, listener: (p: RendererProgress) => void) => events.subscribe(listener),
    downloadUrl: (id: string) => `/api/render/${id}/file`,
  } satisfies RenderService & { events: unknown };
}

export const Preview = ({ input }: { input: RendererInput }) => (
  <pre data-testid="preview">{JSON.stringify(input)}</pre>
);
export const previewInput = () =>
  JSON.parse(screen.getByTestId('preview').textContent ?? '') as RendererInput;

interface SetupOptions {
  legs?: FlightLeg[];
  accounts?: InboxAccount[];
  googleSignIn?: boolean;
}

export function setup(options: SetupOptions = {}) {
  const onGoogleSetup = vi.fn<(clientId: string, clientSecret: string) => Promise<void>>(
    async () => undefined,
  );
  const inbox = fakeInbox(options.accounts);
  const history = fakeHistory(options.legs ?? []);
  const renderer = fakeRender();
  render(
    <BoardedApp
      services={{ inbox, history, render: renderer }}
      airports={airports}
      PreviewComponent={Preview}
      googleSignIn={options.googleSignIn ?? false}
      onGoogleSetup={onGoogleSetup}
    />,
  );
  return { inbox, history, renderer, onGoogleSetup };
}

export const goTo = (step: 'Connect' | 'Review' | 'Customize' | 'Export') =>
  fireEvent.click(
    screen.getByRole('navigation', { name: 'Progress' }).querySelectorAll('button')[
      ['Connect', 'Review', 'Customize', 'Export'].indexOf(step)
    ] as HTMLButtonElement,
  );

/** jsdom has no layout; give scroll containers and rows a size so virtualization can run. */
export function useFakeLayout() {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.index === undefined ? 600 : 100;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
}
