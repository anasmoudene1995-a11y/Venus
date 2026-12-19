import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { createAuthRouter } from './routes/authRoutes.js';
import { createPatientRouter } from './routes/patientRoutes.js';
import { createStaffRouter } from './routes/staffRoutes.js';
import { createWhatsAppRouter } from './routes/whatsappRoutes.js';
import type { ApiErrorResponse } from '../shared/types.js';
import { ApiError, sendInternalError } from './http.js';
import { VenusStore } from './store.js';
import { WhatsAppBridge } from './whatsappBridge.js';

export interface CreateAppOptions {
  dataDir: string;
  publicDir: string;
  assetsDir: string;
  promptPath?: string;
  enableWhatsAppBridge?: boolean;
}

function apiErrorMiddleware(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api')) {
    next(err);
    return;
  }
  const syntaxErr = err as { type?: string; status?: number };
  if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
    res.status(400).json({ error: 'Corps JSON invalide.' } satisfies ApiErrorResponse);
    return;
  }
  if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: err.publicMessage } satisfies ApiErrorResponse);
    return;
  }
  sendInternalError(res, err, 'api');
}

export function createApp(options: CreateAppOptions): { app: Express; store: VenusStore; whatsappBridge?: WhatsAppBridge } {
  const store = new VenusStore(options.dataDir, options.promptPath);
  const whatsappBridge = options.enableWhatsAppBridge ? new WhatsAppBridge(store, options.dataDir) : undefined;
  const app = express();

  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.use('/api/auth', createAuthRouter(store));
  app.use('/api', createPatientRouter(store, whatsappBridge));
  app.use('/api/whatsapp', createWhatsAppRouter(store, whatsappBridge));
  app.use('/api/staff', createStaffRouter(store));
  app.use(apiErrorMiddleware);

  app.use('/assets', express.static(options.assetsDir));
  app.use(express.static(options.publicDir));

  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.sendFile(path.join(options.publicDir, 'index.html'));
  });

  return { app, store, whatsappBridge };
}
