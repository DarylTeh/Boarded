# Fixed defect: flight status is read wrongly from some email wording

Status: **fixed** with the approach below, approved on 2026-12-25 after stopping under the
three-edit rule. Regression tests: `tests/unit/etl/status-defects.test.ts`. Free-text reading is
still incomplete by nature; real airline emails have not been tested.

## Effect
- B1: policy footers can cancel a confirmed flight with no review flag. It then leaves the video and KM total.
- B2: a notice about one flight can cancel every flight in the booking, unflagged.
- B3: plain change or cancel wording can be ignored, leaving the flight confirmed and unflagged.

## Root cause
`src/extractors/status.ts` starts from "any sentence containing a status word may change a flight" and
subtracts exceptions (conditions, hedges, boilerplate). Free English has no finite list of exceptions.
Target selection has the same shape: any of "booking", "trip" or "itinerary" means every flight.

## Failed approaches
1. Original rules: keyword match with a boilerplate filter. Missed real cancellations.
2. First fix: conditions checked only before the match. Still missed common phrasings.
3. Second fix: three-way certain / uncertain / boilerplate verdict. Now both over-applies (B1, B2) and misses (B3).

## Proposed fix: invert the default
- Change a status automatically only for a short allowlist of explicit forms: a labelled
  `Status: Cancelled` line, or a subject or sentence whose grammatical subject is the named flight
  or the booking itself ("flight SQ638 has been cancelled", "your booking has been cancelled").
- The target must be explicit: a flight number, the booking as subject, or the only flight restated in the email.
- Every other mention of cancel, delay, change, move, reschedule, called off or not operating only
  sets `needsReview`. It never changes a status.
- Architectural effect: more flights are flagged, and users need to clear a flag. That needs a
  "reviewed" field in the shared contracts and a button in the UI (contract change, needs approval).
- Then test against real, redacted airline emails; invented phrases cannot show this is complete.

## Follow-up after the redesign
QA then found gaps in the first implementation, now fixed with tests in the same file:
- A statement applies only to the flight it is about; other flights in the sentence are flagged.
- A cancellation naming no flight is believed for a listed flight only if an earlier email already
  described that flight. Otherwise that flight and the rest of the booking are flagged.
- Sentences about the customer's own flight are never discarded as boilerplate.
- More delay wording raises a flag ("will now depart", "experiencing delays", "delaying").

- A cancellation of a named flight is never overwritten by rebooking or schedule-change wording
  that names no flight, and a second copy of an email proves nothing more than the first.
- A forwarded status that lost out to directly received mail flags the flight.

Fourth round (approved 2026-12-25, after a second stop under the three-edit rule). A bulleted
list of conditions ("You are entitled to a refund if: - your flight is cancelled") cancelled a
confirmed flight silently. The fix changes the failure mode instead of adding one more pattern:
- Never silent: every status other than confirmed is flagged until the user confirms it with
  "Mark reviewed". A newer email re-opens the flight only for doubts the user has not seen.
- Editable: the user can set confirmed, delayed, changed or cancelled by hand (`userStatus`,
  `setStatus`, contract change). It wins over the mail, survives re-syncs and can be cleared.
- Lists: after a line that opens a list of conditions, bulleted or lower-case items that name no
  flight are ignored and other lines only flag; a bulleted statement naming no flight only flags.
Follow-up from QA of that round: a reviewed or edited flight whose mail status later flips (an
older confirmation turns up and makes a doubted cancellation count) is flagged again; a wrapped
line ending in "if" or "when" opens a list only before a bullet; a hand-set status follows the
flight when its id changes, and the status menu can hand the status back to the mail.
Regression tests: `tests/unit/etl/status-review.test.ts`.

Still open, all minor: editing a flight settles its current flag without "Mark reviewed"; a
capitalised list item more than four lines after its introducer sets a flagged status; every
superseded flight needs a tick; a status change has no undo entry (pick the previous value).
Also from the last QA pass: two flights with hand-set statuses that later merge leave a visible
duplicate to delete; "Use the email's status" marks the flight reviewed when the mail already
agrees; a single bullet under an introducer without if/when ("Refunds may be requested for:")
sets a flagged status.

Known gaps (now always flagged, never silent): a cancellation naming no flight, in an email that
lists a different flight already known, cancels the listed one; "changed from SQ638 to SQ636"
marks both as changed; a whole-booking cancellation also reaches flights already flown; wording
no rule knows ("is now scheduled to depart at") is missed without a flag.

## Logs
All 9 cases below failed on commit 096a073's status code (`Tests 9 failed (9)`).

## Reproduction and regression test
Save as `tests/unit/etl/status-defects.test.ts` when fixing:

```ts
import { describe, expect, it } from 'vitest';
import { booking, extractText, service } from './helpers';

const REF = '\nBooking reference: ZQX7LM';
const mail = (text: string, subject = 'Your itinerary') =>
  extractText(text, { messageId: 'n', subject, receivedAt: '2026-02-01T00:00:00Z' });
const outbound = () => booking({ id: 'a' });
const back = () => booking({ id: 'b', flight: 'SQ 637', from: 'NRT', to: 'SIN', date: '20 Mar 2026' });
const run = async (flights: ReturnType<typeof booking>) =>
  (await service().ingest(flights)).legs.map((l) => `${l.flightNumber} ${l.status} review=${l.needsReview}`).sort();

describe('known status defects', () => {
  it.each([
    'Where a flight is cancelled, passengers are entitled to a refund.',
    'Once your booking is cancelled, it cannot be reinstated.',
    'Any flight that is cancelled will be refunded.',
  ])('B1 footer: %s', async (s) => {
    const flights = booking({ id: 'a', intro: `Your booking is confirmed.\n${s}` });
    expect(await run(flights)).toEqual(['SQ638 confirmed review=false']);
  });
  it.each([
    'A flight in your booking has been cancelled.',
    'Your flight on booking ZQX7LM has been cancelled.',
  ])('B2 one flight: %s', async (s) => {
    const result = await run([...outbound(), ...back(), ...mail(s + REF)]);
    expect(result.filter((r) => r.includes(' cancelled'))).toEqual([]);
  });
  it.each([
    "We've changed your flight SQ638.",
    "Your flight's been moved.",
    'There has been a change to your flight SQ638.',
    'We need to cancel your flight.',
  ])('B3 not ignored: %s', async (s) => {
    expect(await run([...outbound(), ...mail(s + REF)])).not.toEqual(['SQ638 confirmed review=false']);
  });
});
```
