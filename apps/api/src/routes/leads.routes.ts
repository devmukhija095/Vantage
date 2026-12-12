import type { FastifyInstance } from 'fastify';
import { JobLeadStatusSchema } from '@vantage/shared';
import { store } from '../db/store.js';

export function registerLeadRoutes(app: FastifyInstance): void {
  app.get('/api/leads/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { leads: store.listJobLeads(userId) };
  });

  app.patch('/api/leads/:userId/:leadId', async (request, reply) => {
    const { userId, leadId } = request.params as { userId: string; leadId: string };
    const parsed = JobLeadStatusSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const updated = store.updateJobLeadStatus(userId, leadId, parsed.data.status);
    if (!updated) {
      return reply.status(404).send({ error: 'Lead not found' });
    }
    return { lead: updated };
  });
}
