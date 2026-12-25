import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConnectorError, toConnectorError } from '../errors';

export interface LoopbackOptions {
  openExternal: (url: string) => unknown;
  buildUrl: (params: { redirectUri: string; state: string; codeChallenge: string }) => string;
  timeoutMs?: number;
}

export interface LoopbackResult {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

const PATH = '/oauth2callback';

/**
 * Installed-app OAuth: a one-shot listener on 127.0.0.1 with a random state and a PKCE verifier.
 * Requests with the wrong path or state are rejected and do not end the wait.
 */
export async function authorizeViaLoopback(options: LoopbackOptions): Promise<LoopbackResult> {
  const state = randomBytes(32).toString('base64url');
  const codeVerifier = randomBytes(48).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const server = createServer();
  let timer: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${PATH}`;
    const code = new Promise<string>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new ConnectorError('AUTH_FAILED', 'Sign in timed out. Try again.', true)),
        options.timeoutMs ?? 300_000,
      );
      server.on('request', (request, response) => {
        const url = new URL(request.url ?? '/', redirectUri);
        const reply = (status: number, text: string) =>
          response
            .writeHead(status, { 'content-type': 'text/plain', connection: 'close' })
            .end(text);
        if (url.pathname !== PATH || url.searchParams.get('state') !== state)
          return void reply(400, 'Invalid request.');
        const value = url.searchParams.get('code');
        if (!value) {
          reply(200, 'Access was not granted. You can close this window.');
          return reject(new ConnectorError('AUTH_FAILED', 'Gmail access was not granted.'));
        }
        reply(200, 'Connected. You can close this window and return to BOARDED.');
        resolve(value);
      });
    });
    const url = options.buildUrl({ redirectUri, state, codeChallenge });
    const [value] = await Promise.all([code, options.openExternal(url)]);
    return { code: value, codeVerifier, redirectUri };
  } catch (error) {
    throw toConnectorError(error);
  } finally {
    clearTimeout(timer);
    server.close();
  }
}
