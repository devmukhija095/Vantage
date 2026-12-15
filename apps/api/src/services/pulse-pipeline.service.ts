import { createHash } from 'node:crypto';
import type {
  ApiContractRecord,
  EnvironmentName,
  IncidentOwner,
  IncidentSeverity,
  PulseIncident,
  PulseOverviewResponse,
  RepoScanSnapshot,
  TelemetryIngestPayload,
} from '@vantage/shared';
import { DEFAULT_PROJECT_KEY, pulseStore } from '../db/store.js';
import { runReadOnlyRepoScan } from './ast-scanner.service.js';
import { correlateCommitsToIncident } from './git-correlator.service.js';
import { buildDeterministicRca } from './rca.service.js';
import { hasBreakingSchemaDrift } from './schema-drift.service.js';
import { wsHub } from './ws-hub.js';

export type EnqueueScanFn = (payload: {
  projectId: string;
  userId: string;
  repoPath: string;
}) => Promise<void>;

export interface IngestResult {
  accepted: boolean;
  incident?: PulseIncident;
  contract?: ApiContractRecord;
}

export async function processTelemetryEvent(
  payload: TelemetryIngestPayload,
): Promise<IngestResult> {
  const project = await pulseStore.getProjectByKey(payload.projectKey);
  if (!project) {
    throw new Error('Unknown projectKey');
  }

  await pulseStore.recordScreenPerf({
    projectId: project.id,
    route: payload.route,
    inpMs: payload.inpMs,
    longTask: payload.eventType === 'ui_freeze',
    rageClick: payload.eventType === 'rage_click',
    waterfallCount: payload.waterfallCount,
    jsHeapMb: payload.jsHeapMb,
  });

  if (payload.eventType === 'ping') {
    await pulseStore.recordReleaseEvent({
      projectId: project.id,
      environment: payload.environment,
      version: payload.releaseVersion,
      commitHash: payload.commitHash,
      kind: 'session',
    });
    wsHub.emitToUser(project.userId, {
      type: 'incident.ingested',
      projectId: project.id,
      summary: `SDK ping verified on ${payload.environment} (${payload.route})`,
      timestamp: new Date().toISOString(),
    });
    return { accepted: true };
  }

  let updatedContract: ApiContractRecord | undefined;
  let schemaDriftIncident: PulseIncident | undefined;

  if (payload.apiEndpoint) {
    updatedContract = await pulseStore.recordApiObservation({
      projectId: project.id,
      environment: payload.environment,
      method: payload.apiMethod || 'GET',
      pathPattern: payload.apiEndpoint,
      consumerRoute: payload.route,
      status: payload.httpStatus ?? 200,
      latencyMs: payload.latencyMs ?? 0,
      schemaShape: payload.schemaShape as never,
    });

    if (
      payload.eventType === 'api_observation' &&
      hasBreakingSchemaDrift(updatedContract.driftFields)
    ) {
      const driftSummary = updatedContract.driftFields
        .filter((d) => d.kind !== 'new_field')
        .map((d) => `${d.path}: expected ${d.expected}, got ${d.observed}`)
        .join('; ');

      const fp = makeFingerprint('schema_drift', updatedContract.method, updatedContract.pathPattern);
      const commits = await correlateCommitsToIncident({
        repoPath: project.repoPath,
        route: payload.route,
        message: updatedContract.pathPattern,
      });

      const draftIncident = {
        projectId: project.id,
        fingerprint: fp,
        environment: payload.environment,
        kind: 'schema_drift' as const,
        owner: 'backend_api' as const,
        severity: 'high' as const,
        status: 'open' as const,
        title: `Silent HTTP 200 drift on ${updatedContract.method} ${updatedContract.pathPattern}`,
        message: driftSummary,
        route: payload.route,
        viewport: payload.viewport,
        latestRelease: payload.releaseVersion,
        apiEndpoint: updatedContract.pathPattern,
        apiMethod: updatedContract.method,
        httpStatus: payload.httpStatus ?? 200,
        latencyMs: Math.round(payload.latencyMs ?? 0),
        correlationId: payload.correlationId,
        breadcrumbs: payload.breadcrumbs,
        networkWaterfall: payload.networkWaterfall ?? [],
        matchedCommits: commits,
        sessionId: payload.sessionId,
      };
      const rca = buildDeterministicRca({
        ...draftIncident,
        id: 'pending',
        occurrences: 1,
        affectedSessions: 1,
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      });

      schemaDriftIncident = await pulseStore.upsertIncident({
        ...draftIncident,
        rcaSummary: `Silent schema change inside 200 OK: ${driftSummary}`,
        fixHint: rca.fixHint,
      });

      await pulseStore.recordReleaseEvent({
        projectId: project.id,
        environment: payload.environment,
        version: payload.releaseVersion,
        kind: 'drift',
        p95LatencyMs: updatedContract.p95LatencyMs,
      });

      wsHub.emitToUser(project.userId, {
        type: 'contract.drifted',
        projectId: project.id,
        summary: `Silent 200 OK drift detected on ${updatedContract.method} ${updatedContract.pathPattern}`,
        timestamp: new Date().toISOString(),
        payload: updatedContract,
      });
    }
  }

  if (payload.eventType === 'api_observation') {
    await pulseStore.recordReleaseEvent({
      projectId: project.id,
      environment: payload.environment,
      version: payload.releaseVersion,
      commitHash: payload.commitHash,
      kind: 'session',
      p95LatencyMs: updatedContract?.p95LatencyMs,
    });
    return {
      accepted: true,
      contract: updatedContract,
      incident: schemaDriftIncident,
    };
  }

  const owner: IncidentOwner =
    payload.eventType === 'api_error' || payload.eventType === 'schema_drift'
      ? 'backend_api'
      : 'frontend';

  const severity: IncidentSeverity =
    payload.eventType === 'chunk_error' ||
    (payload.httpStatus && payload.httpStatus >= 500) ||
    payload.eventType === 'runtime_error'
      ? 'critical'
      : 'high';

  const fp = makeFingerprint(
    payload.eventType,
    payload.route,
    payload.apiEndpoint || payload.title,
  );

  const commits = await correlateCommitsToIncident({
    repoPath: project.repoPath,
    route: payload.route,
    stack: payload.stack,
    message: `${payload.title} ${payload.message}`,
  });

  const draft = {
    projectId: project.id,
    fingerprint: fp,
    environment: payload.environment,
    kind: payload.eventType,
    owner,
    severity,
    status: 'open' as const,
    title: payload.title,
    message: payload.message,
    stack: payload.stack,
    route: payload.route,
    viewport: payload.viewport,
    latestRelease: payload.releaseVersion,
    apiEndpoint: payload.apiEndpoint,
    apiMethod: payload.apiMethod,
    httpStatus: payload.httpStatus,
    latencyMs: payload.latencyMs !== undefined ? Math.round(payload.latencyMs) : undefined,
    correlationId: payload.correlationId,
    breadcrumbs: payload.breadcrumbs,
    networkWaterfall: payload.networkWaterfall ?? [],
    matchedCommits: commits,
    sessionId: payload.sessionId,
  };

  const rca = buildDeterministicRca({
    ...draft,
    id: 'pending',
    occurrences: 1,
    affectedSessions: 1,
    firstSeenAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  });

  const savedIncident = await pulseStore.upsertIncident({
    ...draft,
    rcaSummary: rca.summary,
    fixHint: rca.fixHint,
  });

  await pulseStore.recordReleaseEvent({
    projectId: project.id,
    environment: payload.environment,
    version: payload.releaseVersion,
    commitHash: payload.commitHash,
    kind:
      payload.eventType === 'chunk_error'
        ? 'chunk'
        : payload.eventType === 'ui_freeze' || payload.eventType === 'rage_click'
          ? 'freeze'
          : 'crash',
    p95LatencyMs: updatedContract?.p95LatencyMs,
  });

  wsHub.emitToUser(project.userId, {
    type: 'incident.ingested',
    projectId: project.id,
    summary: `[${owner}] ${savedIncident.title}`,
    timestamp: new Date().toISOString(),
    payload: savedIncident,
  });

  return {
    accepted: true,
    incident: savedIncident,
    contract: updatedContract,
  };
}

