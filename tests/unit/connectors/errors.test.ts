import { describe, expect, it, vi } from 'vitest';
import { toConnectorError } from '../../../src/connectors/errors';
import { buildGmailQuery, imapCriteria, matchedTerms } from '../../../src/connectors/query';
import { withRetry } from '../../../src/connectors/retry';
import { AppErrorSchema } from '../../../src/shared/contracts';

describe('error normalization', () => {
  it.each([
    [{ response: { status: 429 } }, 'RATE_LIMITED', true],
    [{ status: 403, errors: [{ reason: 'userRateLimitExceeded' }] }, 'RATE_LIMITED', true],
    [{ status: 403 }, 'AUTH_FAILED', false],
    [{ code: 401 }, 'AUTH_EXPIRED', false],
    [{ response: { status: 400, data: { error: 'invalid_grant' } } }, 'AUTH_EXPIRED', false],
    [{ code: '503' }, 'PROVIDER', true],
    [{ code: 'ECONNRESET' }, 'NETWORK', true],
    [{ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, 'NETWORK', true],
    [{ code: 'TimeoutError', config: {} }, 'NETWORK', true],
    [new DOMException('timed out', 'TimeoutError'), 'NETWORK', true],
    [new DOMException('aborted', 'AbortError'), 'NETWORK', true],
    [{ name: 'GaxiosError', config: {} }, 'NETWORK', true],
    [{ code: 'ECONNRESET', config: {} }, 'NETWORK', true],
    [{ code: 'ENOTFOUND' }, 'NETWORK', true],
    [{ code: 'UND_ERR_SOCKET' }, 'NETWORK', true],
    [{ code: 'SomethingNew' }, 'NETWORK', true],
    [{ code: 'ERR_STREAM_PREMATURE_CLOSE', response: { status: 200 } }, 'NETWORK', true],
    [{ status: 408 }, 'NETWORK', true],
    [{ status: 400 }, 'PROVIDER', true],
    [{ status: 404 }, 'NOT_FOUND', false],
    [{ authenticationFailed: true }, 'AUTH_FAILED', false],
    [new Error('password=hunter2'), 'UNKNOWN', true],
  ])('maps %o to %s', (input, code, retryable) => {
    const error = toConnectorError(input);
    expect(AppErrorSchema.parse(error)).toEqual(error.toAppError());
    expect(error).toMatchObject({ code, retryable });
    expect(error.message).not.toContain('hunter2');
  });
});

describe('retry', () => {
  it('backs off exponentially on retryable failures', async () => {
    const sleep = vi.fn(async () => undefined);
    const work = vi
      .fn()
      .mockRejectedValueOnce({ code: 'ETIMEDOUT' })
      .mockRejectedValueOnce({ status: 500 })
      .mockResolvedValue('ok');
    await expect(withRetry(work, { sleep, baseDelayMs: 10 })).resolves.toBe('ok');
    expect(sleep.mock.calls).toEqual([[10], [20]]);
  });

  it('stops after the attempt limit and never retries auth failures', async () => {
    const sleep = async () => undefined;
    const flaky = vi.fn().mockRejectedValue({ status: 500 });
    await expect(withRetry(flaky, { sleep, attempts: 3 })).rejects.toMatchObject({
      code: 'PROVIDER',
    });
    expect(flaky).toHaveBeenCalledTimes(3);
    const denied = vi.fn().mockRejectedValue({ status: 401 });
    await expect(withRetry(denied, { sleep })).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    expect(denied).toHaveBeenCalledTimes(1);
  });
});

describe('targeted query', () => {
  it('never searches the whole mailbox', () => {
    const query = buildGmailQuery(1_700_000_000);
    expect(query).toContain('from:singaporeair.com');
    expect(query).toContain('"boarding pass"');
    expect(query).toContain('subject:rebooked');
    expect(query).toMatch(/^\(.+\) after:1700000000$/);
    expect(imapCriteria().every((c) => Object.keys(c).length === 1)).toBe(true);
    expect(matchedTerms('x@flyscoot.com', 'Your E-Ticket')).toEqual(['flyscoot.com', 'e-ticket']);
  });
});
