import { describe, expect, it } from 'vitest';
import { extractHtml } from '../extractors/helpers';
import { booking, extractText, service } from './helpers';

type Row = { flightNumber: string | null; status: string; needsReview: boolean };
const show = (legs: Row[]) =>
  legs.map((l) => `${l.flightNumber} ${l.status} review=${l.needsReview}`).sort();
const run = async (flights: ReturnType<typeof booking>) =>
  show((await service().ingest(flights)).legs);
const first = () => booking({ id: 'a' });
const later = (intro: string, id = 'b') => booking({ id, at: '2026-02-01T00:00:00Z', intro });
const QUIET = ['SQ638 confirmed review=false'];
const FLAGGED = ['SQ638 confirmed review=true'];

describe('a list of conditions is not news', () => {
  const rights = 'You are entitled to a refund if:';
  it.each([
    `${rights}\n- your flight is cancelled\n- your flight is delayed by more than 3 hours`,
    `${rights}\n• your flight is cancelled\n• your flight is delayed by more than 3 hours`,
    `${rights}\n1. your flight is cancelled\n2. your flight is delayed by more than 3 hours`,
    `You're covered if:\nyour flight is cancelled\nyour flight is delayed by more than 3 hours`,
    `Cover applies when\n- your flight is cancelled\n- your booking is cancelled`,
  ])('ignores the items: %s', async (list) => {
    expect(await run([...first(), ...later(`Your e-ticket receipt.\n${list}`)])).toEqual(QUIET);
  });

  it('only flags capitalised items with no bullet', async () => {
    const list =
      'You are covered if:\nYour flight is cancelled\nYour flight is delayed by 3+ hours';
    expect(await run([...first(), ...later(`Your e-ticket receipt.\n${list}`)])).toEqual(FLAGGED);
  });

  it('ignores a delay item on a first confirmation', async () => {
    const intro =
      'Your booking is confirmed.\nYou can claim if:\n- your flight is delayed by more than 3 hours';
    expect(await run(booking({ id: 'a', intro }))).toEqual(QUIET);
  });

  it('ignores the items in a mail with a booking reference and no itinerary', async () => {
    const text = `${rights}\n- your flight is cancelled\n- your flight is delayed\nBooking reference: ZQX7LM`;
    const mail = extractText(text, {
      messageId: 'n',
      subject: 'Your cover',
      receivedAt: '2026-02-01T00:00:00Z',
    });
    expect(await run([...first(), ...mail])).toEqual(QUIET);
  });

  it('ignores the items of an HTML list', async () => {
    const html =
      '<p>Your e-ticket receipt.</p><p>Booking reference: ZQX7LM</p>' +
      "<p>You're covered if:</p><ul><li>your flight is cancelled</li>" +
      '<li>your flight is delayed by more than 3 hours</li></ul>';
    const mail = extractHtml(html, { messageId: 'h', receivedAt: '2026-02-01T00:00:00Z' });
    expect(await run([...first(), ...mail])).toEqual(QUIET);
  });

  it('only flags a statement in a run of bullets that names no flight', async () => {
    const list = '- Your flight is cancelled\n- Your seat is 12A';
    expect(await run([...first(), ...later(`Summary\n${list}`)])).toEqual(FLAGGED);
  });

  it('still believes a real statement after the list has ended', async () => {
    const text = `${rights}\n- your flight is delayed by more than 3 hours\nYour flight SQ638 has been cancelled.`;
    expect(await run([...first(), ...later(text)])).toEqual(['SQ638 cancelled review=true']);
  });

  it('still believes a bullet that names the flight', async () => {
    const text = 'Changes to your trip:\n- Flight SQ638 has been cancelled\n- Seat 12A released';
    expect(await run([...first(), ...later(text)])).toEqual(['SQ638 cancelled review=true']);
  });

  it('is not fooled by a salutation or heading ending in a colon', async () => {
    const text = 'Important update:\nYour flight SQ638 has been cancelled.';
    expect(await run([...first(), ...later(text)])).toEqual(['SQ638 cancelled review=true']);
  });
});

