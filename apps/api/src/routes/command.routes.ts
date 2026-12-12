import type { FastifyInstance } from 'fastify';
import { CommandRequestSchema } from '@vantage/shared';
import { crewOrchestrator, type EnqueueJobFn } from '../agents/crew.orchestrator.js';

export function registerCommandRoutes(app: FastifyInstance, enqueueJob: EnqueueJobFn): void {
  app.post('/api/commands', async (request, reply) => {
    const parsed = CommandRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const response = await crewOrchestrator.handleCommand(parsed.data, enqueueJob);
    return response;
  });
}
