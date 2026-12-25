import { describe, expect, it } from 'vitest';
import { FlightTimeSchema } from '../../../src/shared/contracts';
import { draftFromForm, formFromLeg, parseTime } from '../../../src/ui/review/draft';
import { airports, leg, time } from './fakes';

describe('draft building', () => {
  it('parses 12 and 24 hour times and rejects the rest', () => {
    expect(['00:05', '9:30', '12:00 am', '12:00 PM', '11:59pm'].map(parseTime)).toEqual([
      '00:05',
      '09:30',
      '00:00',
      '12:00',
      '23:59',
    ]);
    expect(['24:00', '13:00 pm', '9.30', 'noon'].map(parseTime)).toEqual([null, null, null, null]);
  });

  it('keeps partial source times that have no parsed date', () => {
    const vague = { ...time('2026-01-01'), originalText: 'early May', localDate: null };
    const original = leg('a', { departureTime: { ...vague, localTime: null } });
    const { draft } = draftFromForm(formFromLeg(original), airports, original);
    expect(draft.departureTime?.originalText).toBe('early May');
  });

  it('moves the time zone with the airport and drops stale utc', () => {
    const original = leg('a', {
      departureTime: { ...time('2026-03-10'), utc: '2026-03-10T01:00:00Z' },
    });
    const form = { ...formFromLeg(original), from: 'LHR' };
    const { draft } = draftFromForm(form, airports, original);
    expect(draft.departureTime).toMatchObject({ timeZone: 'Zone/London', utc: null });
    expect(FlightTimeSchema.safeParse(draft.departureTime).success).toBe(true);
  });
});
