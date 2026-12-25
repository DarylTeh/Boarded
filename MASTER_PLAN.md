# Master plan

Status: Phase 1 complete, awaiting approval. No module code exists yet.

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

## Scripts added in Phase 2 (absent now rather than placeholders)
test:e2e, test:performance, render:preview, render:export.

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
| Hooks and agents unverified inside a live session | MEDIUM | Check they load at Phase 2 start |
| No CI; checks run only locally | LOW | Optional GitHub Actions later |
