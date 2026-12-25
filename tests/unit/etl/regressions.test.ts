import { describe, expect, it } from 'vitest';
import type { FlightLeg, LegDraft } from '../../../src/shared/contracts';
import { at, booking, extractMock, extractText, service } from './helpers';

const draftOf = (leg: FlightLeg): LegDraft => ({
  flightNumber: leg.flightNumber,
  departureAirport: leg.departureAirport,
  departureTime: leg.departureTime,
  arrivalAirport: leg.arrivalAirport,
  arrivalTime: leg.arrivalTime,
});

const mail = (text: string, id = 'n', receivedAt = '2026-02-01T00:00:00Z') =>
  extractText(text, { messageId: id, receivedAt });

const statuses = (legs: FlightLeg[]) => legs.map((l) => [l.flightNumber, l.status]);

const twoFlights = () => [
  ...booking({ id: 'a' }),
  ...booking({ id: 'b', flight: 'SQ 12', from: 'NRT', to: 'LAX', date: '20 Mar 2026' }),
];

describe('notices naming a flight (F1)', () => {
  const flagged = (legs: FlightLeg[]) =>
    legs.map((l) => [l.flightNumber, l.status, l.needsReview, l.departureAirport]);

  it('cancels only that flight when the booking identifies it', async () => {
    const { legs } = await service().ingest([
      ...twoFlights(),
      ...mail('SQ638 has been cancelled.\nBooking reference: ZQX7LM'),
    ]);
    expect(statuses(legs)).toEqual([
      ['SQ638', 'cancelled'],
      ['SQ12', 'confirmed'],
    ]);
  });

  it('flags, without cancelling, when neither date nor booking identifies the flight', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a', date: '14 Jan 2026', reference: 'AAA111' }),
      ...booking({ id: 'b', date: '14 Mar 2026', reference: 'BBB222' }),
      ...mail('SQ638 has been cancelled.'),
    ]);
    expect(flagged(legs)).toEqual([
      ['SQ638', 'confirmed', false, 'SIN'],
      ['SQ638', 'confirmed', true, 'SIN'],
      ['SQ638', 'cancelled', true, null],
    ]);
  });

  it('keeps the notice visible when the flight arrives later', async () => {
    const history = service();
    const first = await history.ingest(mail('SQ638 has been cancelled.'));
    expect(statuses(first.legs)).toEqual([['SQ638', 'cancelled']]);
    const { legs } = await history.ingest(booking({ id: 'a' }));
    expect(flagged(legs)).toEqual([
      ['SQ638', 'confirmed', true, 'SIN'],
      ['SQ638', 'cancelled', true, null],
    ]);
  });

  it('never reverts a delay with a notice about another flight or a restated row', async () => {
    const delay = mail('Your flight SQ638 is delayed.\nBooking reference: ZQX7LM', 'd');
    const other = mail(
      'SQ12 has been cancelled.\nBooking reference: ZQX7LM\n\nFlight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nDeparture: 14 Mar 2026 23:55',
      'e',
      '2026-02-02T00:00:00Z',
    );
    const { legs } = await service().ingest([...twoFlights(), ...delay, ...other]);
    expect(statuses(legs)).toEqual([
      ['SQ638', 'delayed'],
      ['SQ12', 'cancelled'],
    ]);
  });
});

describe('status wording (F2)', () => {
  it.each([
    'Your flight has been cancelled and you can request a refund.',
    'Your flight has been cancelled, see our cancellation policy.',
  ])('%s', async (sentence) => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a' }),
      ...mail(`${sentence}\nBooking reference: ZQX7LM`),
    ]);
    expect(legs.map((l) => l.status)).toEqual(['cancelled']);
  });

  it.each([
    'Cancellation insurance is available for this booking.',
    'You can cancel free of charge if your flight is delayed.',
    'Terms apply when a flight is cancelled.',
  ])('ignores: %s', (sentence) => {
    expect(mail(`${sentence}\nBooking reference: ZQX7LM`)).toEqual([]);
  });
});

describe('partial rows (F6)', () => {
  it('keeps a second segment that only names a flight', () => {
    const flights = mail(
      'Booking reference: ZQX7LM\nFlight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nFlight: SQ12',
    );
    expect(flights.map((f) => [f.flightNumber, f.needsReview])).toEqual([
      ['SQ638', true],
      ['SQ12', true],
    ]);
  });

  it('is not put off by a promotional footer', () => {
    const flights = mail(
      'Flight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nDeparture: 14 Mar 2026 23:55\nBook now: extra baggage',
    );
    expect(flights.map((f) => f.flightNumber)).toEqual(['SQ638']);
  });
});

describe('user edits', () => {
  it('keeps an unknown airport under review (F11)', async () => {
    const history = service();
    const leg = at((await history.ingest(booking({ id: 'a' }))).legs);
    const { legs } = await history.updateLeg(leg.id, { ...draftOf(leg), arrivalAirport: 'QQQ' });
    expect(at(legs).needsReview).toBe(true);
  });

  it('lets mail apply again once an edit is undone (F8)', async () => {
    const history = service();
    const leg = at((await history.ingest(extractMock('m09'))).legs);
    const changed = await history.updateLeg(leg.id, { ...draftOf(leg), flightNumber: 'TG 414' });
    expect(at(changed.legs).userEdited).toBe(true);
    const undone = await history.updateLeg(leg.id, draftOf(leg));
    expect(undone.legs.map((l) => [l.id, l.userEdited])).toEqual([[leg.id, false]]);
    const { legs } = await history.ingest(extractMock('m10'));
    expect(at(legs).departureTime?.localTime).toBe('15:40');
    expect(legs).toHaveLength(1);
  });
});

describe('replacement without a date', () => {
  const rebooking = () =>
    mail(
      'You have been rebooked. QF 405 has been replaced.\nBooking reference: R9TT4C\nFlight: QF 419\nFrom: (SYD)\nTo: (MEL)\nDeparture: 12 Jun 2026 09:00',
      'r',
      '2026-06-01T00:00:00Z',
    );

  it('records the unmatched flight as a superseded partial leg', async () => {
    const { legs } = await service().ingest(rebooking());
    expect(statuses(legs).sort()).toEqual([
      ['QF405', 'superseded'],
      ['QF419', 'changed'],
    ]);
  });

  it('supersedes the booked flight when it is known', async () => {
    const { legs } = await service().ingest([...rebooking(), ...extractMock('m07')]);
    expect(legs).toHaveLength(2);
    expect(legs.find((l) => l.flightNumber === 'QF405')?.status).toBe('superseded');
  });
});
