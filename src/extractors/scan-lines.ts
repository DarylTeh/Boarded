import { bareFlight, namedFlight } from './airlines';
import { findDates, findTimes, type DateContext } from './datetime';
import { airportCodesIn } from './places';
import { flightNumbersIn } from './values';

/** What one line of an email says about a flight, with everything misleading already left out. */
export interface LineFacts {
  flights: string[];
  airports: string[];
  times: string[];
  dates: { date: string; arrivalOnly: boolean }[];
  /** "+1", "next day": the arrival is the day after the departure. */
  nextDay: boolean;
  status: string | null;
  /** A section heading such as "Passengers" or "Payment details": the itinerary ends here. */
  heading: boolean;
  /** Booking details that sit above an itinerary, never inside one. */
  meta: boolean;
  /** "Previous | New" columns: of two values on a line, the second is the current one. */
  pairs: boolean;
  /** "New departure time: 23:55": this line's time replaces the one already read. */
  replaces: 'departure' | 'arrival' | null;
  /** A departure time given as what was planned; used when the flight has no other. */
  former: string | null;
  /** Under a heading such as "Previous flight": what the booking used to be. */
  superseded: boolean;
}

const CODESHARE = /code-?share|marketed as|also sold as|sold as/i;
/** Membership and postcode look-alikes: "EK 612 884 201", "UB7 0GB". */
const NOT_A_FLIGHT_LINE = /\b[A-Z]{1,2}\d{1,2}[A-Z]?\s\d[A-Z]{2}\b/;

const OLD_VALUE = /^(original|previous|old|former)\b/i;
const STOPOVER = /\b(connection|transit|layover|stop-?over)\b/i;
/** Dates and times on these lines are about the booking or an offer, not the flight. */
const NOT_THE_FLIGHT =
  /\bbook(ed|ing)? (on|date|by)\b|\bbooked\b|\bissue|\bpurchase|\bpayment\b|\bpaid\b|\bcharged\b|\bexpir|\bvalid\b|\bsale\b|\boffer|travel period|\bcheck(ed)?[- ]?in\b|\boriginally\b|\bpick-?up\b|\bdrop-?off\b|\bcheck-?out\b|\bnights?\b/i;
/** Clock times on these lines are not departures or arrivals. */
const OTHER_CLOCK =
  /\bduration\b|\bjourney\b|flight time|travel time|\bboarding\b|\bgate\b|bag ?drop|\bcloses?\b|\bopens?\b/i;
const ABOUT_TIMES = /\b(depart|arriv)/i;
/** A label alone on its line whose value, on the next line, is not the flight's. */
const LABEL_BEFORE_DATE =
  /(^|[/|·]\s*)(booked( on)?|booking date|date of (issue|booking|purchase)|issued( on)?|purchase date|payment date|statement date|payment due date)\s*:?$/i;
const LABEL_BEFORE_TIME = /^(boarding( time)?|gate closes|bag ?drop( closes| opens)?)\s*:?$/i;

const HEADING =
  /^(passengers?( and extras| list| details| information)?|passenger\(s\)|guest details|travell?er(\(s\)|s)?( details)?|payment( details| summary| information| receipt)?|price (summary|breakdown|& payment)|receipt details|ticket receipt|purchase summary|your purchase|what you can do next|your rights|before you (fly|go)|(hotel|car|rail|train) - .*)\s*:?$/i;
const META =
  /\b(booking|reservation|confirmation) (reference|ref|code|number|no)\b|\bticket (number|#)|\be-?ticket number|\bmembership\b|\bfrequent fl[iy]er\b|\bmanage booking\b|^dear\b|\bconfirmation #/i;
const PAIRS = /\b(previous|original|old)\b.{0,40}\b(new|revised|updated)\b/i;
const STATUS = /^(?:status\s*:?\s+)?(cancell?ed|delayed|rescheduled|confirmed)$/i;
/** A column header: "Scheduled   New estimated time". */
const PAIRS_HEADER = /^(scheduled|planned)\b.{0,20}\b(new|revised|updated|estimated)\b/i;
const OLD_SECTION =
  /^(your )?(previous|original|old|former|cancell?ed)\b.{0,12}\b(flights?|itinerary|schedule|booking|times?)\b.{0,24}$/i;
const NEW_SECTION =
  /^(your )?(new|revised|updated|current)\b.{0,12}\b(flights?|itinerary|schedule|booking|times?)\b.{0,24}$/i;
const UPDATE = /^(?:new|revised|updated|estimated)\s+(departure|arrival)\b/i;
/** "(previously 16:05)": what a value used to be is not the value. */
const SUPERSEDED = /\(?\b(?:previously|formerly|originally|was|instead of)\b[^)\n]*\)?/gi;
/** "Was scheduled to depart at 14:10": the only time a cancelled flight still has. */
const FORMER = /\b(?:was|originally) scheduled to depart\b/i;
const NEXT_DAY = /\+\s?1(?!\d)|next day|翌日/i;

