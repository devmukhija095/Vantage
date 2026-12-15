import {
  DeployWebhookSchema,
  EnvironmentSchema,
  GenerateReportSchema,
  TelemetryIngestSchema,
  TriggerRepoScanSchema,
  UpdateIncidentStatusSchema,
  UpdateProjectSchema,
} from '@vantage/shared';
import type { FastifyInstance } from 'fastify';
import { DEFAULT_PROJECT_KEY, pulseStore } from '../db/store.js';
import { requireCaller } from '../middleware/auth.js';
import { correlateCommitsToIncident } from '../services/git-correlator.service.js';
import { buildReleaseDigestReport } from '../services/pulse-digest.service.js';
import {
  buildProjectOverview,
  executeRepoScanNow,
  processTelemetryEvent,
  runLivePipelineSelfTest,
} from '../services/pulse-pipeline.service.js';
import { buildDeterministicRca } from '../services/rca.service.js';
import { checkRateLimit } from '../services/rate-limiter.js';
import { wsHub } from '../services/ws-hub.js';

export function registerPulseRoutes(app: FastifyInstance): void {
  app.post('/api/pulse/ingest', async (request, reply) => {
    const parsed = TelemetryIngestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid telemetry payload', issues: parsed.error.issues });
    }

    const rate = checkRateLimit(`ingest:${parsed.data.projectKey}`, 120);
    if (!rate.allowed) {
      return reply.status(429).send({ error: 'Telemetry rate limit reached', retryAfterSeconds: rate.retryAfterSeconds });
    }

    try {
      const result = await processTelemetryEvent(parsed.data);
      return result;
    } catch (err) {
      return reply.status(404).send({
        error: err instanceof Error ? err.message : 'Unable to ingest telemetry',
      });
    }
  });

  app.post('/api/pulse/webhooks/deploy', async (request, reply) => {
    const parsed = DeployWebhookSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid deploy payload', issues: parsed.error.issues });
    }

    const project = await pulseStore.getProjectByKey(
      parsed.data.projectKey || DEFAULT_PROJECT_KEY,
    );
    if (!project) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    const targetRepo = parsed.data.repoPath || project.repoPath;
    if (parsed.data.repoPath && parsed.data.repoPath !== project.repoPath) {
      await pulseStore.updateProject(project.id, { repoPath: parsed.data.repoPath });
    }

    const release = await pulseStore.recordReleaseEvent({
      projectId: project.id,
      environment: parsed.data.environment,
      version: parsed.data.version,
      commitHash: parsed.data.commitHash,
      kind: 'deploy',
    });

    const scan = parsed.data.runScan
      ? await executeRepoScanNow({
          projectId: project.id,
          userId: project.userId,
          repoPath: targetRepo,
        })
      : null;

    wsHub.emitToUser(project.userId, {
      type: 'release.deployed',
      projectId: project.id,
      summary: `Release ${release.version} deployed to ${release.environment}`,
      timestamp: new Date().toISOString(),
      payload: release,
    });

    return { release, scan };
  });

  app.get('/api/pulse/overview', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const query = request.query as { environment?: string };
    const parsedEnv = query.environment ? EnvironmentSchema.safeParse(query.environment) : null;
    const overview = await buildProjectOverview(
      caller.userId,
      parsedEnv?.success ? parsedEnv.data : undefined,
    );
    return overview;
  });

  app.patch('/api/pulse/project', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const parsed = UpdateProjectSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid project update', issues: parsed.error.issues });
    }

    const project = await pulseStore.getOrCreateProjectForUser(caller.userId);
    const updated = await pulseStore.updateProject(project.id, parsed.data);
    return { project: updated };
  });

  app.post('/api/pulse/scans', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const parsed = TriggerRepoScanSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid scan request', issues: parsed.error.issues });
    }

    const project = await pulseStore.getOrCreateProjectForUser(caller.userId);
    const targetPath = parsed.data.repoPath || project.repoPath;
    if (parsed.data.repoPath && parsed.data.repoPath !== project.repoPath) {
      await pulseStore.updateProject(project.id, {
        repoPath: parsed.data.repoPath,
        ...(parsed.data.branch ? { defaultBranch: parsed.data.branch } : {}),
      });
    }

    const scan = await executeRepoScanNow({
      projectId: project.id,
      userId: caller.userId,
      repoPath: targetPath,
    });

    return { scan };
  });

  app.post('/api/pulse/simulate', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const result = await runLivePipelineSelfTest(caller.userId);
    const overview = await buildProjectOverview(caller.userId);
    return { ...result, overview };
  });

  app.get('/api/pulse/incidents/:id', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const { id } = request.params as { id: string };
    const incident = await pulseStore.getIncidentById(id);
    if (!incident) {
      return reply.status(404).send({ error: 'Incident not found' });
    }
    return { incident };
  });

  app.patch('/api/pulse/incidents/:id/status', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const { id } = request.params as { id: string };
    const parsed = UpdateIncidentStatusSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid status', issues: parsed.error.issues });
    }

    const updated = await pulseStore.updateIncident(id, { status: parsed.data.status });
    if (!updated) {
      return reply.status(404).send({ error: 'Incident not found' });
    }
    return { incident: updated };
  });

  app.post('/api/pulse/incidents/:id/rca', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const { id } = request.params as { id: string };
    const incident = await pulseStore.getIncidentById(id);
    if (!incident) {
      return reply.status(404).send({ error: 'Incident not found' });
    }

    const project = await pulseStore.getOrCreateProjectForUser(caller.userId);
    const refreshedCommits = await correlateCommitsToIncident({
      repoPath: project.repoPath,
      route: incident.route,
      stack: incident.stack,
      message: `${incident.title} ${incident.message}`,
    });

    const rca = buildDeterministicRca({
      ...incident,
      matchedCommits: refreshedCommits.length > 0 ? refreshedCommits : incident.matchedCommits,
    });

    const updated = await pulseStore.updateIncident(id, {
      rcaSummary: rca.summary,
      fixHint: rca.fixHint,
    });
    return { incident: updated };
  });

  app.post('/api/pulse/contracts/:id/approve-baseline', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const { id } = request.params as { id: string };
    const updated = await pulseStore.approveContractBaseline(id);
    if (!updated) {
      return reply.status(404).send({ error: 'Contract endpoint not found' });
    }
    return { contract: updated };
  });

  app.post('/api/pulse/reports/generate', async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return;

    const parsed = GenerateReportSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid report request', issues: parsed.error.issues });
    }

    const project = await pulseStore.getOrCreateProjectForUser(caller.userId);
    const [incidents, contracts, latestScan] = await Promise.all([
      pulseStore.listIncidents(project.id, parsed.data.environment),
      pulseStore.listApiContracts(project.id, parsed.data.environment),
      pulseStore.getLatestRepoScan(project.id),
    ]);

    const report = buildReleaseDigestReport({ project, incidents, contracts, latestScan });
    await pulseStore.saveReport(report);

    wsHub.emitToUser(caller.userId, {
      type: 'digest.sent',
      projectId: project.id,
      summary: `Shareable release brief created (${report.shareToken})`,
      timestamp: new Date().toISOString(),
    });

    return { report };
  });

  app.get('/api/pulse/share/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const report = await pulseStore.getReportByShareToken(token);
    if (report) {
      return { kind: 'report' as const, report };
    }

    const incident = await pulseStore.getIncidentByShareToken(token);
    if (incident) {
      return { kind: 'incident' as const, incident };
    }

    return reply.status(404).send({ error: 'Shared link not found' });
  });
}
