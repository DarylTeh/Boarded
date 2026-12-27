// Builds the renderer input for the synthetic mock inbox. Shared by the render scripts.
import { readFileSync, readdirSync } from 'node:fs';
import { createFlightHistoryService } from '../src/etl';
import { createFlightExtractor } from '../src/extractors';
import { createSqliteRepository, openDatabase } from '../src/persistence';
import { DEFAULT_VIDEO_CONFIG } from '../src/shared/constants/video';
import {
  VideoConfigSchema,
  type Airport,
  type MessageRef,
  type RendererInput,
} from '../src/shared/contracts';
import { createAirportDirectory } from '../src/shared/utils/airport-directory';
import { buildRendererInput } from '../src/shared/utils/renderer-input';

const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

export async function mockInput(seconds: number, fps: number): Promise<RendererInput> {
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
    durationSeconds: seconds,
    fps,
    selectedTripIds: trips.map((t) => t.id),
  });
  return buildRendererInput(legs, trips, airports, config);
}
