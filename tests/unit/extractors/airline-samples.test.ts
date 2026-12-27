import { describe, expect, it } from 'vitest';
import { bareFlight, carrierOfSender, namedFlight } from '../../../src/extractors/airlines';
import { findDate, findDates, findTimes, slashOrder } from '../../../src/extractors/datetime';
import { airportCodesIn, airportNamed } from '../../../src/extractors/places';
import {
  flightNumbersIn,
  parseBookingReference,
  parseFlightNumber,
} from '../../../src/extractors/values';
import { checkSample, loadSamples } from './samples';

/**
 * Synthetic emails laid out the way airlines and travel agents write them. They were written
 * without sight of the extractor, then used to build the block reader, so they guard against
 * regressions; they are not a measure of how unseen layouts fare.
 */
describe('airline-style emails', () => {
  const samples = loadSamples();

  it('has the whole sample set', () => {
    expect(samples.length).toBeGreaterThanOrEqual(34);
  });

  it.each(samples.map((sample) => [sample.id, sample] as const))('reads %s', (_, sample) => {
    expect(checkSample(sample).problems).toEqual([]);
  });
});

/**
 * A second set, written blind and first scored before any tuning (12 of 30 exact). The general
 * causes were then fixed; the differences that remain are listed here so they stay visible.
 */
describe('held-out airline-style emails', () => {
  const KNOWN: Record<string, string> = {
    // A post-flight survey names a flight the traveller did take; the row is kept, not dropped.
    'h23-finnair-survey-noise': 'extra AY132',
    // One booking reference is kept per email; each airline's own reference is not.
    'h25-traveloka-two-airlines': 'bookingReference',
    'h27-cwt-corporate-itinerary': 'bookingReference',
  };
  const samples = loadSamples('data/airline-holdout');

  it('has the whole held-out set', () => {
    expect(samples.length).toBe(30);
  });

  it.each(samples.map((sample) => [sample.id, sample] as const))('reads %s', (id, sample) => {
    const { problems } = checkSample(sample);
    const known = KNOWN[id];
    if (!known) expect(problems).toEqual([]);
    else expect(problems.filter((problem) => !problem.includes(known))).toEqual([]);
  });
});

/**
 * A third set, also written blind, scored after the fixes above and before any of its own: 13 of
 * 20 exact, which is the fairest measure so far of a layout never seen. Its causes were then fixed.
 */
describe('fresh airline-style emails', () => {
  const samples = loadSamples('data/airline-fresh');

  it('has the whole fresh set', () => {
    expect(samples.length).toBe(20);
  });

  it.each(samples.map((sample) => [sample.id, sample] as const))('reads %s', (_, sample) => {
    expect(checkSample(sample).problems).toEqual([]);
  });
});

describe('look-alikes that are not flights or times', () => {
  it.each([
    'Flight time 3H35M',
    'GRAB* SINGAPORE SG 18.60',
    'INVOICE NO. SG-26-0928-55180',
    'FAIRPRICE SINGAPORE SG 18 Feb',
  ])('finds no flight number in %s', (line) => {
    expect(flightNumbersIn(line)).toEqual([]);
  });

  it('reads the code in "(SIN/Changi)"', () => {
    expect(airportCodesIn('Singapore (SIN/Changi) Terminal 3')).toEqual(['SIN']);
  });

  it('settles day or month first from another date in the mail', () => {
    expect(slashOrder('Booked 28/01/2026, flying 05/03/2026')).toBe('dmy');
    expect(slashOrder('Booked 01/28/2026')).toBe('mdy');
    expect(slashOrder('Flying 05/03/2026')).toBeNull();
    expect(findDate('05/03/2026', { reference: null, slash: 'dmy' })?.date).toBe('2026-03-05');
    expect(findDate('05/03/2026', { reference: null, slash: 'mdy' })?.date).toBe('2026-05-03');
  });

  it('completes a bare flight number only for an airline writing about itself', () => {
    expect(bareFlight('Flight 423', carrierOfSender('JetBlue <mail@email.jetblue.com>'))).toBe(
      'B6423',
    );
    expect(bareFlight('Flight 423', carrierOfSender('deals@example.com'))).toBeNull();
    expect(namedFlight('IndiGo 6E-2112 | Airbus A321')).toBeNull();
  });
});

