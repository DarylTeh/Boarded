# Active plan

- Phase: 4 (ship)
- Milestone: 4
- Owner: orchestrator
- Files: per QA findings
- Dependencies: module fix branches merged into integration/travel-wrapped
- Acceptance: verify and e2e pass on the final tree; QA sign-off
- Tests: npm run verify, npm run test:e2e, npm run test:performance
- Blockers: none. QA signed off with warnings (docs/status-detection-defect.md lists them)
- Next action: create main from integration/travel-wrapped, push, verify remote SHA

## Checklist
- [x] Phase 1 and approval
- [x] Shared base, M1-M5, integration
- [x] First QA round fixed
- [x] Second QA round fixed (third round found new status blockers)
- [x] Status detection reworked: always flagged, hand-editable (two stops under the three-edit rule)
- [x] QA sign-off with warnings
- [ ] Main updated and pushed, remote SHA verified
