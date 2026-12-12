import type { FastifyInstance } from 'fastify';
import { wsHub } from '../services/ws-hub.js';

export function registerWsRoutes(app: FastifyInstance): void {
  app.get('/ws/mission-control', { websocket: true }, (socket, request) => {
    const query = request.query as { userId?: string };
    const userId = query.userId || 'local-dev-user';
    wsHub.register(userId, socket);
    socket.send(
      JSON.stringify({
        type: 'agent_activity',
        agent: 'commander',
        message: 'Mission Control live link connected',
        timestamp: new Date().toISOString(),
      }),
    );
  });
}
