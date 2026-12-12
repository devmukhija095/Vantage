import type { FastifyInstance } from 'fastify';
import { OnboardingSchema } from '@vantage/shared';
import { store } from '../db/store.js';

export function registerProfileRoutes(app: FastifyInstance): void {
  app.get('/api/profile/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { profile: store.getOrCreateProfile(userId) };
  });

  app.post('/api/profile/:userId/onboarding', async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const parsed = OnboardingSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const profile = store.upsertProfile(userId, {
      ...parsed.data,
      onboardingCompleted: true,
    });
    return { profile };
  });
}