describe('a status read from an email is never silent', () => {
  it.each([
    ['Your flight SQ638 has been cancelled.', 'cancelled'],
    ['Your flight SQ638 has been delayed.', 'delayed'],
    ['Your flight SQ638 has been rescheduled.', 'changed'],
  ])('%s', async (text, status) => {
    expect(await run([...first(), ...later(text)])).toEqual([`SQ638 ${status} review=true`]);
  });

  it('flags a flight that a later plain itinerary brings back', async () => {
    const flights = [
      ...first(),
      ...later('Your flight SQ638 has been cancelled.'),
      ...booking({ id: 'c', at: '2026-03-01T00:00:00Z' }),
    ];
    expect(await run(flights)).toEqual(FLAGGED);
  });

  it('confirming keeps the status and clears the flag, also after a re-sync', async () => {
    const history = service();
    const flights = [...first(), ...later('Your flight SQ638 has been cancelled.')];
    const [leg] = (await history.ingest(flights)).legs;
    expect(show((await history.markReviewed(leg?.id ?? '')).legs)).toEqual([
      'SQ638 cancelled review=false',
    ]);
    expect(show((await history.ingest(flights)).legs)).toEqual(['SQ638 cancelled review=false']);
  });

  it('a new plain email does not re-open what was confirmed', async () => {
    const history = service();
    const flights = [...first(), ...later('Your flight SQ638 has been delayed.')];
    const [leg] = (await history.ingest(flights)).legs;
    await history.markReviewed(leg?.id ?? '');
    const again = await history.ingest(
      booking({ id: 'c', at: '2026-01-15T00:00:00Z', intro: 'Your receipt.' }),
    );
    expect(show(again.legs)).toEqual(['SQ638 delayed review=false']);
  });
});

describe('a status set by hand', () => {
  const cancelled = () => [...first(), ...later('Your flight SQ638 has been cancelled.')];

  it('wins over the mail, clears the flag and survives a re-sync', async () => {
    const history = service();
    const [leg] = (await history.ingest(cancelled())).legs;
    const set = await history.setStatus(leg?.id ?? '', 'confirmed');
    expect(show(set.legs)).toEqual(QUIET);
    expect(set.legs[0]?.userStatus).toBe('confirmed');
    expect(show((await history.ingest(cancelled())).legs)).toEqual(QUIET);
  });

  it('can cancel a flight the mail calls confirmed', async () => {
    const history = service();
    const [leg] = (await history.ingest(first())).legs;
    const set = await history.setStatus(leg?.id ?? '', 'cancelled');
    expect(show(set.legs)).toEqual(['SQ638 cancelled review=false']);
  });

  it('is flagged again, but kept, when a newer email reports a status', async () => {
    const history = service();
    const [leg] = (await history.ingest(cancelled())).legs;
    await history.setStatus(leg?.id ?? '', 'confirmed');
    const news = booking({
      id: 'c',
      at: '2026-03-01T00:00:00Z',
      intro: 'Your flight SQ638 has been delayed.',
    });
    expect(show((await history.ingest(news)).legs)).toEqual(FLAGGED);
  });

  it('returns to what the mail says when cleared', async () => {
    const history = service();
    const [leg] = (await history.ingest(cancelled())).legs;
    await history.setStatus(leg?.id ?? '', 'confirmed');
    const cleared = await history.setStatus(leg?.id ?? '', null);
    expect(show(cleared.legs)).toEqual(['SQ638 cancelled review=false']);
  });

  it('works on a manual entry', async () => {
    const history = service();
    const [leg] = (await history.ingest(first())).legs;
    const draft = {
      flightNumber: 'QF1',
      departureAirport: leg?.departureAirport ?? null,
      departureTime: leg?.departureTime ?? null,
      arrivalAirport: leg?.arrivalAirport ?? null,
      arrivalTime: leg?.arrivalTime ?? null,
    };
    const added = (await history.addLeg(draft)).legs.find((l) => l.flightNumber === 'QF1');
    const set = await history.setStatus(added?.id ?? '', 'cancelled');
    expect(show(set.legs)).toContain('QF1 cancelled review=false');
    expect(show((await history.ingest(first())).legs)).toContain('QF1 cancelled review=false');
  });
});
