import { describe, expect, it, vi } from 'vitest';
import { createMessageHandler, type IngestingHistory } from '../../../src/app/pipeline';
import { createRenderJobs } from '../../../src/app/server/render-jobs';
import type { FlightExtractor, MessageRef, RendererProgress } from '../../../src/shared/contracts';

const ref = (messageId: string) => ({ messageId }) as MessageRef;
const content = { text: 'x', html: null };

function handler() {
  const seen: string[] = [];
  const extractor: FlightExtractor = { extract: (r) => (seen.push(r.messageId), []) };
  return { seen, run: createMessageHandler(extractor, {} as IngestingHistory) };
}

describe('sync pipeline', () => {
  it('skips an unreadable message and processes the rest', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { seen, run } = handler();
    await run([ref('big'), ref('ok')], {
      load: async (r) => {
        if (r.messageId === 'big') throw new Error('too large');
        return content;
      },
    });
    expect(seen).toEqual(['ok']);
    warn.mockRestore();
  });

  it('fails the scan on a retryable or auth error so nothing is lost', async () => {
    for (const failure of [
      { code: 'NETWORK', retryable: true },
      { code: 'AUTH_EXPIRED', retryable: false },
    ]) {
      const { run } = handler();
      await expect(run([ref('a')], { load: () => Promise.reject(failure) })).rejects.toBe(failure);
    }
  });
});

describe('render jobs', () => {
  it('reports an unknown job as failed instead of staying silent', () => {
    const events: RendererProgress[] = [];
    createRenderJobs(async () => undefined, 'unused').subscribe('gone', (p) => events.push(p));
    expect(events.map((e) => e.stage)).toEqual(['failed']);
  });
});
