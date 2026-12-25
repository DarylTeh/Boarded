import { toConnectorError } from './errors';

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Exponential backoff on retryable failures. Always throws a ConnectorError. */
export async function withRetry<T>(work: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 4, baseDelayMs = 500, sleep = wait } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      const failure = toConnectorError(error);
      if (!failure.retryable || attempt >= attempts) throw failure;
      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}
