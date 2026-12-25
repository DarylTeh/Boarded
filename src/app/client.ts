/** Browser implementations of the service ports, talking to the local server. */
import { z } from 'zod';
import {
  AirportSchema,
  AppErrorSchema,
  FlightLegSchema,
  InboxAccountSchema,
  RendererProgressSchema,
  ScanProgressEventSchema,
  TripSchema,
  type AppError,
  type FlightHistoryService,
  type InboxService,
  type RenderService,
} from '../shared/contracts';

const UNREACHABLE: AppError = {
  code: 'NETWORK',
  message: 'The local server is not reachable',
  retryable: true,
  module: 'app',
};

async function call<S extends z.ZodType>(
  schema: S,
  method: string,
  url: string,
  body?: unknown,
): Promise<z.infer<S>> {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // Services reject with AppError so the UI can show the server's safe message.
    const error = AppErrorSchema.safeParse(json);
    throw error.success ? error.data : UNREACHABLE;
  }
  return schema.parse(json) as z.infer<S>;
}

const RECONNECT_MS = 2000;

/** EventSource gives up after a non-200 reply (a restarting server), so reopen it ourselves. */
function listen<S extends z.ZodType>(url: string, schema: S, listener: (v: z.infer<S>) => void) {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    source = new EventSource(url);
    source.onmessage = (event) => {
      const parsed = schema.safeParse(JSON.parse(String(event.data)));
      if (parsed.success) listener(parsed.data as z.infer<S>);
    };
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, RECONNECT_MS);
    };
  };
  open();
  return () => {
    clearTimeout(timer);
    source.close();
  };
}

const Snapshot = z.object({ legs: z.array(FlightLegSchema), trips: z.array(TripSchema) });
const Nothing = z.null();

export const inboxClient: InboxService = {
  listAccounts: () => call(z.array(InboxAccountSchema), 'GET', '/api/accounts'),
  connect: (request) => call(InboxAccountSchema, 'POST', '/api/accounts', request),
  disconnect: async (id) => void (await call(Nothing, 'DELETE', `/api/accounts/${id}`)),
  sync: async (id) => void (await call(Nothing, 'POST', `/api/accounts/${id}/sync`, {})),
  subscribe: (listener) => listen('/api/events', ScanProgressEventSchema, listener),
};

export const historyClient: FlightHistoryService = {
  snapshot: () => call(Snapshot, 'GET', '/api/history'),
  addLeg: (draft) => call(Snapshot, 'POST', '/api/legs', draft),
  updateLeg: (id, draft) => call(Snapshot, 'PUT', `/api/legs/${id}`, draft),
  deleteLeg: (id) => call(Snapshot, 'DELETE', `/api/legs/${id}`),
  restoreLeg: (id) => call(Snapshot, 'POST', `/api/legs/${id}/restore`, {}),
  markReviewed: (id) => call(Snapshot, 'POST', `/api/legs/${id}/reviewed`, {}),
  setStatus: (id, status) => call(Snapshot, 'POST', `/api/legs/${id}/status`, { status }),
};

export const renderClient: RenderService = {
  start: async (input) =>
    (await call(z.object({ renderId: z.string() }), 'POST', '/api/renders', input)).renderId,
  subscribe: (id, listener) =>
    listen(`/api/renders/${id}/events`, RendererProgressSchema, listener),
  downloadUrl: (id) => `/api/renders/${id}/download`,
};

export const fetchAirports = () => call(z.array(AirportSchema), 'GET', '/api/airports');
const Config = z.object({ googleSignIn: z.boolean() });
export const saveGoogleClient = (clientId: string, clientSecret: string) =>
  call(Config, 'POST', '/api/google-client', { clientId, clientSecret });
export const fetchConfig = () =>
  call(z.object({ googleSignIn: z.boolean() }), 'GET', '/api/config');
