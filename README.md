# BOARDED — Travel Wrapped

Turns flight emails into an editable travel history and a 9:16 globe video. Extraction, grouping and
animation are rule-based and deterministic: no AI models are involved at runtime.

## Requirements
- Node 24.24.0 (see `.nvmrc`)
- For `npm run verify`: `jq` and `gitleaks` on PATH
- For `npm run test:e2e`: `npx playwright install chromium`
- The first video export downloads Chrome Headless Shell (about 131 MB)

## Run
    npm ci
    npm start          # builds, then serves the app on http://127.0.0.1:8787
    npm run dev        # development: http://127.0.0.1:5173

Open the app and choose **Use demo inbox** (click twice for both synthetic accounts).

## Connect real email
Everything is done in the app; no settings file is needed.
- **Gmail:** press "Sign in with Google" and sign in in your browser. The first time, the owner of
  this copy registers it with Google (the app shows the four steps and takes the Client ID and
  secret, stored encrypted). After that everyone just signs in. Until Google has verified the
  registration, only the test users you add can sign in, they see an "unverified app" notice, and
  while the registration is in "Testing" they must sign in again every 7 days. `gmail.readonly` is
  a restricted scope, so public distribution needs Google's verification.
- **Yahoo, iCloud, others:** under "Connect another way", pick the service and enter your address
  and an app password; the app shows where to get one. Outlook and Hotmail do not allow this.
- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in `.env` still work and take precedence.

## Commands
    npm run verify            # all mandatory checks
    npm run test              # unit and integration tests
    npm run test:e2e          # browser flow including a real MP4 export
    npm run test:performance  # prints measured ETL timings
    npm run render:preview    # 15 s video of the demo data to out/
    npm run render:export     # 30 s video to out/

## Data and privacy
Data lives in `.boarded-data/` (SQLite). Credentials are encrypted with AES-256-GCM using
`BOARDED_VAULT_KEY`, or a key file generated beside the database. With the key file, anyone who can
read your files can decrypt them; set the variable to keep the key elsewhere.
Disconnecting deletes stored credentials but keeps imported flights and the values read from emails.
It does not revoke the grant at Google: do that in your Google account.

## Known limitations
- Cancellations, delays and changes apply only on explicit English wording, and reading wording
  can be wrong. Every status taken from an email is therefore flagged until you confirm it with
  the tick or correct it in the status menu; a status you set by hand wins over later mail.
  Unfamiliar wording can still be missed altogether: check statuses before exporting.
- Not tested against a live Gmail or IMAP account, or real airline emails.
- English-language, text and HTML emails only; no PDF or calendar attachments.
- IMAP searches the inbox folder only.
- **Windows, deep folders:** if export fails to launch the browser, the project path is too long.
  Move it somewhere shorter or set `BOARDED_BROWSER_EXECUTABLE` to the 8.3 short path.
- Video output can differ between machines (system fonts and GPU).
- Distances are approximate great-circle distances.

## Licences
Remotion requires a paid company licence for some organisations; check
https://remotion.dev/license before commercial use. Airport data: OurAirports (public domain). Globe
data sources: `public/globe/SOURCES.md`. All mock emails are synthetic.

See [ARCHITECTURE.md](ARCHITECTURE.md), [MASTER_PLAN.md](MASTER_PLAN.md), [CLAUDE.md](CLAUDE.md).
