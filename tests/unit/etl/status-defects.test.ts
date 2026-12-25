import { describe, expect, it } from 'vitest';
import { booking, extractText, service } from './helpers';

const REF = '\nBooking reference: ZQX7LM';
const mail = (text: string, id = 'n') =>
  extractText(text, {
    messageId: id,
    subject: 'Your itinerary',
    receivedAt: '2026-02-01T00:00:00Z',
  });
const outbound = () => booking({ id: 'a' });
const back = () =>
  booking({ id: 'b', flight: 'SQ 637', from: 'NRT', to: 'SIN', date: '20 Mar 2026' });
const show = (legs: { flightNumber: string | null; status: string; needsReview: boolean }[]) =>
  legs.map((l) => `${l.flightNumber} ${l.status} review=${l.needsReview}`).sort();
const run = async (flights: ReturnType<typeof booking>) =>
  show((await service().ingest(flights)).legs);

describe('policy footers never change a status', () => {
  it.each([
    'Where a flight is cancelled, passengers are entitled to a refund.',
    'Once your booking is cancelled, it cannot be reinstated.',
    'Any flight that is cancelled will be refunded.',
    'To cancel your booking, visit our website.',
    'You can change your flight online.',
  ])('%s', async (s) => {
    const flights = booking({ id: 'a', intro: `Your booking is confirmed.\n${s}` });
    expect(await run(flights)).toEqual(['SQ638 confirmed review=false']);
  });
});

describe('a notice about one flight does not reach the whole booking', () => {
  it.each([
    'A flight in your booking has been cancelled.',
    'Your flight on booking ZQX7LM has been cancelled.',
  ])('%s', async (s) => {
    const result = await run([...outbound(), ...back(), ...mail(s + REF)]);
    expect(result).toEqual(['SQ637 confirmed review=true', 'SQ638 confirmed review=true']);
  });

  it('still cancels everything when the booking itself is cancelled', async () => {
    const result = await run([
      ...outbound(),
      ...back(),
      ...mail(`Your booking has been cancelled.${REF}`),
    ]);
    expect(result).toEqual(['SQ637 cancelled review=false', 'SQ638 cancelled review=false']);
  });
});

describe('plain change wording is never ignored', () => {
  it.each([
    "We've changed your flight SQ638.",
    "Your flight's been moved.",
    'There has been a change to your flight SQ638.',
    'We need to cancel your flight.',
    'We have to cancel your flight.',
    "SQ638 won't operate.",
    'Your flight SQ638 is not operating.',
    'SQ638 has been called off.',
  ])('%s', async (s) => {
    expect(await run([...outbound(), ...mail(s + REF)])).not.toEqual([
      'SQ638 confirmed review=false',
    ]);
  });
});

describe('mark reviewed', () => {
  it('clears the flag, survives a re-sync, and returns for newer doubtful mail', async () => {
    const history = service();
    const flights = [...outbound(), ...mail(`Your flight may be delayed.${REF} We are sorry.`)];
    await history.ingest([...outbound(), ...mail(`Has your flight been delayed?${REF}`)]);
    const [leg] = (await history.snapshot()).legs;
    if (!leg) throw new Error('no leg');
    expect(leg.needsReview).toBe(true);
    expect(show((await history.markReviewed(leg.id)).legs)).toEqual([
      'SQ638 confirmed review=false',
    ]);
    expect(show((await history.ingest(flights.slice(0, 1))).legs)).toEqual([
      'SQ638 confirmed review=false',
    ]);
    const later = await history.ingest(mail(`We are sorry about the delay.${REF}`, 'later'));
    expect(show(later.legs)).toEqual(['SQ638 confirmed review=true']);
  });

  it('cannot dismiss missing details', async () => {
    const history = service();
    const { legs } = await history.ingest(booking({ id: 'a', flight: '' }));
    const after = await history.markReviewed(legs[0]?.id ?? '');
    expect(after.legs[0]?.needsReview).toBe(true);
  });
});

