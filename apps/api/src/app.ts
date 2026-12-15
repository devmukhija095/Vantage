import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { registerConfigRoutes } from './routes/config.routes.js';
import { registerHealthRoutes } from './routes/health.routes.js';
import { registerPulseRoutes } from './routes/pulse.routes.js';
import { registerWsRoutes } from './routes/ws.routes.js';

export interface BuildAppOptions {
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? true });

  const configuredOrigins = env.WEB_ORIGIN.split(',').map((s) => s.trim());
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || env.WEB_ORIGIN === '*' || configuredOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      if (
        env.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ) {
        cb(null, true);
        return;
      }
      cb(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
  });
  await app.register(websocket);

  registerHealthRoutes(app);
  registerConfigRoutes(app);
  registerPulseRoutes(app);
  registerWsRoutes(app);

  return app;
}
