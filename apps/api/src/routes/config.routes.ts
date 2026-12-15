import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';

export function registerConfigRoutes(app: FastifyInstance): void {
  app.get('/api/config/public', async () => {
    const authEnabled = Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);

    return {
      productName: 'Graviton Pulse',
      supabaseUrl: authEnabled ? env.SUPABASE_URL : '',
      supabaseAnonKey: authEnabled ? env.SUPABASE_ANON_KEY : '',
      authEnabled,
      googleOAuthEnabled: authEnabled,
    };
  });
}