/** "14NOV  1225  1350" and "DEP 2150": four digits are a time only in these two settings. */
const COMPACT_DATE = /(?<![A-Za-z0-9])\d{1,2} ?[A-Z]{3}(?![A-Za-z])/;
const ONLY_FOUR_DIGITS = /^([01]\d|2[0-3])([0-5]\d)$/;
const FOUR_DIGITS = /(?<![\d.:,/-])([01]\d|2[0-3])([0-5]\d)(?![\d.:,/])/g;
const KEYED_TIME = /\b(?:DEP|ARR|TIME)\.?\s*:?\s*([01]\d|2[0-3])([0-5]\d)(?!\d)/g;

function clockTimes(line: string, reference: string | null): string[] {
  const written = findTimes(line).map((found) => found.time);
  const keyed = [...line.matchAll(KEYED_TIME)].map((m) => `${m[1]}:${m[2]}`);
  if (written.length || keyed.length) return [...written, ...keyed];
  const alone = ONLY_FOUR_DIGITS.exec(line.trim());
  if (alone) return [`${alone[1]}:${alone[2]}`];
  const date = COMPACT_DATE.exec(line);
  if (!date) return [];
  const afterDate = line.slice(date.index + date[0].length);
  // "20 OCT 2026": the year of the date, not a time.
  const year = reference ? Number(reference.slice(0, 4)) : null;
  const isYear = (digits: string) =>
    year === null ? /^20/.test(digits) : Math.abs(Number(digits) - year) <= 1;
  return [...afterDate.matchAll(FOUR_DIGITS)]
    .filter((m) => !(isYear(m[0]) && /(?:^|[A-Z]{3})\s*$/.test(afterDate.slice(0, m.index))))
    .slice(0, 2)
    .map((m) => `${m[1]}:${m[2]}`);
}

const distinct = (values: string[]) => values.filter((v, i) => values.indexOf(v) === i);

function flightsOn(line: string, carrier: string | null): string[] {
  if (CODESHARE.test(line) || NOT_A_FLIGHT_LINE.test(line)) return [];
  const named = namedFlight(line) ?? bareFlight(line, carrier);
  return distinct([...flightNumbersIn(line), ...(named ? [named] : [])]);
}

/** Reads every line once. `carrier` is the sender's own airline code, when the sender is one. */
export function readLines(
  lines: string[],
  context: DateContext,
  carrier: string | null,
): LineFacts[] {
  let skipDates = false;
  let skipTimes = false;
  let pairs = false;
  let superseded = false;
  return lines.map((written) => {
    const line = written.replace(SUPERSEDED, ' ');
    const short = line.trim();
    pairs ||= PAIRS.test(line) || PAIRS_HEADER.test(short);
    if (OLD_SECTION.test(short) && !/^cancel/i.test(short)) superseded = true;
    else if (NEW_SECTION.test(short) || HEADING.test(short)) superseded = false;
    const old = OLD_VALUE.test(short);
    const notFlight = old || NOT_THE_FLIGHT.test(line) || skipDates;
    const noClock = notFlight || skipTimes || (OTHER_CLOCK.test(line) && !ABOUT_TIMES.test(line));
    skipDates = LABEL_BEFORE_DATE.test(short);
    skipTimes = skipDates || LABEL_BEFORE_TIME.test(short);
    const stopover = STOPOVER.test(line);
    const arrivalOnly = /\barriv/i.test(line) && !/\bdepart/i.test(line);
    let times = noClock || stopover ? [] : distinct(clockTimes(line, context.reference));
    let dates = notFlight ? [] : findDates(line, context).flatMap((d) => (d.date ? [d.date] : []));
    if (pairs) {
      // The first of two is the superseded value.
      if (times.length === 2) times = times.slice(1);
      if (dates.length === 2) dates = dates.slice(1);
    }
    return {
      flights: flightsOn(line, carrier),
      airports: stopover || old ? [] : airportCodesIn(line),
      times,
      dates: dates.map((date) => ({ date, arrivalOnly })),
      nextDay: NEXT_DAY.test(line),
      status: STATUS.exec(short)?.[1]?.toLowerCase() ?? null,
      heading: HEADING.test(short),
      meta: META.test(line),
      pairs,
      superseded,
      former: FORMER.test(written) ? (clockTimes(written, context.reference)[0] ?? null) : null,
      replaces:
        (UPDATE.exec(short)?.[1]?.toLowerCase() as 'departure' | 'arrival' | undefined) ?? null,
    };
  });
}