describe('a cancellation never lands on the replacement flight', () => {
  it('keeps the target to the flight the sentence is about', async () => {
    const s = 'Your flight SQ638 has been cancelled and you have been rebooked on SQ636.';
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual([
      'SQ636 confirmed review=true',
      'SQ638 cancelled review=false',
    ]);
  });

  it('cancels the booked flight when only the new one is numbered', async () => {
    const s = 'Your flight has been cancelled and we have rebooked you on SQ636.';
    // Both are flagged: the email also announces a new flight whose details are not known.
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual([
      'SQ636 confirmed review=true',
      'SQ638 cancelled review=true',
    ]);
  });

  it('does not cancel a flight first seen in the cancellation email', async () => {
    const block =
      'Flight: SQ 636\nFrom: (SIN)\nTo: (NRT)\nDeparture: 15 Mar 2026 09:00\nArrival: 15 Mar 2026 17:00';
    const text = `Unfortunately your flight has been cancelled.${REF}\n${block}`;
    expect(await run([...outbound(), ...mail(text)])).toEqual([
      'SQ636 confirmed review=true',
      'SQ638 confirmed review=true',
    ]);
  });
});

describe('explicit cancellations survive trailing offers', () => {
  it.each([
    "We've cancelled your flight, and you may be entitled to a refund.",
    "We've had to cancel flight SQ638, but you can change to another flight for free.",
    'We have had to cancel your flight and can offer you a refund.',
    'Your flight SQ638 to Tokyo has been cancelled.',
  ])('%s', async (s) => {
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual(['SQ638 cancelled review=false']);
  });
});

describe('delay wording at least flags the flight', () => {
  it.each([
    'Your flight SQ638 will now depart at 01:30.',
    'Flight SQ638 is experiencing delays.',
    'The departure time for SQ638 is now 01:30.',
    'We are delaying flight SQ638.',
  ])('%s', async (s) => {
    expect(await run([...outbound(), ...mail(s + REF)])).not.toEqual([
      'SQ638 confirmed review=false',
    ]);
  });

  it('does not treat a gate move as a schedule change', async () => {
    const s = 'Your flight SQ638 has been moved to gate C12.';
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual(['SQ638 confirmed review=true']);
  });
});

describe('a named cancellation is not overwritten by rebooking wording', () => {
  const titled = (text: string, subject: string) =>
    extractText(text, { messageId: 'n', subject, receivedAt: '2026-02-01T00:00:00Z' });

  it('keeps the cancelled flight cancelled across two sentences', async () => {
    const s = 'Your flight SQ638 has been cancelled. You have been rebooked on flight SQ636.';
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual([
      'SQ636 changed review=true',
      'SQ638 cancelled review=false',
    ]);
  });

  it.each([
    ['Schedule change', 'Your flight SQ638 has been cancelled.'],
    ['You have been rebooked - ZQX7LM', 'Your flight SQ638 has been cancelled.'],
    ['Your booking', 'Flight SQ638 has been cancelled. Your itinerary has changed.'],
  ])('%s / %s', async (subject, body) => {
    expect(await run([...outbound(), ...titled(body + REF, subject)])).toEqual([
      'SQ638 cancelled review=false',
    ]);
  });

  it('is not fooled by a second copy of an email that lists only the new flight', async () => {
    const block =
      'Flight: SQ 636\nFrom: (SIN)\nTo: (NRT)\nDeparture: 15 Mar 2026 09:00\nArrival: 15 Mar 2026 17:00';
    const text = `Unfortunately your flight has been cancelled.${REF}\n${block}`;
    expect(await run([...outbound(), ...mail(text, 'n1'), ...mail(text, 'n2')])).toEqual([
      'SQ636 confirmed review=true',
      'SQ638 confirmed review=true',
    ]);
  });
});

describe('more wording', () => {
  it('ignores a fare rule line', async () => {
    const flights = booking({
      id: 'a',
      intro: 'Your booking is confirmed.\nFlight change: Allowed with fee',
    });
    expect(await run(flights)).toEqual(['SQ638 confirmed review=false']);
  });

  it.each([
    'We will notify you of any changes to your flight.',
    'Please arrive early to avoid delays to your flight.',
  ])('does not flag a routine footer: %s', async (s) => {
    const flights = booking({ id: 'a', intro: `Your booking is confirmed.\n${s}` });
    expect(await run(flights)).toEqual(['SQ638 confirmed review=false']);
  });

  it.each([
    'Your flight SQ638 will no longer operate.',
    'Your flight SQ638 has been brought forward.',
    'We are cancelling your flight SQ638 – go to Manage Booking for options.',
    'Your flight is potentially delayed.',
    'Your flight SQ638 has been disrupted.',
  ])('flags without changing the status: %s', async (s) => {
    expect(await run([...outbound(), ...mail(s + REF)])).toEqual(['SQ638 confirmed review=true']);
  });
});
