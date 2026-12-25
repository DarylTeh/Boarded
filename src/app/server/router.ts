import { createReadStream, existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import {
  AppErrorSchema,
  FlightLegSchema,
  RendererInputSchema,
  UserStatusSchema,
  type Airport,
  type FlightHistoryService,
  type InboxService,
} from '../../shared/contracts';
import { HttpError, fail, openEventStream, readBody, sendJson } from './http';
import type { GoogleClientStore } from './google-client';
import type { RenderJobs } from './render-jobs';

export interface ServerDeps {
  inbox: InboxService;
  history: FlightHistoryService;
  renders: RenderJobs;
  airports: Airport[];
  /** The app's registration with Google, needed before anyone can sign in. */
  google: GoogleClientStore;
}

const GoogleClientBody = z.strictObject({
  clientId: z
    .string()
    .max(200)
    .regex(/^[\w.-]+\.apps\.googleusercontent\.com$/),
  clientSecret: z
    .string()
    .min(8)
    .max(200)
    .regex(/^[\w-]+$/),
});

const StatusBody = z.strictObject({ status: UserStatusSchema.nullable() });

const ConnectSchema = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('gmail') }),
  z.strictObject({ provider: z.literal('mock') }),
  z.strictObject({
    provider: z.literal('imap'),
    host: z.string().min(1).max(253),
    port: z.number().int().min(1).max(65535),
    emailAddress: z.string().min(3).max(320),
    appPassword: z.string().min(1).max(200),
  }),
]);

const LegDraftSchema = z.strictObject(
  (({ flightNumber, departureAirport, departureTime, arrivalAirport, arrivalTime }) => ({
    flightNumber,
    departureAirport,
    departureTime,
    arrivalAirport,
    arrivalTime,
  }))(FlightLegSchema.shape),
);

type Handler = (req: IncomingMessage, res: ServerResponse, id: string) => Promise<void> | void;

export function createRouter(deps: ServerDeps) {
  const { inbox, history, renders, airports } = deps;
  const json =
    (work: (req: IncomingMessage, id: string) => Promise<unknown>): Handler =>
    async (req, res, id) =>
      sendJson(res, 200, (await work(req, id)) ?? null);

  const routes: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/airports$/, json(async () => airports)],
    [
      'GET',
      /^\/api\/config$/,
      json(async () => ({ googleSignIn: await deps.google.configured() })),
    ],
    [
      'POST',
      /^\/api\/google-client$/,
      json(async (r) => {
        const { clientId, clientSecret } = await readBody(r, GoogleClientBody);
        await deps.google.save(clientId, clientSecret);
        return { googleSignIn: true };
      }),
    ],
    ['GET', /^\/api\/accounts$/, json(() => inbox.listAccounts())],
    [
      'POST',
      /^\/api\/accounts$/,
      json(async (r) => inbox.connect(await readBody(r, ConnectSchema))),
    ],
    ['DELETE', /^\/api\/accounts\/([\w-]+)$/, json((_r, id) => inbox.disconnect(id))],
    ['POST', /^\/api\/accounts\/([\w-]+)\/sync$/, json((_r, id) => inbox.sync(id))],
    [
      'GET',
      /^\/api\/events$/,
      (req, res) => {
        const send = openEventStream(res);
        req.on('close', inbox.subscribe(send));
      },
    ],
    ['GET', /^\/api\/history$/, json(() => history.snapshot())],
    ['POST', /^\/api\/legs$/, json(async (r) => history.addLeg(await readBody(r, LegDraftSchema)))],
    [
      'PUT',
      /^\/api\/legs\/([\w-]+)$/,
      json(async (r, id) => history.updateLeg(id, await readBody(r, LegDraftSchema))),
    ],
    ['DELETE', /^\/api\/legs\/([\w-]+)$/, json((_r, id) => history.deleteLeg(id))],
    ['POST', /^\/api\/legs\/([\w-]+)\/restore$/, json((_r, id) => history.restoreLeg(id))],
    ['POST', /^\/api\/legs\/([\w-]+)\/reviewed$/, json((_r, id) => history.markReviewed(id))],
    [
      'POST',
      /^\/api\/legs\/([\w-]+)\/status$/,
      json(async (r, id) => history.setStatus(id, (await readBody(r, StatusBody)).status)),
    ],
    [
      'POST',
      /^\/api\/renders$/,
      json(async (r) => ({ renderId: renders.start(await readBody(r, RendererInputSchema)) })),
    ],
    [
      'GET',
      /^\/api\/renders\/([\w-]+)\/events$/,
      (req, res, id) => {
        const send = openEventStream(res);
        req.on('close', renders.subscribe(id, send));
      },
    ],
    [
      'GET',
      /^\/api\/renders\/([\w-]+)\/download$/,
      (_req, res, id) => {
        const path = renders.outputPath(id);
        if (!path || !existsSync(path)) throw fail(404, 'NOT_FOUND', 'Video is not ready');
        res.writeHead(200, {
          'content-type': 'video/mp4',
          'content-disposition': 'attachment; filename="boarded-travel-wrapped.mp4"',
        });
        createReadStream(path).pipe(res);
      },
    ],
  ];

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    for (const [method, pattern, handler] of routes) {
      const match = method === req.method ? pattern.exec(path) : null;
      if (!match) continue;
      try {
        await handler(req, res, match[1] ?? '');
      } catch (error) {
        // Unknown errors are reported generically so email content and secrets cannot leak.
        const known = error instanceof HttpError ? error : null;
        // Module errors that already match AppError carry a message written to be shown.
        const appError = AppErrorSchema.safeParse(error);
        sendJson(
          res,
          known?.status ?? (appError.success ? 400 : 500),
          known?.body ??
            appError.data ?? {
              code: 'UNKNOWN',
              message: 'The request failed',
              retryable: true,
              module: 'app',
            },
        );
      }
      return true;
    }
    return false;
  };
}
