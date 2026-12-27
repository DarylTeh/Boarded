import { namedFlight } from './airlines';
import { findDates, findTimes } from './datetime';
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
}

const CODESHARE = /code-?share|marketed as|also sold as|sold as/i;
/** Membership and postcode look-alikes: "EK 612 884 201", "UB7 0GB". */
const NOT_A_FLIGHT_LINE = /\b[A-Z]{1,2}\d{1,2}[A-Z]?\s\d[A-Z]{2}\b/;

const OLD_VALUE = /^(original|previous|old|former)\b/i;
const STOPOVER = /\b(connection|transit|layover|stop-?over)\b/i;
/** Dates and times on these lines are about the booking or an offer, not the flight. */
const NOT_THE_FLIGHT =
  /\bbook(ed|ing)? (on|date|by)\b|\bbooked\b|\bissue|\bpurchase|\bpayment\b|\bpaid\b|\bcharged\b|\bexpir|\bvalid\b|\bsale\b|\boffer|travel period|\bcheck(ed)?[- ]?in\b|\boriginally\b/i;
/** Clock times on these lines are not departures or arrivals. */
const OTHER_CLOCK =
  /\bduration\b|\bjourney\b|flight time|travel time|\bboarding\b|\bgate\b|bag ?drop|\bcloses?\b|\bopens?\b/i;
const ABOUT_TIMES = /\b(depart|arriv)/i;
/** A label alone on its line whose value, on the next line, is not the flight's. */
const LABEL_BEFORE_DATE =
  /^(booked on|booking date|date of (issue|booking|purchase)|issued( on)?|purchase date|payment date)\s*:?$/i;
const LABEL_BEFORE_TIME = /^(boarding( time)?|gate closes|bag ?drop( closes| opens)?)\s*:?$/i;

const HEADING =
  /^(passengers?( and extras| list| details| information)?|passenger\(s\)|guest details|travell?er(\(s\)|s)?( details)?|payment( details| summary| information| receipt)?|price (summary|breakdown|& payment)|receipt details|ticket receipt|purchase summary|your purchase|what you can do next|your rights|before you (fly|go))\s*:?$/i;
const META =
  /\b(booking|reservation|confirmation) (reference|ref|code|number|no)\b|\bticket (number|#)|\be-?ticket number|\bmembership\b|\bfrequent fl[iy]er\b|\bmanage booking\b|^dear\b|\bconfirmation #/i;
const PAIRS = /\b(previous|original|old)\b.{0,40}\b(new|revised|updated)\b/i;
const STATUS = /^(?:status\s*:\s*)?(cancell?ed|delayed|rescheduled|confirmed)$/i;
const UPDATE = /^(?:new|revised|updated|estimated)\s+(departure|arrival)\b/i;
/** "(previously 16:05)": what a value used to be is not the value. */
const SUPERSEDED = /\(?\b(?:previously|formerly|originally|was|instead of)\b[^)\n]*\)?/gi;
const NEXT_DAY = /\+\s?1(?!\d)|next day|翌日/i;

/** "14NOV  1225  1350" and "DEP 2150": four digits are a time only in these two settings. */
const COMPACT_DATE = /(?<![A-Za-z0-9])\d{1,2}[A-Z]{3}(?![A-Za-z])/;
const FOUR_DIGITS = /(?<![\d.:,/-])([01]\d|2[0-3])([0-5]\d)(?![\d.:,/])/g;
const KEYED_TIME = /\b(?:DEP|ARR)\.?\s*([01]\d|2[0-3])([0-5]\d)(?!\d)/g;

function clockTimes(line: string): string[] {
  const written = findTimes(line).map((found) => found.time);
  const keyed = [...line.matchAll(KEYED_TIME)].map((m) => `${m[1]}:${m[2]}`);
  if (written.length || keyed.length) return [...written, ...keyed];
  if (!COMPACT_DATE.test(line)) return [];
  const afterDate = line.slice((COMPACT_DATE.exec(line)?.index ?? 0) + 5);
  return [...afterDate.matchAll(FOUR_DIGITS)].slice(0, 2).map((m) => `${m[1]}:${m[2]}`);
}

const distinct = (values: string[]) => values.filter((v, i) => values.indexOf(v) === i);

function flightsOn(line: string): string[] {
  if (CODESHARE.test(line) || NOT_A_FLIGHT_LINE.test(line)) return [];
  const named = namedFlight(line);
  return distinct([...flightNumbersIn(line), ...(named ? [named] : [])]);
}

/** Reads every line once. `reference` is the local date the mail was received. */
export function readLines(lines: string[], reference: string | null): LineFacts[] {
  let skipDates = false;
  let skipTimes = false;
  let pairs = false;
  return lines.map((written) => {
    const line = written.replace(SUPERSEDED, ' ');
    const short = line.trim();
    pairs ||= PAIRS.test(line);
    const old = OLD_VALUE.test(short);
    const notFlight = old || NOT_THE_FLIGHT.test(line) || skipDates;
    const noClock = notFlight || skipTimes || (OTHER_CLOCK.test(line) && !ABOUT_TIMES.test(line));
    skipDates = LABEL_BEFORE_DATE.test(short);
    skipTimes = skipDates || LABEL_BEFORE_TIME.test(short);
    const stopover = STOPOVER.test(line);
    const arrivalOnly = /\barriv/i.test(line) && !/\bdepart/i.test(line);
    let times = noClock || stopover ? [] : distinct(clockTimes(line));
    let dates = notFlight
      ? []
      : findDates(line, reference).flatMap((d) => (d.date ? [d.date] : []));
    if (pairs) {
      // The first of two is the superseded value.
      if (times.length === 2) times = times.slice(1);
      if (dates.length === 2) dates = dates.slice(1);
    }
    return {
      flights: flightsOn(line),
      airports: stopover || old ? [] : airportCodesIn(line),
      times,
      dates: dates.map((date) => ({ date, arrivalOnly })),
      nextDay: NEXT_DAY.test(line),
      status: STATUS.exec(short)?.[1]?.toLowerCase() ?? null,
      heading: HEADING.test(short),
      meta: META.test(line),
      pairs,
      replaces:
        (UPDATE.exec(short)?.[1]?.toLowerCase() as 'departure' | 'arrival' | undefined) ?? null,
    };
  });
}
