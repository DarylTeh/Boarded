/** Connects M1 to M2 and M3, and serializes history writes so syncs and edits cannot interleave. */
import { z } from 'zod';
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
    markReviewed: (id) => queued(() => inner.markReviewed(id)),
    setStatus: (id, status) => queued(() => inner.setStatus(id, status)),
    ingest: (f) => queued(() => inner.ingest(f)),
  };
}

/** Auth, network and rate-limit failures will affect every message, so the scan must retry. */
function blocksScan(error: unknown): boolean {
  const known = z.object({ code: z.string(), retryable: z.boolean() }).safeParse(error);
  return known.success && (known.data.retryable || known.data.code.startsWith('AUTH_'));
}

export function createMessageHandler(extractor: FlightExtractor, history: IngestingHistory) {
  return async (refs: MessageRef[], source: MessageContentSource): Promise<void> => {
    const flights: ExtractedFlight[] = [];
    for (const ref of refs) {
      try {
        flights.push(...extractor.extract(ref, await source.load(ref)));
      } catch (error) {
        if (blocksScan(error)) throw error;
        // One unreadable message must not stop every later sync. Only its id is logged.
        console.warn(`skipped unreadable message ${ref.messageId}`);
      }
    }
    if (flights.length) await history.ingest(flights);
  };
}
