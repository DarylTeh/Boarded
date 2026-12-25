import {
  FlightNumberSchema,
  IataSchema,
  LocalDateSchema,
  type AirportDirectory,
  type FlightLeg,
  type FlightTime,
  type LegDraft,
} from '../../shared/contracts';

export interface LegForm {
  flightNumber: string;
  from: string;
  to: string;
  depDate: string;
  depTime: string;
  arrDate: string;
  arrTime: string;
}
export type FormErrors = Partial<Record<keyof LegForm, string>>;

export const EMPTY_FORM: LegForm = {
  flightNumber: '',
  from: '',
  to: '',
  depDate: '',
  depTime: '',
  arrDate: '',
  arrTime: '',
};

export const formFromLeg = (leg: FlightLeg): LegForm => ({
  flightNumber: leg.flightNumber ?? '',
  from: leg.departureAirport ?? '',
  to: leg.arrivalAirport ?? '',
  depDate: leg.departureTime?.localDate ?? '',
  depTime: leg.departureTime?.localTime ?? '',
  arrDate: leg.arrivalTime?.localDate ?? '',
  arrTime: leg.arrivalTime?.localTime ?? '',
});

/** Accepts 24-hour "14:35" or "2:35 pm"; returns HH:mm, or null when unreadable. */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2}):([0-5]\d)\s*([ap]m)?$/i.exec(text.trim());
  if (!match) return null;
  const [, h = '', minute = '', half] = match;
  let hour = Number(h);
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
  }
  return hour > 23 ? null : `${String(hour).padStart(2, '0')}:${minute}`;
}

/**
 * Builds a draft from typed text. Unchanged times keep the source FlightTime; changed ones keep the
 * typed text and leave utc for the history service to derive. Blank fields stay null.
 */
export function draftFromForm(
  form: LegForm,
  airports: AirportDirectory,
  original: FlightLeg | null,
): { draft: LegDraft; errors: FormErrors } {
  const errors: FormErrors = {};
  const before = original ? formFromLeg(original) : EMPTY_FORM;

  const flightText = form.flightNumber.replace(/[\s-]/g, '').toUpperCase();
  if (flightText && !FlightNumberSchema.safeParse(flightText).success)
    errors.flightNumber = 'Use an airline code and number, such as SQ123.';

  const code = (key: 'from' | 'to') => {
    const value = form[key].trim().toUpperCase();
    if (value && !IataSchema.safeParse(value).success)
      errors[key] = 'Use a 3-letter airport code, such as SIN.';
    return value || null;
  };
  const from = code('from');
  const to = code('to');

  const time = (side: 'dep' | 'arr', airport: string | null): FlightTime | null => {
    const dateKey = `${side}Date` as const;
    const timeKey = `${side}Time` as const;
    const date = form[dateKey].trim();
    const clock = form[timeKey].trim();
    const source = side === 'dep' ? original?.departureTime : original?.arrivalTime;
    const sourceAirport = side === 'dep' ? original?.departureAirport : original?.arrivalAirport;
    const zone = airport ? (airports.find(airport)?.timeZone ?? null) : null;
    if (date === before[dateKey] && clock === before[timeKey]) {
      if (!source || airport === sourceAirport) return source ?? null;
      return { ...source, timeZone: zone, utc: null };
    }
    if (date && !LocalDateSchema.safeParse(date).success)
      errors[dateKey] = 'Use a real date as YYYY-MM-DD.';
    const localTime = clock ? parseTime(clock) : null;
    if (clock && !localTime) errors[timeKey] = 'Use a time such as 14:35.';
    if (!date && !clock) return null;
    return {
      originalText: `${date} ${clock}`.trim().slice(0, 120),
      localDate: date || null,
      localTime,
      timeZoneText: null,
      timeZone: zone,
      utc: null,
      confidence: 'high',
    };
  };

  const draft: LegDraft = {
    flightNumber: flightText || null,
    departureAirport: from,
    departureTime: time('dep', from),
    arrivalAirport: to,
    arrivalTime: time('arr', to),
  };
  return { draft, errors };
}
