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
