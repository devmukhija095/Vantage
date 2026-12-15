import type { FastifyInstance } from 'fastify';
import { toValidUserUuid } from '../middleware/auth.js';
import { wsHub } from '../services/ws-hub.js';

export function registerWsRoutes(app: FastifyInstance): void {
  app.get('/ws/pulse', { websocket: true }, (socket, request) => {
    const query = request.query as { userId?: string };
    const userId = toValidUserUuid(query.userId);
    wsHub.register(userId, socket);
    socket.send(
      JSON.stringify({
        type: 'scan.completed',
        projectId: 'system',
        summary: 'Graviton Pulse live telemetry connected',
        timestamp: new Date().toISOString(),
      }),
    );
  });
}
