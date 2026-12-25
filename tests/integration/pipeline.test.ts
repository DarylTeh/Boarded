/** Inbox -> MessageRef -> extractor -> legs -> trips -> RendererInput -> render job, over HTTP. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app/server/app';
import type { Airport, HistorySnapshot, InboxAccount } from '../../src/shared/contracts';
import { DEFAULT_VIDEO_CONFIG } from '../../src/shared/constants/video';
import { createAirportDirectory } from '../../src/shared/utils/airport-directory';
import { buildRendererInput } from '../../src/shared/utils/renderer-input';

interface ExpectedLeg {
  flightNumber: string | null;
  from: string;
  to: string;
  status: string;
}
const expected = JSON.parse(readFileSync('tests/fixtures/expected-outcomes.json', 'utf8')) as {
  scenarios: { legs: ExpectedLeg[] }[];
};
const describeLeg = (n: string | null, from: string | null, to: string | null, status: string) =>
  `${n ?? '-'} ${from}-${to} ${status}`;

const dataDir = mkdtempSync(join(tmpdir(), 'boarded-it-'));
const app = createApp({
  dataDir,
  projectRoot: resolve('.'),
  env: {},
  openExternal: () => undefined,
  renderVideo: async (_input, path) => writeFileSync(path, 'fake-mp4'),
});
let base = '';

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(res.status, `${method} ${path}`).toBe(200);
  return (await res.json()) as T;
}

async function syncAll() {
  for (const account of await api<InboxAccount[]>('/api/accounts'))
    await api(`/api/accounts/${account.accountId}/sync`, 'POST', {});
}

beforeAll(async () => {
  await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  await api('/api/accounts', 'POST', { provider: 'mock' });
  await api('/api/accounts', 'POST', { provider: 'mock' });
  await syncAll();
});

afterAll(() => {
  app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('full mock pipeline', () => {
  it('produces exactly the expected legs', async () => {
    const { legs } = await api<HistorySnapshot>('/api/history');
    const actual = legs.map((l) =>
      describeLeg(l.flightNumber, l.departureAirport, l.arrivalAirport, l.status),
    );
    const wanted = expected.scenarios
      .flatMap((s) => s.legs)
      .map((l) => describeLeg(l.flightNumber, l.from, l.to, l.status));
    expect(actual.sort()).toEqual(wanted.sort());
  });

  it('is unchanged by a second sync', async () => {
    const before = await api<HistorySnapshot>('/api/history');
    await syncAll();
    expect(await api<HistorySnapshot>('/api/history')).toEqual(before);
  });

  it('renders a selection, leaving cancelled and superseded legs out', async () => {
    const { legs, trips } = await api<HistorySnapshot>('/api/history');
    const airports = createAirportDirectory(await api<Airport[]>('/api/airports'));
    const input = buildRendererInput(legs, trips, airports, {
      ...DEFAULT_VIDEO_CONFIG,
      selectedTripIds: trips.map((t) => t.id),
    });
    expect(input.legs).toHaveLength(7);
    expect(input.excludedLegCount).toBe(2);
    const { renderId } = await api<{ renderId: string }>('/api/renders', 'POST', input);
    await expect
      .poll(async () => (await fetch(`${base}/api/renders/${renderId}/download`)).status)
      .toBe(200);
  });

  it('keeps a deletion through re-sync and can restore it', async () => {
    const [leg] = (await api<HistorySnapshot>('/api/history')).legs;
    if (!leg) throw new Error('no legs');
    await api(`/api/legs/${leg.id}`, 'DELETE');
    await syncAll();
    const has = (s: HistorySnapshot) => s.legs.some((l) => l.id === leg.id);
    expect(has(await api<HistorySnapshot>('/api/history'))).toBe(false);
    expect(has(await api<HistorySnapshot>(`/api/legs/${leg.id}/restore`, 'POST', {}))).toBe(true);
  });

  it('marks a leg reviewed over HTTP without dismissing missing details', async () => {
    const partial = (s: HistorySnapshot) => s.legs.find((l) => l.missingFields.length > 0);
    const leg = partial(await api<HistorySnapshot>('/api/history'));
    if (!leg) throw new Error('no partial leg');
    const after = await api<HistorySnapshot>(`/api/legs/${leg.id}/reviewed`, 'POST', {});
    expect(partial(after)?.needsReview).toBe(true);
  });

  it('sets a status by hand over HTTP, keeps it through re-sync and can clear it', async () => {
    const cancelled = (await api<HistorySnapshot>('/api/history')).legs.find(
      (l) => l.status === 'cancelled',
    );
    if (!cancelled) throw new Error('no cancelled leg');
    const find = (s: HistorySnapshot) => s.legs.find((l) => l.id === cancelled.id);
    const path = `/api/legs/${cancelled.id}/status`;
    const set = find(await api<HistorySnapshot>(path, 'POST', { status: 'confirmed' }));
    expect([set?.status, set?.needsReview]).toEqual(['confirmed', false]);
    await syncAll();
    expect(find(await api<HistorySnapshot>('/api/history'))?.status).toBe('confirmed');
    const bad = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'superseded' }),
    });
    expect(bad.status).toBe(400);
    const cleared = find(await api<HistorySnapshot>(path, 'POST', { status: null }));
    expect(cleared?.status).toBe('cancelled');
  });

  it('takes the Google registration in the app and keeps it encrypted', async () => {
    expect(await api('/api/config')).toEqual({ googleSignIn: false });
    const post = (body: unknown) =>
      fetch(`${base}/api/google-client`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await post({ clientId: 'not-a-client', clientSecret: 'test-only-value' })).status).toBe(
      400,
    );
    const clientId = '123-abc.apps.googleusercontent.com';
    expect((await post({ clientId, clientSecret: 'test-only-value' })).status).toBe(200);
    expect(await api('/api/config')).toEqual({ googleSignIn: true });
    const stored = readdirSync(dataDir)
      .filter((name) => name.startsWith('boarded.db'))
      .map((name) => readFileSync(join(dataDir, name)).toString('latin1'))
      .join('');
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.includes('test-only-value')).toBe(false);
  });

  it('rejects cross-site and form-encoded requests', async () => {
    const cross = await fetch(`${base}/api/history`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(cross.status).toBe(403);
    const form = await fetch(`${base}/api/accounts`, { method: 'POST', body: 'provider=mock' });
    expect(form.status).toBe(415);
  });
});
