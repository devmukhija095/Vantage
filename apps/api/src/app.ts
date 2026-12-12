import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { EnqueueJobFn } from './agents/crew.orchestrator.js';
import { env } from './config/env.js';
import { dispatchBackgroundJob } from './queue/boss.js';
import { registerAlertRoutes } from './routes/alerts.routes.js';
import { registerCommandRoutes } from './routes/command.routes.js';
import { registerEmailRoutes } from './routes/email.routes.js';
import { registerHealthRoutes } from './routes/health.routes.js';
import { registerJobRoutes } from './routes/jobs.routes.js';
import { registerLeadRoutes } from './routes/leads.routes.js';
import { registerProfileRoutes } from './routes/profile.routes.js';
import { registerStackRoutes } from './routes/stack.routes.js';
import { registerVaultRoutes } from './routes/vault.routes.js';
import { registerWsRoutes } from './routes/ws.routes.js';

export interface BuildAppOptions {
  enqueueJob?: EnqueueJobFn;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? true });
  const enqueueJob = options.enqueueJob ?? dispatchBackgroundJob;

  await app.register(cors, {
    origin: env.WEB_ORIGIN === '*' ? true : env.WEB_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  });
  await app.register(websocket);

  registerHealthRoutes(app);
  registerProfileRoutes(app);
  registerStackRoutes(app);
  registerCommandRoutes(app, enqueueJob);
  registerJobRoutes(app, enqueueJob);
  registerVaultRoutes(app);
  registerLeadRoutes(app);
  registerAlertRoutes(app);
  registerEmailRoutes(app);
  registerWsRoutes(app);

  return app;
}
