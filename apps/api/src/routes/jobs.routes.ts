import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { EnqueueJobFn } from '../agents/crew.orchestrator.js';
import { jobTracker } from '../queue/job-tracker.js';

export function registerJobRoutes(app: FastifyInstance, enqueueJob: EnqueueJobFn): void {
  app.get('/api/jobs/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { jobs: jobTracker.listForUser(userId) };
  });

  app.post('/api/jobs/:jobId/cancel', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const cancelled = jobTracker.cancel(jobId);
    if (!cancelled) {
      return reply.status(404).send({ error: 'Job not found' });
    }
    return { job: cancelled };
  });

  app.post('/api/jobs/:jobId/retry', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const existing = jobTracker.get(jobId);
    if (!existing) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    const retried = jobTracker.create({
      id: randomUUID(),
      userId: existing.userId,
      jobType: existing.jobType,
      query: existing.query,
    });
    await enqueueJob({
      jobId: retried.id,
      userId: retried.userId,
      jobType: retried.jobType,
      query: retried.query,
    });
    return { job: retried };
  });
}
