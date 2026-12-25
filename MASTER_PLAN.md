# Master plan

Status: modules built and integrated; QA signed off with warnings; releasing to main.

## Milestones
| # | Milestone | Depends on | Risk | Accepted when |
|---|---|---|---|---|
| 0 | Governance, contracts, fixtures, hooks | - | LOW | verify passes |
| 1 | Shared utils (great circle, event bus, IDs), persistence, app/server skeleton | 0 | MEDIUM | unit tests; committed before agents spawn |
| 2 | M1, M2/M3, M4, M5 in parallel | 1 | HIGH | module checklists below |
| 3 | Slices A-F integrated | 2 | HIGH | integration and e2e tests |
| 4 | Verification, performance, QA | 3 | MEDIUM | measured results, QA sign-off |
| 5 | Ship | 4 | MEDIUM | local main SHA equals remote |

## Vertical slices
A inbox->MessageRef->extraction; B extraction->FlightLeg->dedup; C FlightLeg->trip->history UI;
D selection->RendererInput->preview; E preview->MP4; F full mock-data workflow.

## Module acceptance
- M1: Gmail, IMAP, mock providers; multi-account; targeted search; progress; encrypted credentials; disconnect.
- M2: confirmation, delay, cancel, change, rebook rules; partial records; provenance.
- M3: normalization; airport lookup; dedup; stable IDs; grouping; sorting; time preservation; distance;
  every scenario in tests/fixtures/expected-outcomes.json.
- M4: four steps; virtualized editing; undo; Toast Bus; shortcuts; accessibility; responsive.
- M5: 1080x1920; 30/60 fps; 15/30/60 s; globe, arcs, plane, badges, KM pill, safe zones; MP4; determinism test.

## Not done
- Live Gmail and IMAP check with a real account.
- Incremental ETL: every edit still rebuilds the whole history.

## Risks
| Risk | Level | Mitigation |
|---|---|---|
| Gmail `gmail.readonly` is a restricted scope; public use needs Google verification | HIGH | Own OAuth client in testing mode; mock inbox for development |
| Live Gmail/IMAP cannot be tested without the user's account | HIGH | Fake-server tests; report live test as not run |
| Template extraction misses unknown airline layouts | HIGH | Generic fallback rules, needsReview, manual edit |
| Some providers (e.g. Outlook.com) need OAuth for IMAP | MEDIUM | Document as unsupported by app-password IMAP |
| Remotion needs a paid company licence above 3 people | MEDIUM | Owner confirms eligibility |
| Dedup merges two real flights | HIGH | Strict keys; ambiguous pairs flagged, not merged |
| Headless WebGL rendering differs by GPU | MEDIUM | angle locally; compare frames on one machine |
| Project hooks and custom agents did not load in the build session (started outside the repo) | MEDIUM | Checks run by hand; hooks tested by piping input; ownership checked from diffs |
| No CI; checks run only locally | LOW | Optional GitHub Actions later |