describe('dates as airlines write them', () => {
  const received = '2026-03-01';
  it.each([
    ['Sat 18 Apr 26', '2026-04-18'],
    ['07MAR26', '2026-03-07'],
    ['15.08.2026', '2026-08-15'],
    ['2026/08/01(Sat)', '2026-08-01'],
    ['2026年9月5日(土)', '2026-09-05'],
    ['Kamis, 03 Des 2026', '2026-12-03'],
    ['Tue, Oct 06, 2026', '2026-10-06'],
    ['Friday 03 July 2026', '2026-07-03'],
    ['SUN, 21JUN DEPART', '2026-06-21'],
    ['Departure · Mon, May 11', '2026-05-11'],
    ['14 Mar (Sat)', '2026-03-14'],
    // Before the mail was sent, so it belongs to the following year.
    ['12 Jan', '2027-01-12'],
  ])('reads %s', (text, date) => {
    expect(findDate(text, received)?.date).toBe(date);
  });

  it('leaves a date without a year unread when the mail date is unknown', () => {
    expect(findDate('14 Mar (Sat)')).toBeNull();
  });

  it('does not take a clock time or a weight for a year', () => {
    expect(findDate('14 Mar 23:45', received)?.date).toBe('2026-03-14');
    expect(findDates('14NOV  1225  1350  YLOWSG  14NOV  14NOV  30K', '2026-10-02')).toEqual([
      expect.objectContaining({ date: '2026-11-14' }),
      expect.objectContaining({ date: '2026-11-14' }),
      expect.objectContaining({ date: '2026-11-14' }),
    ]);
  });

  it('still refuses a slash date that could be read two ways', () => {
    expect(findDate('03/04/2026', received)?.date).toBeNull();
  });

  it('reads every time on a line', () => {
    expect(findTimes('8:00am - 11:19am (6h 19m)').map((t) => t.time)).toEqual(['08:00', '11:19']);
    expect(findTimes('2025hr / 8:25pm').map((t) => t.time)).toEqual(['20:25', '20:25']);
  });
});

describe('airports, flight numbers and references', () => {
  it('reads codes only where they are airports', () => {
    expect(airportCodesIn('Singapore (SIN) to London (LHR)')).toEqual(['SIN', 'LHR']);
    expect(airportCodesIn('SIN 23:45')).toEqual(['SIN']);
    expect(airportCodesIn('05SEP(SAT)   JL036')).toEqual([]);
    expect(airportCodesIn('SGD 1,180.00')).toEqual([]);
    expect(airportCodesIn('THE END')).toEqual([]);
  });

  it('names an airport only when one candidate is left', () => {
    expect(airportNamed('Heathrow (London)')).toBe('LHR');
    expect(airportNamed('Singapore (Changi) (Singapore)')).toBe('SIN');
    expect(airportNamed('SEOUL-INCHEON')).toBe('ICN');
    expect(airportNamed('London')).toBeNull();
    expect(airportNamed('Economy Saver (S)')).toBeNull();
  });

  it('drops padding zeros and ignores aircraft and membership numbers', () => {
    expect(parseFlightNumber('BA0012')).toBe('BA12');
    expect(parseFlightNumber('SQ 006')).toBe('SQ6');
    expect(flightNumbersIn('Airbus A380-800 · Blue EK 612 884 201 · UB7 0GB')).toEqual([]);
    expect(flightNumbersIn('Flight 1 of 1 UA2: Class: United Economy (K)')).toEqual(['UA2']);
  });

  it('prefers the airline reference over an agent order number', () => {
    const text =
      'Booking No.\n1658800412345\nBooked on\nFeb 4, 2026\nAirline Booking Reference: V8KJ3S';
    expect(parseBookingReference(text)).toBe('V8KJ3S');
    expect(parseBookingReference('Booking Status\nConfirmed')).toBeNull();
    expect(parseBookingReference('Confirmation\nAmerican Airlines: RTPVXH')).toBe('RTPVXH');
  });
});
