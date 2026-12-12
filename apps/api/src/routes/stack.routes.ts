import type { FastifyInstance } from 'fastify';
import {
  StackSyncSchema,
  parsePackageJsonDependencies,
  type StackDependency,
} from '@vantage/shared';
import { store } from '../db/store.js';

export function registerStackRoutes(app: FastifyInstance): void {
  app.get('/api/stack/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    return { dependencies: store.getStackDependencies(userId) };
  });

  app.post('/api/stack/:userId/sync', async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const parsed = StackSyncSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    let deps: StackDependency[] = [];
    if (parsed.data.packageJsonRaw) {
      try {
        deps = parsePackageJsonDependencies(parsed.data.packageJsonRaw);
      } catch (err) {
        return reply
          .status(400)
          .send({ error: err instanceof Error ? err.message : 'Invalid package.json' });
      }
    } else if (parsed.data.dependencies) {
      deps = parsed.data.dependencies;
    }

    const saved = store.saveStackDependencies(userId, deps);

    // Sync top framework keywords back onto profile techStack for Scout & Mentor
    const existing = store.getOrCreateProfile(userId);
    const detectedTop = saved
      .slice(0, 6)
      .map((d) => d.packageName.replace(/^@/, '').split('/')[0] ?? d.packageName);
    const mergedStack = Array.from(new Set([...existing.techStack, ...detectedTop])).slice(0, 12);
    store.upsertProfile(userId, { techStack: mergedStack });

    return { dependencies: saved, techStack: mergedStack };
  });
}
