import { describe, expect, it } from 'vitest';
import { ExtractedFlightSchema } from '../../../src/shared/contracts';
import { at, extractHtml, extractMock, extractText } from './helpers';

const core = (text: string, subject = 'Your itinerary') =>
  extractText(text, { subject }).map((f) => ({
    flight: f.flightNumber,
    from: f.departureAirport,
    to: f.arrivalAirport,
    date: f.departureTime?.localDate ?? null,
    time: f.departureTime?.localTime ?? null,
    status: f.status,
  }));

const sq = {
  flight: 'SQ638',
  from: 'SIN',
  to: 'NRT',
  date: '2026-03-14',
  time: '23:55',
  status: 'confirmed',
};

describe('confirmations', () => {
  it('reads a plain-text confirmation with its provenance', () => {
    const flight = at(extractMock('m01'));
    expect(ExtractedFlightSchema.parse(flight)).toMatchObject({
      flightNumber: 'SQ638',
      bookingReference: 'ZQX7LM',
      needsReview: false,
      ruleId: 'airline.sia.labelled',
      originalValues: { flight: 'SQ 638' },
    });
  });

  it('reads HTML tables without executing or keeping scripts', () => {
    for (const id of ['m02', 'm04']) {
      const flights = extractMock(id);
      expect(flights).toHaveLength(1);
      expect(at(flights, 0).missingFields).toEqual([]);
      expect(JSON.stringify(flights)).not.toContain('alert');
    }
  });

  it('reads a forward and marks it', () => {
    const flight = at(extractMock('m13'));
    expect(flight).toMatchObject({ flightNumber: 'SQ638', ruleId: 'airline.sia.labelled' });
    expect(flight.originalValues['forwarded']).toBe('true');
  });

  it('separates the legs of one itinerary', () => {
    expect(extractMock('m12').map((f) => f.flightNumber)).toEqual(['EK353', 'EK003']);
  });
});

describe('unseen layouts', () => {
  it('reads labels on their own lines, month-first dates and 12-hour times', () => {
    const text = `E-ticket
Flight number
SQ638
Departing from
SIN - Changi
Arriving at
NRT - Narita
Departure date: March 14, 2026
Departure time: 11:55 PM`;
    expect(core(text)).toEqual([sq]);
  });

  it('reads a route line', () => {
    const text = 'Your booking\nSQ 638 SIN -> NRT\nDeparture: Sat, 14 March 2026, 23:55';
    expect(core(text)).toEqual([sq]);
  });

  it('reads a date written under a route line', () => {
    const text = `Booking reference: ABC123
Outbound
SQ638 Singapore (SIN) - Tokyo Narita (NRT)
14 Mar 2026 23:55
Return
SQ637 Tokyo Narita (NRT) - Singapore (SIN)
Fri, 20 Mar 2026 11:10`;
    expect(core(text).map((f) => [f.flight, f.date, f.time])).toEqual([
      ['SQ638', '2026-03-14', '23:55'],
      ['SQ637', '2026-03-20', '11:10'],
    ]);
  });

  it('reads an unlabelled itinerary line', () => {
    expect(core('Your flight SQ638 SIN to NRT departs 14 Mar 2026 at 23:55.')).toEqual([sq]);
  });

  it('reads a table with a header row', () => {
    const html = `<table><tr><th>Flight</th><th>From</th><th>To</th><th>Departure</th></tr>
      <tr><td>SQ638</td><td>(SIN)</td><td>(NRT)</td><td>14 Mar 2026 23:55</td></tr>
      <tr><td>SQ637</td><td>(NRT)</td><td>(SIN)</td><td>20 Mar 2026 11:10</td></tr></table>`;
    expect(extractHtml(html).map((f) => f.flightNumber)).toEqual(['SQ638', 'SQ637']);
  });

  it('reads original and new flight sections', () => {
    const text = `Schedule change
Original flight
Flight: QF 405
From: (SYD)
To: (MEL)
Departure: 12 Jun 2026 07:00
New flight
Flight: QF 419
From: (SYD)
To: (MEL)
Departure: 12 Jun 2026 09:00`;
    const flights = extractText(text);
    expect(flights).toHaveLength(1);
    expect(flights[0]).toMatchObject({
      flightNumber: 'QF419',
      status: 'changed',
      replaces: { flightNumber: 'QF405', departureDate: '2026-06-12' },
    });
  });

  it('prefers a new departure time over the original', () => {
    const text = `Your flight is delayed.
Flight: SQ 638
From: (SIN)
To: (NRT)
Departure: 14 Mar 2026 20:00
New departure time: 23:55`;
    expect(core(text)).toEqual([{ ...sq, status: 'delayed' }]);
  });
});

describe('status wording', () => {
  const block = 'Flight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nDeparture: 14 Mar 2026 23:55';

  it('ignores policy boilerplate', () => {
    const text = `${block}\nFree cancellation within 24 hours.\nIf your flight is cancelled, call us.`;
    expect(core(text)).toEqual([sq]);
  });

  it.each([
    ['Your flight on 05 May 2026 has been cancelled.', 'cancelled'],
    ['Your flight has been cancelled.', 'cancelled'],
    ['Your flight is delayed.', 'delayed'],
    ['Your flight has been rescheduled.', 'changed'],
  ])('%s', (sentence, status) => {
    expect(core(`${sentence}\n${block}`)).toEqual([{ ...sq, status }]);
  });
});

describe('missing and uncertain values', () => {
  it('keeps a partial record and names what is missing', () => {
    expect(extractMock('m11')[0]).toMatchObject({
      flightNumber: null,
      needsReview: true,
      missingFields: ['flightNumber', 'departureTime', 'arrivalTime'],
    });
  });

  it('does not guess an airport from a city name', () => {
    const flight = at(extractText('Booking\nFlight: SQ 638\nFrom: Singapore\nTo: Tokyo (NRT)'));
    expect(flight).toMatchObject({ departureAirport: null, arrivalAirport: 'NRT' });
    expect(flight.missingFields).toContain('departureAirport');
  });

  it('does not guess an ambiguous numeric date', () => {
    const flight = at(
      extractText('Booking\nFlight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nDeparture: 03/04/2026 10:00'),
    );
    expect(flight.departureTime).toMatchObject({
      localDate: null,
      originalText: '03/04/2026 10:00',
    });
    expect(flight.needsReview).toBe(true);
  });

  it('keeps the written time zone text', () => {
    const flight = at(
      extractText(
        'Booking\nFlight: SQ 638\nFrom: (SIN)\nTo: (NRT)\nDeparture: 14 Mar 2026 23:55 SGT',
      ),
    );
    expect(flight.departureTime?.timeZoneText).toBe('SGT');
  });
});

describe('non-flight mail', () => {
  it('ignores a fare promotion', () => {
    expect(extractMock('m14')).toEqual([]);
    expect(core('Sale! Fares from $199: SIN to NRT, 14 Mar 2026. Book now')).toEqual([]);
  });

  it('ignores mail without flight details', () => {
    expect(core('Your hotel booking is confirmed.\nDate: 14 Mar 2026')).toEqual([]);
    expect(extractText('')).toEqual([]);
  });
});
