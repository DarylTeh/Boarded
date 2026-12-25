// Renders the synthetic mock history to out/. Usage: tsx scripts/render.ts <name> [seconds] [fps]
import { readFileSync, readdirSync } from 'node:fs';
import { createFlightHistoryService } from '../src/etl';
import { createFlightExtractor } from '../src/extractors';
import { createSqliteRepository, openDatabase } from '../src/persistence';
import { renderVideo } from '../src/renderer/render';
import { DEFAULT_VIDEO_CONFIG } from '../src/shared/constants/video';
import { VideoConfigSchema, type Airport, type MessageRef } from '../src/shared/contracts';
import { createAirportDirectory } from '../src/shared/utils/airport-directory';
import { buildRendererInput } from '../src/shared/utils/renderer-input';

const [name = 'preview', seconds = '15', fps = '30'] = process.argv.slice(2);
const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const airports = createAirportDirectory(json<Airport[]>('data/airports/airports.json'));
const extractor = createFlightExtractor();
const history = createFlightHistoryService({
  repository: createSqliteRepository(openDatabase(':memory:')),
  airports,
});

const flights = readdirSync('data/mock-inbox').flatMap((file) => {
  const { content, scenario, ...message } = json<
    Omit<MessageRef, 'providerReference' | 'contentReference' | 'searchMetadata'> & {
      scenario: string;
      content: { text: string | null; html: string | null };
    }
  >(`data/mock-inbox/${file}`);
  const ref: MessageRef = {
    ...message,
    providerReference: scenario,
    contentReference: file,
    searchMetadata: { matchedTerms: [], query: 'mock' },
  };
  return extractor.extract(ref, content);
});

const { legs, trips } = await history.ingest(flights);
const config = VideoConfigSchema.parse({
  ...DEFAULT_VIDEO_CONFIG,
  durationSeconds: Number(seconds),
  fps: Number(fps),
  selectedTripIds: trips.map((t) => t.id),
});
const input = buildRendererInput(legs, trips, airports, config);
const output = `out/${name}.mp4`;
const started = performance.now();
await renderVideo(input, output, () => undefined);
console.log(
  `${output}: ${input.legs.length} legs, ${seconds}s at ${fps}fps, rendered in ${((performance.now() - started) / 1000).toFixed(1)}s`,
);
