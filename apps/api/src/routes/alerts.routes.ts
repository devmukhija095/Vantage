import type { FastifyInstance } from 'fastify';
import { store } from '../db/store.js';

export function registerAlertRoutes(app: FastifyInstance): void {
  app.get('/api/alerts/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { alerts: store.listStackAlerts(userId) };
  });

  app.post('/api/alerts/:userId/:alertId/ack', async (request, reply) => {
    const { userId, alertId } = request.params as { userId: string; alertId: string };
    const updated = store.acknowledgeAlert(userId, alertId);
    if (!updated) {
      return reply.status(404).send({ error: 'Alert not found' });
    }
    return { alert: updated };
  });
}
