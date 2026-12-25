# Architecture

## Runtime
Two processes on one machine. The browser (React) handles UI and preview. A local Node server
(src/app/server, bound to 127.0.0.1) handles mail, extraction, SQLite, credentials and MP4 rendering,
because IMAP, node:sqlite and Remotion's renderer cannot run in a browser.

## Dependency direction
    ui  connectors  extractors  etl  renderer  persistence  ->  shared
    app -> all modules (composition root)

## Data flow
    MailProvider.search -> MessageRef[]
    MessageContentSource.load(ref) -> MessageContent   (body loaded only here, never stored in events)
    FlightExtractor.extract -> ExtractedFlight[]        (persisted; the source of truth for re-runs)
    ETL: normalize -> dedupe -> status resolution -> group -> FlightLeg[], Trip[]
    UI selection -> RendererInput -> preview composition / RenderService -> MP4

## Contracts
src/shared/contracts: primitives, errors, inbox, flight, airport, video, events, ports. Zod schemas
are the source; types are inferred. Frozen by contracts.lock.

## Rules fixed by Phase 1
- Cancelled, superseded, deleted and unresolved-airport legs stay in history but are left out of the
  video and KM total; `excludedLegCount` counts the selected ones, not deleted legs.
- Displayed times are the source's local text. `utc` is derived and never displayed in its place.
- Distances are approximate great-circle (direct flight) distances, not flown distances.
- A user-edited leg is never overwritten by a later sync.
- Newer email wins on status; every change is appended to statusHistory.
- Only the explicit forms in extractors/status-forms.ts change a status. Other status wording only
  sets needsReview. "Mark reviewed" clears it until an unseen email joins the leg.

## Events
InboxService emits ScanProgressEvent; the server streams it (SSE); the UI subscribes and maps it to
ToastEvent on its Toast Bus. Events carry IDs and counts only.

## Persistence
node:sqlite behind PersistenceRepository, data in BOARDED_DATA_DIR. Deletes are soft (deletedAt) for
undo.

## Security boundaries
CredentialVault: AES-256-GCM with BOARDED_VAULT_KEY; secrets never reach the browser. Server accepts
only local origin, validates with Zod. HTML is parsed to text, never rendered or executed; no URL
from an email is fetched.

## Errors
Boundaries convert failures to AppError with a safe message and a retryable flag.

## Airport data
data/airports/airports.json from OurAirports (public domain), time zones from tz-lookup, city names
corrected in city-overrides.json. Regenerate with scripts/build-airports.mjs. Unknown codes stay
unresolved.

## Swapping a module
Implement the port (for example a new MailProvider or repository), pass its tests, change the wiring
in src/app. No other module changes.

## Debugging
.claude/.state/verify.log for check output; an ExtractedFlight's ruleId and originalValues explain
any extracted field; a FlightLeg's sourceMessageIds and statusHistory explain merges and status.

## Module entry points (wired by src/app)
    connectors/index.ts  createInboxService({ repository, vault, mockDirectory, env, openExternal,
                           onMessages(refs, contentSource): Promise<void> }): InboxService
    extractors/index.ts  createFlightExtractor(): FlightExtractor
    etl/index.ts         createFlightHistoryService({ repository, airports, now? }):
                           FlightHistoryService & { ingest(flights: ExtractedFlight[]): Promise<HistorySnapshot> }
    ui/index.ts          BoardedApp(props: { services: { inbox, history, render }, airports,
                           PreviewComponent: ComponentType<{ input: RendererInput }> }); imports ui/styles.css
    renderer/preview.ts  VideoPreview({ input: RendererInput })
    renderer/render.ts   renderVideo(input, outputPath,
                           onProgress({ stage, renderedFrames, totalFrames })): Promise<void>
    persistence/index.ts openDatabase, createSqliteRepository, loadVaultKey, createVault
Shared helpers: utils/geo (greatCircleKm), utils/ids (stableId), utils/airport-directory,
utils/renderer-input (buildRendererInput, isActiveLeg), events/emitter, constants/video.

## Video theme
Every colour in the video comes from `config.theme` (`VideoThemeSchema` in the video contract).
- Presets, transport modes and the list of pickers: `src/shared/constants/video-theme.ts`.
- Reading and changing a colour by path (`globe.ocean`, `routes.2`): `src/shared/utils/video-theme.ts`.
- Globe: the surface texture is a mask (red land, green coastlines); `shaders.ts` colours it from
  uniforms set in `GlobeScene.tsx`, so a colour change redraws nothing.
- Travelling icon: `src/renderer/vehicles.ts` holds one outline per mode; a leg's `mode` picks the
  outline and `theme.vehicles[mode]` its colour. Only `plane` is produced today.
- Text, badges and fades: `overlayColors` in `Overlay.tsx`.
To add a colour: add it to the schema, the presets and `themeGroups`. To add a way of travelling:
add it to `TransportModeSchema`, `TRANSPORT_MODES`, the presets and `OUTLINES`.
`tests/unit/renderer/theme.test.ts` fails if a colour is written into renderer code.
