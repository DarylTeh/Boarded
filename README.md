# BOARDED — Travel Wrapped

Turns flight emails into an editable travel history and a 9:16 globe video, using deterministic rules.

**Status: Phase 1 only.** Contracts, fixtures and governance exist. The application is not built yet.

## Setup
Requires Node 24.24.0 and, for `npm run verify`, jq and gitleaks on PATH.

    npm ci
    npm run verify
    npm run dev

See [ARCHITECTURE.md](ARCHITECTURE.md), [MASTER_PLAN.md](MASTER_PLAN.md), [CLAUDE.md](CLAUDE.md).

Airport data: OurAirports (public domain). All mock emails are synthetic.
