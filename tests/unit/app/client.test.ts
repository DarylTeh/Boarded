import { afterEach, describe, expect, it, vi } from 'vitest';
import { inboxClient } from '../../../src/app/client';

class FakeSource {
  static CLOSED = 2;
  static made: FakeSource[] = [];
  readyState = 0;
  onmessage: unknown = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor() {
    FakeSource.made.push(this);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('event stream', () => {
  it('reopens after the browser gives up, and stops once unsubscribed', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeSource);
    const stop = inboxClient.subscribe(() => undefined);
    const first = FakeSource.made[0];
    if (!first?.onerror) throw new Error('no error handler');
    first.readyState = FakeSource.CLOSED;
    first.onerror();
    vi.advanceTimersByTime(2000);
    expect(FakeSource.made).toHaveLength(2);
    stop();
    vi.advanceTimersByTime(10_000);
    expect(FakeSource.made).toHaveLength(2);
  });
});
