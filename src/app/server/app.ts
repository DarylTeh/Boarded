/** Composition root for the local server: wires M1, M2, M3, persistence and M5. */
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { z } from 'zod';
import { createInboxService } from '../../connectors';
import { createFlightHistoryService } from '../../etl';
import { createFlightExtractor } from '../../extractors';
import { createSqliteRepository, createVault, loadVaultKey, openDatabase } from '../../persistence';
import { AirportSchema } from '../../shared/contracts';
import { createAirportDirectory } from '../../shared/utils/airport-directory';
import { createMessageHandler, serializeHistory } from '../pipeline';
import { assertLocalRequest, HttpError, sendJson } from './http';
import { createRenderJobs, type RenderFunction } from './render-jobs';
import { createGoogleClientStore } from './google-client';
import { createRouter } from './router';

export interface AppOptions {
  dataDir: string;
  projectRoot: string;
  env: Readonly<Record<string, string | undefined>>;
  openExternal: (url: string) => unknown;
  renderVideo: RenderFunction;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

function staticFile(root: string, urlPath: string): string | null {
  const relative = normalize(urlPath === '/' ? 'index.html' : urlPath.slice(1));
  const file = resolve(root, relative);
  if (!file.startsWith(root + sep)) return null;
  try {
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

export function createApp(options: AppOptions): { server: Server; close: () => void } {
  const { dataDir, projectRoot, env } = options;
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(join(dataDir, 'boarded.db'));
  const repository = createSqliteRepository(db);
  const vault = createVault(db, loadVaultKey(env['BOARDED_VAULT_KEY'], join(dataDir, 'vault.key')));
  const airports = z
    .array(AirportSchema)
    .parse(JSON.parse(readFileSync(join(projectRoot, 'data/airports/airports.json'), 'utf8')));
  const history = serializeHistory(
    createFlightHistoryService({ repository, airports: createAirportDirectory(airports) }),
  );
  // The Google registration may arrive later, from the in-app setup, so settings can change.
  const settings: Record<string, string | undefined> = { ...env };
  const google = createGoogleClientStore(vault, settings);
  const inbox = createInboxService({
    repository,
    vault,
    env: settings,
    openExternal: options.openExternal,
    mockDirectory: join(projectRoot, 'data/mock-inbox'),
    onMessages: createMessageHandler(createFlightExtractor(), history),
  });
  const renders = createRenderJobs(options.renderVideo, join(dataDir, 'renders'));
  const route = createRouter({ inbox, history, renders, airports, google });
  const dist = join(projectRoot, 'dist');

  const server = createServer((req, res) => {
    void (async () => {
      try {
        assertLocalRequest(req);
        if (await route(req, res)) return;
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        const file = req.method === 'GET' ? staticFile(dist, path) : null;
        if (!file) return sendJson(res, 404, { message: 'Not found' });
        res.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        });
        createReadStream(file).pipe(res);
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 500;
        const body = error instanceof HttpError ? error.body : { message: 'The request failed' };
        sendJson(res, status, body);
      }
    })();
  });
  return {
    server,
    close: () => {
      server.closeAllConnections();
      server.close();
      db.close();
    },
  };
}
