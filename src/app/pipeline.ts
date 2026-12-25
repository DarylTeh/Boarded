/** Connects M1 to M2 and M3, and serializes history writes so syncs and edits cannot interleave. */
import type {
  ExtractedFlight,
  FlightExtractor,
  FlightHistoryService,
  HistorySnapshot,
  MessageContentSource,
  MessageRef,
} from '../shared/contracts';

export type IngestingHistory = FlightHistoryService & {
  ingest(flights: ExtractedFlight[]): Promise<HistorySnapshot>;
};

export function serializeHistory(inner: IngestingHistory): IngestingHistory {
  let tail: Promise<unknown> = Promise.resolve();
  const queued = <T>(work: () => Promise<T>): Promise<T> => {
    const next = tail.then(work, work);
    tail = next.catch(() => undefined);
    return next;
  };
  return {
    snapshot: () => queued(() => inner.snapshot()),
    addLeg: (d) => queued(() => inner.addLeg(d)),
    updateLeg: (id, d) => queued(() => inner.updateLeg(id, d)),
    deleteLeg: (id) => queued(() => inner.deleteLeg(id)),
    restoreLeg: (id) => queued(() => inner.restoreLeg(id)),
    ingest: (f) => queued(() => inner.ingest(f)),
  };
}

export function createMessageHandler(extractor: FlightExtractor, history: IngestingHistory) {
  return async (refs: MessageRef[], source: MessageContentSource): Promise<void> => {
    const flights: ExtractedFlight[] = [];
    for (const ref of refs) flights.push(...extractor.extract(ref, await source.load(ref)));
    if (flights.length) await history.ingest(flights);
  };
}
