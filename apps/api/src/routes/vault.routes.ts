import type { FastifyInstance } from 'fastify';
import { ShareReportSchema } from '@vantage/shared';
import { store } from '../db/store.js';

export function registerVaultRoutes(app: FastifyInstance): void {
  app.get('/api/vault/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { reports: store.listReports(userId) };
  });

  app.get('/api/vault/report/:reportId', async (request, reply) => {
    const { reportId } = request.params as { reportId: string };
    const report = store.getReport(reportId);
    if (!report) {
      return reply.status(404).send({ error: 'Report not found' });
    }
    return { report };
  });

  app.post('/api/vault/report/:reportId/share', async (request, reply) => {
    const { reportId } = request.params as { reportId: string };
    const parsed = ShareReportSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const updated = store.updateReportSharing(reportId, parsed.data.isPublic);
    if (!updated) {
      return reply.status(404).send({ error: 'Report not found' });
    }
    return { report: updated };
  });

  app.get('/api/share/:shareToken', async (request, reply) => {
    const { shareToken } = request.params as { shareToken: string };
    const report = store.getReportByShareToken(shareToken);
    if (!report) {
      return reply.status(404).send({ error: 'Shared report not found or private' });
    }
    return { report };
  });
}
