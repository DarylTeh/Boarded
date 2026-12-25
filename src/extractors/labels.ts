export type Field = 'flight' | 'from' | 'to' | 'departure' | 'arrival' | 'date' | 'status';

export interface Label {
  field: Field;
  /** "new"/"revised" values replace what the segment already holds. */
  updated: boolean;
  /** "original"/"old" values are history and are never used as the flight's own. */
  stale: boolean;
}

const LABELS: Record<Field, RegExp> = {
  flight: /^flight( ?(number|num|no\.?|#))?$/,
  from: /^(from|origin|departing from|departure (airport|city)|depart(s)? from)$/,
  to: /^(to|destination|arriving (at|in)|arrival (airport|city)|arrive(s)? (at|in))$/,
  departure:
    /^((scheduled )?(departure|departs|depart|departing)( (date|time|date and time|date & time))?)$/,
  arrival:
    /^((scheduled )?(arrival|arrives|arrive|arriving)( (date|time|date and time|date & time))?)$/,
  date: /^((travel |flight )?date)$/,
  status: /^((flight )?status)$/,
};

/** Recognises a field label such as "Departure", "New departure time" or "Flight No.". */
export function labelOf(raw: string): Label | null {
  let text = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  const stale = /^(original|old|previous|former) /.test(text);
  const updated = /^(new|revised|updated|estimated) /.test(text);
  text = text.replace(/^(original|old|previous|former|new|revised|updated|estimated) /, '');
  for (const [field, pattern] of Object.entries(LABELS)) {
    if (pattern.test(text)) return { field: field as Field, updated, stale };
  }
  return null;
}
