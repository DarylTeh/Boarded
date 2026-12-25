import { describe, expect, it } from 'vitest';
import type { LegDraft } from '../../../src/shared/contracts';
import { FlightLegSchema, TripSchema } from '../../../src/shared/contracts';
import { at, booking, extractMock, extractText, memoryRepository, service } from './helpers';

const draftOf = (leg: LegDraft): LegDraft => ({
  flightNumber: leg.flightNumber,
  departureAirport: leg.departureAirport,
  departureTime: leg.departureTime,
  arrivalAirport: leg.arrivalAirport,
  arrivalTime: leg.arrivalTime,
});

describe('status changes and conflicts', () => {
  it('keeps a cancellation even when an older confirmation is forwarded later', async () => {
    const forward = extractText(
      'Flight: CX 734\nFrom: (SIN)\nTo: (HKG)\nDeparture: 05 May 2026 09:10\nBooking reference: H3NV8Q',
      { messageId: 'fwd', subject: 'Fwd: Flight confirmation', receivedAt: '2026-04-25T00:00:00Z' },
    );
    const { legs } = await service().ingest([...extractMock('m06'), ...forward]);
    expect(legs.map((l) => l.status)).toEqual(['cancelled']);
  });

  it('takes the delayed times and records the history', async () => {
    const { legs } = await service().ingest([...extractMock('m10'), ...extractMock('m09')]);
    expect(at(legs, 0).departureTime?.localTime).toBe('15:40');
    expect(at(legs, 0).statusHistory.map((c) => c.status)).toEqual(['confirmed', 'delayed']);
  });

  it('keeps one leg when a delay moves the date', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a' }),
      ...booking({
        id: 'b',
        at: '2026-03-14T00:00:00Z',
        intro: 'Your flight is delayed.',
        date: '15 Mar 2026',
        dep: '01:00',
      }),
    ]);
    expect(legs).toHaveLength(1);
    expect(at(legs, 0).departureTime?.localDate).toBe('2026-03-15');
  });

  it('links a rebooked flight to its replacement', async () => {
    const { legs } = await service().ingest([...extractMock('m07'), ...extractMock('m08')]);
    const [old, next] = [at(legs), at(legs, 1)];
    expect(old.replacedByLegId).toBe(next.id);
    expect(next.replacesLegId).toBe(old.id);
  });

  it('keeps a replaced flight that was never confirmed by another email', async () => {
    const { legs, trips } = await service().ingest(extractMock('m08'));
    const [next, old] = [at(legs), at(legs, 1)];
    // The replaced flight has no known time, so it sorts last within its day.
    expect([next.flightNumber, next.status]).toEqual(['QF419', 'changed']);
    expect([old.flightNumber, old.status, old.needsReview]).toEqual(['QF405', 'superseded', true]);
    expect(old.replacedByLegId).toBe(next.id);
    expect(trips).toHaveLength(1);
  });

  it('applies a booking-only cancellation to every flight of the booking', async () => {
    const notice = extractText('Your booking has been cancelled.\nBooking reference: P8QF3H', {
      messageId: 'n',
      sender: 'do-not-reply@emirates.com',
      receivedAt: '2026-09-01T00:00:00Z',
    });
    const { legs } = await service().ingest([...notice, ...extractMock('m12')]);
    expect(legs.map((l) => l.status)).toEqual(['cancelled', 'cancelled']);
    expect(at(legs, 0).sourceMessageIds).toEqual(['m12', 'n']);
  });

  it('applies a cancellation that names only the flight and date', async () => {
    const notice = extractText('Your flight CX734 on 05 May 2026 has been cancelled.', {
      messageId: 'n',
      sender: 'x@cathaypacific.com',
      receivedAt: '2026-04-20T00:00:00Z',
    });
    const { legs } = await service().ingest([...notice, ...extractMock('m05')]);
    expect(legs.map((l) => l.status)).toEqual(['cancelled']);
  });

  it('flags confirmations that disagree on time', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a' }),
      ...booking({ id: 'b', at: '2026-01-02T00:00:00Z', dep: '22:00' }),
    ]);
    expect(legs).toHaveLength(1);
    expect(at(legs, 0).needsReview).toBe(true);
  });

  it('flags, and does not merge, two flight numbers on the same route and time', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a' }),
      ...booking({ id: 'b', flight: 'NH 6238' }),
    ]);
    expect(legs).toHaveLength(2);
    expect(at(legs, 0).ambiguousWithLegIds).toEqual([at(legs, 1).id]);
    expect(legs.every((l) => l.needsReview)).toBe(true);
  });

  it('leaves a numberless record separate when it fits two flights', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a', dep: '08:00' }),
      ...booking({ id: 'b', flight: 'SQ 12', dep: '20:00' }),
      ...booking({ id: 'c', flight: '', dep: '' }),
    ]);
    expect(legs).toHaveLength(3);
  });

  it('retires the partial row once a fuller email identifies the same flight', async () => {
    const repository = memoryRepository();
    const history = service(repository);
    await history.ingest(booking({ id: 'a', flight: '' }));
    const { legs } = await history.ingest(booking({ id: 'b', reference: 'OTHER1' }));
    expect(legs.map((l) => [l.flightNumber, l.sourceMessageIds])).toEqual([['SQ638', ['a', 'b']]]);
    expect((await history.snapshot()).legs).toHaveLength(1);
  });

  it('keeps an unknown airport, flags it and leaves it out of the distance', async () => {
    const { legs, trips } = await service().ingest(booking({ id: 'a', to: 'QQQ' }));
    expect(at(legs, 0).arrivalAirport).toBe('QQQ');
    expect(at(legs, 0).needsReview).toBe(true);
    expect(trips[0]).toMatchObject({ totalDistanceKm: 0, distanceIncomplete: true });
  });
});

