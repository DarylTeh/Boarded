import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';
import type { AppError } from '../../shared/contracts';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: AppError,
  ) {
    super(body.message);
  }
}

export const fail = (status: number, code: AppError['code'], message: string) =>
  new HttpError(status, { code, message, retryable: status >= 500, module: 'app' });

export function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

export async function readBody<S extends z.ZodType>(
  req: IncomingMessage,
  schema: S,
): Promise<z.infer<S>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 8_000_000) throw fail(413, 'VALIDATION', 'Request is too large');
    chunks.push(chunk as Buffer);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw fail(400, 'VALIDATION', 'Body is not valid JSON');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw fail(400, 'VALIDATION', 'Request did not match the expected shape');
  return parsed.data as z.infer<S>;
}

export function openEventStream(res: ServerResponse): (value: unknown) => void {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-store',
    connection: 'keep-alive',
  });
  res.write(': ready\n\n');
  return (value) => res.write(`data: ${JSON.stringify(value)}\n\n`);
}

const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

/** Blocks DNS rebinding and cross-site requests against the local server. */
export function assertLocalRequest(req: IncomingMessage): void {
  const { host, origin } = req.headers;
  const originHost = origin ? origin.replace(/^https?:\/\//, '') : null;
  if (!host || !LOCAL_HOST.test(host) || (originHost !== null && !LOCAL_HOST.test(originHost)))
    throw fail(403, 'VALIDATION', 'Only local requests are allowed');
  const mutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE';
  if (mutating && !req.headers['content-type']?.startsWith('application/json'))
    throw fail(415, 'VALIDATION', 'Content-Type must be application/json');
}