export async function executeRepoScanNow(params: {
  projectId: string;
  userId: string;
  repoPath: string;
}): Promise<RepoScanSnapshot> {
  const prev = await pulseStore.getLatestRepoScan(params.projectId);
  const snapshot = await runReadOnlyRepoScan({
    projectId: params.projectId,
    repoPath: params.repoPath,
    previousScan: prev,
  });
  await pulseStore.saveRepoScan(snapshot);
  wsHub.emitToUser(params.userId, {
    type: 'scan.completed',
    projectId: params.projectId,
    summary: `Repo scan complete: Health ${snapshot.summary.healthScore}/100 (${snapshot.summary.totalRoutes} routes, ${snapshot.summary.rxjsLeakCount} RxJS leaks)`,
    timestamp: new Date().toISOString(),
    payload: snapshot.summary,
  });
  return snapshot;
}

export async function buildProjectOverview(
  userId: string,
  env?: EnvironmentName,
): Promise<PulseOverviewResponse> {
  const project = await pulseStore.getOrCreateProjectForUser(userId);
  const [incidents, contracts, screenPerf, latestScan, releases, reports] = await Promise.all([
    pulseStore.listIncidents(project.id, env),
    pulseStore.listApiContracts(project.id, env),
    pulseStore.listScreenPerf(project.id),
    pulseStore.getLatestRepoScan(project.id),
    pulseStore.listReleases(project.id),
    pulseStore.listReports(project.id),
  ]);

  const openIncidents = incidents.filter((i) => i.status === 'open');
  const frontendIncidents = openIncidents.filter((i) => i.owner === 'frontend').length;
  const backendApiIncidents = openIncidents.filter((i) => i.owner === 'backend_api').length;
  const driftedEndpoints = contracts.filter(
    (c) => c.status === 'drifted' || c.status === 'failing',
  ).length;
  const slowEndpoints = contracts.filter((c) => c.status === 'slow').length;
  const totalSessions = Math.max(
    1,
    releases.reduce((acc, r) => acc + r.sessionsCount, 0),
  );
  const totalCrashes = releases.reduce((acc, r) => acc + r.crashCount + r.chunkErrorCount, 0);
  const crashFreePct =
    releases.length === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round(((totalSessions - totalCrashes) / totalSessions) * 1000) / 10));

  return {
    project,
    kpis: {
      crashFreePct,
      frontendIncidents,
      backendApiIncidents,
      driftedEndpoints,
      slowEndpoints,
      repoHealthScore: latestScan?.summary.healthScore ?? 100,
      rxjsLeaks: latestScan?.summary.rxjsLeakCount ?? 0,
      unprotectedRoutes: latestScan?.summary.unprotectedRoutes ?? 0,
    },
    incidents,
    contracts,
    screenPerf,
    latestScan,
    releases,
    reports,
  };
}