describe('trips', () => {
  it('groups connections and totals great-circle distance', async () => {
    const { legs, trips } = await service().ingest(extractMock('m12'));
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({
      legIds: legs.map((l) => l.id),
      origin: 'SIN',
      destination: 'LHR',
      startDate: '2026-09-10',
      endDate: '2026-09-10',
      distanceIncomplete: false,
    });
    // SIN-DXB about 5840 km plus DXB-LHR about 5500 km.
    expect(at(trips, 0).totalDistanceKm).toBeGreaterThan(11_200);
    expect(at(trips, 0).totalDistanceKm).toBeLessThan(11_500);
    legs.forEach((l) => FlightLegSchema.parse(l));
    trips.forEach((t) => TripSchema.parse(t));
  });

  it('keeps unrelated same-day journeys apart', async () => {
    const { trips } = await service().ingest([
      ...booking({ id: 'a', dep: '08:00', arr: '16:00' }),
      ...booking({
        id: 'b',
        flight: 'QF 1',
        from: 'SYD',
        to: 'MEL',
        dep: '18:00',
        arr: '19:30',
        reference: 'QQQ111',
      }),
    ]);
    expect(trips).toHaveLength(2);
  });

  it('sorts legs across time zones by instant', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a', flight: 'SQ 1', from: 'LHR', to: 'CDG', dep: '08:00' }),
      ...booking({ id: 'b', flight: 'SQ 2', from: 'NRT', to: 'KIX', dep: '10:00' }),
    ]);
    // 10:00 in Tokyo is earlier than 08:00 in London.
    expect(legs.map((l) => l.flightNumber)).toEqual(['SQ2', 'SQ1']);
  });
});

describe('user changes', () => {
  async function seeded() {
    const history = service();
    const { legs } = await history.ingest(extractMock('m09'));
    return { history, leg: at(legs, 0) };
  }

  it('never overwrites an edited leg, but still records a later status', async () => {
    const { history, leg } = await seeded();
    await history.updateLeg(leg.id, { ...draftOf(leg), flightNumber: 'TG 414' });
    const { legs } = await history.ingest([...extractMock('m10'), ...extractMock('m09')]);
    expect(legs).toHaveLength(1);
    expect(legs[0]).toMatchObject({
      id: leg.id,
      flightNumber: 'TG414',
      userEdited: true,
      status: 'delayed',
      sourceMessageIds: ['m09', 'm10'],
    });
    expect(at(legs, 0).departureTime?.localTime).toBe('13:10');
  });

  it('keeps a deletion through re-ingest and can restore it', async () => {
    const { history, leg } = await seeded();
    await history.deleteLeg(leg.id);
    const after = await history.ingest([...extractMock('m09'), ...extractMock('m10')]);
    expect(after).toEqual({ legs: [], trips: [] });
    const restored = await history.restoreLeg(leg.id);
    expect(restored.legs.map((l) => l.id)).toEqual([leg.id]);
    expect(restored.trips).toHaveLength(1);
  });

  it('keeps a deleted partial row deleted when a fuller email arrives', async () => {
    const history = service();
    const { legs } = await history.ingest(booking({ id: 'a', flight: '' }));
    await history.deleteLeg(at(legs, 0).id);
    expect((await history.ingest(booking({ id: 'b' }))).legs).toEqual([]);
  });

  it('adds manual legs, normalized and grouped, that survive re-ingest', async () => {
    const { history, leg } = await seeded();
    const draft: LegDraft = {
      flightNumber: 'sq-011',
      departureAirport: 'sin',
      departureTime: null,
      arrivalAirport: 'NRT',
      arrivalTime: null,
    };
    await history.addLeg(draft);
    const { legs } = await history.ingest(extractMock('m09'));
    expect(legs).toHaveLength(2);
    expect(legs.find((l) => l.id !== leg.id)).toMatchObject({
      flightNumber: 'SQ011',
      departureAirport: 'SIN',
      needsReview: true,
      missingFields: ['departureTime', 'arrivalTime'],
      userEdited: true,
    });
  });

  it('rejects an unknown leg id', async () => {
    await expect(service().deleteLeg('nope')).rejects.toThrow('Flight not found');
  });
});
