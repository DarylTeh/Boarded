import { describe, expect, it } from 'vitest';
import type { FlightLeg, LegDraft } from '../../../src/shared/contracts';
import { at, booking, extractMock, extractText, service } from './helpers';

const REF = '\nBooking reference: ZQX7LM';

const draftOf = (leg: FlightLeg): LegDraft => ({
  flightNumber: leg.flightNumber,
  departureAirport: leg.departureAirport,
  departureTime: leg.departureTime,
  arrivalAirport: leg.arrivalAirport,
  arrivalTime: leg.arrivalTime,
});

const mail = (text: string, subject = 'Your itinerary') =>
  extractText(text, { messageId: 'n', subject, receivedAt: '2026-02-01T00:00:00Z' });

/** The booked SQ638 after one more email. */
async function after(text: string, subject?: string) {
  const { legs } = await service().ingest([...booking({ id: 'a' }), ...mail(text, subject)]);
  return legs.map((l) => [l.flightNumber, l.status, l.needsReview]);
}

describe('location codes', () => {
  it.each([
    'Your flight from Terminal 2 gate D40 has been cancelled.',
    'Your flight from gate B22 has been cancelled.',
    'Your flight has been cancelled. Seat 12A, row 12, belt A3 and zone C1 no longer apply.',
    'Your flight from D40 has been cancelled.',
  ])('are never flight numbers: %s', async (sentence) => {
    expect(await after(sentence + REF)).toEqual([['SQ638', 'cancelled', false]]);
  });
});

describe('plain cancellations', () => {
  it.each([
    'Your flight has unfortunately been cancelled.',
    'Your flight has now been cancelled.',
    'We can confirm that your flight SQ638 has been cancelled.',
    'Flight SQ638 cancelled',
    'Your flight SQ 638 (SIN-NRT) has regrettably now been cancelled.',
    "We've cancelled your flight.",
    'Your flight has been\ncancelled.',
    'Status: Cancelled',
  ])('%s', async (sentence) => {
    expect(await after(sentence + REF)).toEqual([['SQ638', 'cancelled', false]]);
  });
});

describe('wording that cannot be classified', () => {
  it.each([
    'Your flight has not been cancelled.',
    'Regarding the cancellation affecting SQ638.',
    'SQ638 will not operate as planned.',
    'As you may know, your flight has been cancelled.',
    'If you have questions, your flight has been cancelled.',
    'Has your flight been delayed?',
    'We are cancelling your flight.',
    'Your flight is running late.',
    'Your departure has been pushed back.',
    'We are sorry about the delay to your journey.',
  ])('flags the flight and leaves its status: %s', async (sentence) => {
    expect(await after(sentence + REF)).toEqual([['SQ638', 'confirmed', true]]);
  });

  it.each([
    'If your flight is cancelled, we will contact you.',
    'Flights may be delayed by weather.',
    'Delays and cancellations are listed on our website.',
    'Free cancellation within 24 hours.',
  ])('leaves boilerplate alone: %s', async (sentence) => {
    expect(await after(sentence + REF)).toEqual([['SQ638', 'confirmed', false]]);
  });

  it('flags every flight when the message does not say which one', async () => {
    const block = (n: string, from: string, to: string, day: string) =>
      `Flight: ${n}\nFrom: (${from})\nTo: (${to})\nDeparture: ${day} Mar 2026 10:00`;
    const flights = mail(
      `One of your flights has been cancelled.${REF}\n${block('SQ 1', 'SIN', 'NRT', '14')}\n${block('SQ 2', 'NRT', 'SIN', '20')}`,
    );
    expect(flights.map((f) => [f.status, f.needsReview])).toEqual([
      ['confirmed', true],
      ['confirmed', true],
    ]);
  });

  it('lets a saved review settle the doubt until new doubtful mail arrives', async () => {
    const history = service();
    const first = await history.ingest([
      ...booking({ id: 'a' }),
      ...mail('Your flight has not been cancelled.' + REF),
    ]);
    const leg = at(first.legs);
    const saved = await history.updateLeg(leg.id, { ...draftOf(leg), flightNumber: 'SQ 640' });
    expect(at(saved.legs).needsReview).toBe(false);
    const later = extractText('Your flight has not been delayed.' + REF, {
      messageId: 'z',
      receivedAt: '2026-03-01T00:00:00Z',
    });
    expect(at((await history.ingest(later)).legs).needsReview).toBe(true);
  });
});

describe('uncertain targets', () => {
  it('does not guess a forwarded, undated notice onto a flight', async () => {
    const { legs } = await service().ingest([
      ...booking({ id: 'a' }),
      ...mail('SQ638 has been cancelled.', 'Fwd: SQ638 has been cancelled.'),
    ]);
    const booked = legs.find((l) => l.departureAirport === 'SIN');
    expect([booked?.status, booked?.needsReview]).toEqual(['confirmed', true]);
    expect(legs).toHaveLength(2);
  });

  it('flags a flight whose date nearly matches the notice', async () => {
    expect(await after('Flight SQ638 on 15 Mar 2026 has been cancelled.')).toContainEqual([
      'SQ638',
      'confirmed',
      true,
    ]);
  });
});

describe('promotional footers', () => {
  it('keeps an airline itinerary without a flight number or reference', () => {
    const flights = mail(
      'Your flight is confirmed.\nFrom: (SIN)\nTo: (NRT)\nDeparture: 14 Mar 2026 23:55\nBook now: extra baggage',
    );
    expect(flights.map((f) => [f.departureAirport, f.arrivalAirport])).toEqual([['SIN', 'NRT']]);
  });
});

describe('undo after newer mail', () => {
  it('returns the leg to the mail, including the newer time', async () => {
    const history = service();
    const leg = at((await history.ingest(extractMock('m09'))).legs);
    const time = leg.departureTime;
    if (!time) throw new Error('No departure time');
    const edit = { ...draftOf(leg), departureTime: { ...time, localTime: '14:00' } };
    await history.updateLeg(leg.id, edit);
    await history.ingest(extractMock('m10'));
    const { legs } = await history.updateLeg(leg.id, draftOf(leg));
    expect(legs.map((l) => [l.userEdited, l.departureTime?.localTime])).toEqual([[false, '15:40']]);
  });

  it('keeps a deliberate correction back to an old time on an unedited leg', async () => {
    const history = service();
    const old = at((await history.ingest(extractMock('m09'))).legs);
    await history.ingest(extractMock('m10'));
    const { legs } = await history.updateLeg(old.id, draftOf(old));
    expect(legs.map((l) => [l.userEdited, l.departureTime?.localTime])).toEqual([[true, '13:10']]);
  });
});