/**
 * Sends realistic events through the live telemetry + drift + AST scan pipeline
 * so teams can verify ingestion, replay, and schema diffs cleanly before hooking UAT.
 */
export async function runLivePipelineSelfTest(userId: string): Promise<{
  scan: RepoScanSnapshot;
  eventsProcessed: number;
}> {
  const project = await pulseStore.getOrCreateProjectForUser(userId);
  const pk = project.projectKey || DEFAULT_PROJECT_KEY;
  const nowIso = () => new Date().toISOString();

  // 1. Baseline healthy API observation for settlement summary
  await processTelemetryEvent({
    projectKey: pk,
    environment: 'uat',
    releaseVersion: '2026.12.12-uat',
    sessionId: 'sim_sess_01',
    route: '/v2/settlement',
    viewport: '1366x768',
    eventType: 'api_observation',
    title: 'GET /api/v2/settlement/summary (200)',
    message: 'Baseline schema sample',
    apiEndpoint: '/api/v2/settlement/summary',
    apiMethod: 'GET',
    httpStatus: 200,
    latencyMs: 240,
    schemaShape: {
      loanId: { type: 'string', nullable: false, sampleCount: 1, nullCount: 0 },
      dueAmount: { type: 'number', nullable: false, sampleCount: 1, nullCount: 0 },
      status: {
        type: 'string',
        nullable: false,
        sampleCount: 1,
        nullCount: 0,
        enumValues: ['PENDING', 'PAID'],
      },
    },
    breadcrumbs: [],
  });

  // 2. Subsequent HTTP 200 response where backend silently made dueAmount null + new enum HOLD + slow P95
  await processTelemetryEvent({
    projectKey: pk,
    environment: 'uat',
    releaseVersion: '2026.12.13-uat',
    sessionId: 'sim_sess_02',
    route: '/v2/settlement',
    viewport: '1366x768',
    eventType: 'api_observation',
    title: 'GET /api/v2/settlement/summary (200)',
    message: 'Post-deploy response observed',
    apiEndpoint: '/api/v2/settlement/summary',
    apiMethod: 'GET',
    httpStatus: 200,
    latencyMs: 1490,
    correlationId: 'req-uat-88412-settle',
    waterfallCount: 5,
    schemaShape: {
      loanId: { type: 'string', nullable: false, sampleCount: 1, nullCount: 0 },
      dueAmount: { type: 'null', nullable: true, sampleCount: 1, nullCount: 1 },
      status: {
        type: 'string',
        nullable: false,
        sampleCount: 1,
        nullCount: 0,
        enumValues: ['PARTIAL_HOLD'],
      },
    },
    breadcrumbs: [],
  });

  // 3. PII-safe User Action Trail leading to an unhandled frontend runtime error on null amount
  await processTelemetryEvent({
    projectKey: pk,
    environment: 'uat',
    releaseVersion: '2026.12.13-uat',
    sessionId: 'sim_sess_02',
    route: '/v2/settlement',
    viewport: '1366x768',
    eventType: 'runtime_error',
    title: 'TypeError: Cannot read properties of null (reading "toFixed")',
    message: 'Format helper crashed after dueAmount returned null from settlement summary',
    stack:
      'TypeError: Cannot read properties of null (reading "toFixed")\n    at SettlementComponent.formatDue (settlement.component.ts:84:29)',
    inpMs: 280,
    jsHeapMb: 94.6,
    waterfallCount: 5,
    breadcrumbs: [
      { ts: nowIso(), kind: 'route', label: 'Opened /v2/collections', route: '/v2/collections', masked: true },
      { ts: nowIso(), kind: 'click', label: 'Field: applicantPan [MASKED]', route: '/v2/collections', masked: true },
      { ts: nowIso(), kind: 'route', label: 'Navigated to /v2/settlement', route: '/v2/settlement', masked: true },
      { ts: nowIso(), kind: 'api', label: 'GET /api/v2/settlement/summary', route: '/v2/settlement', status: 200, durationMs: 1490 },
      { ts: nowIso(), kind: 'error', label: 'Angular ErrorHandler caught TypeError', route: '/v2/settlement', masked: true },
    ],
    networkWaterfall: [
      {
        ts: nowIso(),
        method: 'GET',
        url: '/api/v2/loan-account/:id',
        pathPattern: '/api/v2/loan-account/:id',
        status: 200,
        durationMs: 210,
      },
      {
        ts: nowIso(),
        method: 'GET',
        url: '/api/v2/settlement/summary',
        pathPattern: '/api/v2/settlement/summary',
        status: 200,
        durationMs: 1490,
        correlationId: 'req-uat-88412-settle',
        schemaChanged: true,
      },
    ],
  });

  // 4. Backend 500 API error on bulk repayment send link
  await processTelemetryEvent({
    projectKey: pk,
    environment: 'uat',
    releaseVersion: '2026.12.13-uat',
    sessionId: 'sim_sess_03',
    route: '/v2/collections',
    viewport: '1920x1080',
    eventType: 'api_error',
    title: 'POST /api/v2/repayment/send-link failed (500)',
    message: 'Payment gateway adapter returned upstream timeout',
    apiEndpoint: '/api/v2/repayment/send-link',
    apiMethod: 'POST',
    httpStatus: 500,
    latencyMs: 2840,
    correlationId: 'req-uat-91204-link',
    breadcrumbs: [
      { ts: nowIso(), kind: 'route', label: 'Opened /v2/collections', route: '/v2/collections', masked: true },
      { ts: nowIso(), kind: 'click', label: 'Click: Bulk Send Link', route: '/v2/collections', masked: true },
      { ts: nowIso(), kind: 'rage_click', label: 'Rage-click on Click: Bulk Send Link', route: '/v2/collections', masked: true },
    ],
    networkWaterfall: [
      {
        ts: nowIso(),
        method: 'POST',
        url: '/api/v2/repayment/send-link',
        pathPattern: '/api/v2/repayment/send-link',
        status: 500,
        durationMs: 2840,
        correlationId: 'req-uat-91204-link',
        errorHint: 'UPSTREAM_GATEWAY_TIMEOUT',
      },
    ],
  });

  const scan = await executeRepoScanNow({
    projectId: project.id,
    userId,
    repoPath: project.repoPath,
  });

  return { scan, eventsProcessed: 4 };
}

function makeFingerprint(...parts: string[]): string {
  return createHash('sha1').update(parts.join('::')).digest('hex').slice(0, 16);
}
