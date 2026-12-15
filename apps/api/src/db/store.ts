import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApiContractRecord,
  EnvironmentName,
  PulseIncident,
  PulseProject,
  PulseReportRecord,
  ReleaseSnapshot,
  RepoScanSnapshot,
  SchemaShapeMap,
  ScreenPerformanceStat,
} from '@vantage/shared';
import {
  calculateP95Latency,
  detectSchemaDrift,
  hasBreakingSchemaDrift,
  mergeSchemaShape,
} from '../services/schema-drift.service.js';
import { getPgPool } from './postgres.js';
import { ensurePulseSchema } from './pulse-schema.js';

export const DEFAULT_PROJECT_KEY = 'gp_live_graviton_default';

function resolveDefaultRepoPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'apps', 'web'),
    path.resolve(process.cwd(), '..', 'web'),
    path.resolve('D:/Vantage/apps/web'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return process.cwd();
}

/**
 * Dual-mode store: persists to PostgreSQL (Supabase) when DATABASE_URL is configured,
 * and falls back cleanly to in-memory Maps in offline/unit-test environments.
 */
class PulseStore {
  private readonly projects = new Map<string, PulseProject>();
  private readonly incidents = new Map<string, PulseIncident[]>();
  private readonly contracts = new Map<string, ApiContractRecord[]>();
  private readonly screenPerf = new Map<string, ScreenPerformanceStat[]>();
  private readonly scans = new Map<string, RepoScanSnapshot[]>();
  private readonly releases = new Map<string, ReleaseSnapshot[]>();
  private readonly reports = new Map<string, PulseReportRecord[]>();
  private readonly sessionSets = new Map<string, Set<string>>();

  public async getOrCreateProjectForUser(userId: string): Promise<PulseProject> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const existing = await pool.query(
        'SELECT * FROM public.pulse_projects WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [userId],
      );
      if (existing.rows[0]) {
        return mapProjectRow(existing.rows[0]);
      }

      const byKey = await pool.query(
        'SELECT * FROM public.pulse_projects WHERE project_key = $1 LIMIT 1',
        [DEFAULT_PROJECT_KEY],
      );
      if (byKey.rows[0]) {
        return mapProjectRow(byKey.rows[0]);
      }

      const id = randomUUID();
      const inserted = await pool.query(
        `INSERT INTO public.pulse_projects (id, user_id, name, project_key, repo_path, default_branch)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (project_key) DO UPDATE SET updated_at = NOW()
         RETURNING *`,
        [
          id,
          userId,
          'Graviton Enterprise Frontend',
          DEFAULT_PROJECT_KEY,
          resolveDefaultRepoPath(),
          'main',
        ],
      );
      return mapProjectRow(inserted.rows[0]);
    }

    for (const p of this.projects.values()) {
      if (p.userId === userId || p.projectKey === DEFAULT_PROJECT_KEY) {
        return p;
      }
    }

    const now = new Date().toISOString();
    const project: PulseProject = {
      id: randomUUID(),
      userId,
      name: 'Graviton Enterprise Frontend',
      projectKey: DEFAULT_PROJECT_KEY,
      repoPath: resolveDefaultRepoPath(),
      defaultBranch: 'main',
      createdAt: now,
      updatedAt: now,
    };
    this.projects.set(project.id, project);
    return project;
  }

  public async getProjectByKey(projectKey: string): Promise<PulseProject | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_projects WHERE project_key = $1 LIMIT 1',
        [projectKey],
      );
      if (res.rows[0]) {
        return mapProjectRow(res.rows[0]);
      }
      if (projectKey === DEFAULT_PROJECT_KEY) {
        return this.getOrCreateProjectForUser('00000000-0000-4000-8000-000000000001');
      }
      return null;
    }

    for (const p of this.projects.values()) {
      if (p.projectKey === projectKey) return p;
    }
    if (projectKey === DEFAULT_PROJECT_KEY) {
      return this.getOrCreateProjectForUser('00000000-0000-4000-8000-000000000001');
    }
    return null;
  }

  public async updateProject(
    projectId: string,
    patch: Partial<Pick<PulseProject, 'name' | 'repoPath' | 'defaultBranch'>>,
  ): Promise<PulseProject | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        `UPDATE public.pulse_projects
         SET name = COALESCE($2, name),
             repo_path = COALESCE($3, repo_path),
             default_branch = COALESCE($4, default_branch),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [projectId, patch.name ?? null, patch.repoPath ?? null, patch.defaultBranch ?? null],
      );
      return res.rows[0] ? mapProjectRow(res.rows[0]) : null;
    }

    const existing = this.projects.get(projectId);
    if (!existing) return null;
    const updated: PulseProject = {
      ...existing,
      ...(patch.name ? { name: patch.name } : {}),
      ...(patch.repoPath ? { repoPath: patch.repoPath } : {}),
      ...(patch.defaultBranch ? { defaultBranch: patch.defaultBranch } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.projects.set(projectId, updated);
    return updated;
  }

  public async upsertIncident(
    incident: Omit<PulseIncident, 'id' | 'occurrences' | 'affectedSessions' | 'firstSeenAt' | 'lastSeenAt'> & {
      sessionId: string;
    },
  ): Promise<PulseIncident> {
    const now = new Date().toISOString();
    const pool = getPgPool();

    if (pool) {
      await ensurePulseSchema(pool);
      const existing = await pool.query(
        `SELECT * FROM public.pulse_incidents
         WHERE project_id = $1 AND environment = $2 AND fingerprint = $3
         LIMIT 1`,
        [incident.projectId, incident.environment, incident.fingerprint],
      );

      if (existing.rows[0]) {
        const row = existing.rows[0];
        const prevSessions = (row.session_ids as string[]) ?? [];
        const nextSessions = prevSessions.includes(incident.sessionId)
          ? prevSessions
          : [...prevSessions.slice(-99), incident.sessionId];

        const updated = await pool.query(
          `UPDATE public.pulse_incidents
           SET occurrences = occurrences + 1,
               session_ids = $2,
               affected_sessions = $3,
               latest_release = $4,
               breadcrumbs = $5::jsonb,
               network_waterfall = $6::jsonb,
               matched_commits = CASE WHEN jsonb_array_length($7::jsonb) > 0 THEN $7::jsonb ELSE matched_commits END,
               correlation_id = COALESCE($8, correlation_id),
               status = CASE WHEN status = 'resolved' THEN 'open' ELSE status END,
               last_seen_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            row.id,
            nextSessions,
            nextSessions.length,
            incident.latestRelease,
            JSON.stringify(incident.breadcrumbs),
            JSON.stringify(incident.networkWaterfall),
            JSON.stringify(incident.matchedCommits),
            incident.correlationId ?? null,
          ],
        );
        return mapIncidentRow(updated.rows[0]);
      }

      const id = randomUUID();
      const inserted = await pool.query(
        `INSERT INTO public.pulse_incidents (
          id, project_id, fingerprint, environment, kind, owner, severity, status, title, message,
          stack, route, viewport, latest_release, api_endpoint, api_method, http_status, latency_ms,
          correlation_id, occurrences, affected_sessions, session_ids, breadcrumbs, network_waterfall,
          matched_commits, rca_summary, fix_hint, share_token
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,1,1,$20,$21::jsonb,$22::jsonb,$23::jsonb,$24,$25,$26)
        RETURNING *`,
        [
          id,
          incident.projectId,
          incident.fingerprint,
          incident.environment,
          incident.kind,
          incident.owner,
          incident.severity,
          incident.status,
          incident.title,
          incident.message,
          incident.stack ?? null,
          incident.route,
          incident.viewport,
          incident.latestRelease,
          incident.apiEndpoint ?? null,
          incident.apiMethod ?? null,
          incident.httpStatus ?? null,
          incident.latencyMs ?? null,
          incident.correlationId ?? null,
          [incident.sessionId],
          JSON.stringify(incident.breadcrumbs),
          JSON.stringify(incident.networkWaterfall),
          JSON.stringify(incident.matchedCommits),
          incident.rcaSummary ?? null,
          incident.fixHint ?? null,
          incident.shareToken ?? randomUUID().slice(0, 12),
        ],
      );
      return mapIncidentRow(inserted.rows[0]);
    }

    const list = this.incidents.get(incident.projectId) ?? [];
    const match = list.find(
      (i) => i.environment === incident.environment && i.fingerprint === incident.fingerprint,
    );
    const sessionKey = `${incident.projectId}:${incident.environment}:${incident.fingerprint}`;
    let sessSet = this.sessionSets.get(sessionKey);
    if (!sessSet) {
      sessSet = new Set<string>();
      this.sessionSets.set(sessionKey, sessSet);
    }
    sessSet.add(incident.sessionId);

    if (match) {
      match.occurrences += 1;
      match.affectedSessions = sessSet.size;
      match.latestRelease = incident.latestRelease;
      match.breadcrumbs = incident.breadcrumbs;
      match.networkWaterfall = incident.networkWaterfall;
      if (incident.matchedCommits.length > 0) {
        match.matchedCommits = incident.matchedCommits;
      }
      if (match.status === 'resolved') match.status = 'open';
      match.lastSeenAt = now;
      return match;
    }

    const created: PulseIncident = {
      ...incident,
      id: randomUUID(),
      occurrences: 1,
      affectedSessions: sessSet.size,
      shareToken: incident.shareToken ?? randomUUID().slice(0, 12),
      firstSeenAt: now,
      lastSeenAt: now,
    };
    this.incidents.set(incident.projectId, [created, ...list]);
    return created;
  }

  public async listIncidents(projectId: string, env?: EnvironmentName): Promise<PulseIncident[]> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = env
        ? await pool.query(
            'SELECT * FROM public.pulse_incidents WHERE project_id = $1 AND environment = $2 ORDER BY last_seen_at DESC LIMIT 100',
            [projectId, env],
          )
        : await pool.query(
            'SELECT * FROM public.pulse_incidents WHERE project_id = $1 ORDER BY last_seen_at DESC LIMIT 100',
            [projectId],
          );
      return res.rows.map(mapIncidentRow);
    }

    const list = this.incidents.get(projectId) ?? [];
    return env ? list.filter((i) => i.environment === env) : list;
  }

  public async getIncidentById(incidentId: string): Promise<PulseIncident | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query('SELECT * FROM public.pulse_incidents WHERE id = $1 LIMIT 1', [
        incidentId,
      ]);
      return res.rows[0] ? mapIncidentRow(res.rows[0]) : null;
    }

    for (const list of this.incidents.values()) {
      const found = list.find((i) => i.id === incidentId);
      if (found) return found;
    }
    return null;
  }

  public async getIncidentByShareToken(token: string): Promise<PulseIncident | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_incidents WHERE share_token = $1 LIMIT 1',
        [token],
      );
      return res.rows[0] ? mapIncidentRow(res.rows[0]) : null;
    }

    for (const list of this.incidents.values()) {
      const found = list.find((i) => i.shareToken === token);
      if (found) return found;
    }
    return null;
  }

  public async updateIncident(
    incidentId: string,
    patch: Partial<Pick<PulseIncident, 'status' | 'rcaSummary' | 'fixHint' | 'shareToken'>>,
  ): Promise<PulseIncident | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        `UPDATE public.pulse_incidents
         SET status = COALESCE($2, status),
             rca_summary = COALESCE($3, rca_summary),
             fix_hint = COALESCE($4, fix_hint),
             share_token = COALESCE($5, share_token)
         WHERE id = $1
         RETURNING *`,
        [
          incidentId,
          patch.status ?? null,
          patch.rcaSummary ?? null,
          patch.fixHint ?? null,
          patch.shareToken ?? null,
        ],
      );
      return res.rows[0] ? mapIncidentRow(res.rows[0]) : null;
    }

    for (const list of this.incidents.values()) {
      const found = list.find((i) => i.id === incidentId);
      if (found) {
        Object.assign(found, patch);
        return found;
      }
    }
    return null;
  }

  public async recordApiObservation(params: {
    projectId: string;
    environment: EnvironmentName;
    method: string;
    pathPattern: string;
    consumerRoute: string;
    status: number;
    latencyMs: number;
    schemaShape?: SchemaShapeMap;
  }): Promise<ApiContractRecord> {
    const now = new Date().toISOString();
    const isErr = params.status >= 400 || params.status === 0;
    const pool = getPgPool();

    const computeNext = (prev?: ApiContractRecord): ApiContractRecord => {
      const samples = [...(prev?.latencySamples ?? []), Math.round(params.latencyMs)].slice(-50);
      const p95 = calculateP95Latency(samples);
      const avg = Math.round(samples.reduce((s, n) => s + n, 0) / Math.max(1, samples.length));
      const consumers = Array.from(
        new Set([...(prev?.consumerRoutes ?? []), params.consumerRoute]),
      ).slice(0, 15);
      const incoming = params.schemaShape ?? {};
      const baseline =
        prev?.baselineSchema && Object.keys(prev.baselineSchema).length > 0
          ? prev.baselineSchema
          : !isErr
            ? incoming
            : {};
      const latest =
        !isErr && Object.keys(incoming).length > 0
          ? mergeSchemaShape(prev?.latestSchema ?? {}, incoming)
          : (prev?.latestSchema ?? {});
      const diffs =
        Object.keys(baseline).length > 0 && !isErr && Object.keys(incoming).length > 0
          ? detectSchemaDrift(baseline, incoming)
          : (prev?.driftFields ?? []);

      const callCount = (prev?.callCount ?? 0) + 1;
      const errorCount = (prev?.errorCount ?? 0) + (isErr ? 1 : 0);
      const breaking = hasBreakingSchemaDrift(diffs);
      const status: ApiContractRecord['status'] =
        isErr || errorCount / callCount >= 0.25
          ? 'failing'
          : breaking
            ? 'drifted'
            : p95 >= 1200
              ? 'slow'
              : 'healthy';

      return {
        id: prev?.id ?? randomUUID(),
        projectId: params.projectId,
        environment: params.environment,
        method: params.method.toUpperCase(),
        pathPattern: params.pathPattern,
        consumerRoutes: consumers,
        callCount,
        errorCount,
        p95LatencyMs: p95,
        avgLatencyMs: avg,
        latencySamples: samples,
        status,
        baselineSchema: baseline,
        latestSchema: latest,
        driftFields: diffs,
        lastSeenAt: now,
      };
    };

    if (pool) {
      await ensurePulseSchema(pool);
      const existing = await pool.query(
        `SELECT * FROM public.pulse_api_contracts
         WHERE project_id = $1 AND environment = $2 AND method = $3 AND path_pattern = $4
         LIMIT 1`,
        [params.projectId, params.environment, params.method.toUpperCase(), params.pathPattern],
      );
      const prev = existing.rows[0] ? mapContractRow(existing.rows[0]) : undefined;
      const next = computeNext(prev);

      if (prev) {
        await pool.query(
          `UPDATE public.pulse_api_contracts
           SET consumer_routes = $2, call_count = $3, error_count = $4, p95_latency_ms = $5,
               avg_latency_ms = $6, latency_samples = $7::jsonb, status = $8,
               baseline_schema = $9::jsonb, latest_schema = $10::jsonb, drift_fields = $11::jsonb,
               last_seen_at = NOW()
           WHERE id = $1`,
          [
            prev.id,
            next.consumerRoutes,
            next.callCount,
            next.errorCount,
            next.p95LatencyMs,
            next.avgLatencyMs,
            JSON.stringify(next.latencySamples),
            next.status,
            JSON.stringify(next.baselineSchema),
            JSON.stringify(next.latestSchema),
            JSON.stringify(next.driftFields),
          ],
        );
      } else {
        await pool.query(
          `INSERT INTO public.pulse_api_contracts (
            id, project_id, environment, method, path_pattern, consumer_routes, call_count, error_count,
            p95_latency_ms, avg_latency_ms, latency_samples, status, baseline_schema, latest_schema, drift_fields
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13::jsonb,$14::jsonb,$15::jsonb)`,
          [
            next.id,
            next.projectId,
            next.environment,
            next.method,
            next.pathPattern,
            next.consumerRoutes,
            next.callCount,
            next.errorCount,
            next.p95LatencyMs,
            next.avgLatencyMs,
            JSON.stringify(next.latencySamples),
            next.status,
            JSON.stringify(next.baselineSchema),
            JSON.stringify(next.latestSchema),
            JSON.stringify(next.driftFields),
          ],
        );
      }
      return next;
    }

    const list = this.contracts.get(params.projectId) ?? [];
    const idx = list.findIndex(
      (c) =>
        c.environment === params.environment &&
        c.method === params.method.toUpperCase() &&
        c.pathPattern === params.pathPattern,
    );
    const next = computeNext(idx >= 0 ? list[idx] : undefined);
    if (idx >= 0) {
      list[idx] = next;
    } else {
      this.contracts.set(params.projectId, [next, ...list]);
    }
    return next;
  }

  public async listApiContracts(
    projectId: string,
    env?: EnvironmentName,
  ): Promise<ApiContractRecord[]> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = env
        ? await pool.query(
            'SELECT * FROM public.pulse_api_contracts WHERE project_id = $1 AND environment = $2 ORDER BY last_seen_at DESC',
            [projectId, env],
          )
        : await pool.query(
            'SELECT * FROM public.pulse_api_contracts WHERE project_id = $1 ORDER BY last_seen_at DESC',
            [projectId],
          );
      return res.rows.map(mapContractRow);
    }

    const list = this.contracts.get(projectId) ?? [];
    return env ? list.filter((c) => c.environment === env) : list;
  }

  public async approveContractBaseline(contractId: string): Promise<ApiContractRecord | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const existing = await pool.query(
        'SELECT * FROM public.pulse_api_contracts WHERE id = $1 LIMIT 1',
        [contractId],
      );
      if (!existing.rows[0]) return null;
      const c = mapContractRow(existing.rows[0]);
      const nextStatus: ApiContractRecord['status'] =
        c.p95LatencyMs >= 1200 ? 'slow' : 'healthy';

      const updated = await pool.query(
        `UPDATE public.pulse_api_contracts
         SET baseline_schema = latest_schema,
             drift_fields = '[]'::jsonb,
             status = $2
         WHERE id = $1
         RETURNING *`,
        [contractId, nextStatus],
      );
      return updated.rows[0] ? mapContractRow(updated.rows[0]) : null;
    }

    for (const list of this.contracts.values()) {
      const found = list.find((c) => c.id === contractId);
      if (found) {
        found.baselineSchema = found.latestSchema;
        found.driftFields = [];
        found.status = found.p95LatencyMs >= 1200 ? 'slow' : 'healthy';
        return found;
      }
    }
    return null;
  }

  public async recordScreenPerf(params: {
    projectId: string;
    route: string;
    inpMs?: number;
    longTask?: boolean;
    rageClick?: boolean;
    waterfallCount?: number;
    jsHeapMb?: number;
  }): Promise<void> {
    const list = this.screenPerf.get(params.projectId) ?? [];
    const existing = list.find((s) => s.route === params.route);
    const prevSamples = existing?.sampleCount ?? 0;
    const nextSamples = prevSamples + 1;

    const avgInp =
      typeof params.inpMs === 'number'
        ? Math.round(((existing?.avgInpMs ?? 0) * prevSamples + params.inpMs) / nextSamples)
        : (existing?.avgInpMs ?? 0);
    const maxInp = Math.max(existing?.maxInpMs ?? 0, Math.round(params.inpMs ?? 0));
    const longTaskCount = (existing?.longTaskCount ?? 0) + (params.longTask ? 1 : 0);
    const rageClickCount = (existing?.rageClickCount ?? 0) + (params.rageClick ? 1 : 0);
    const waterfallMaxDepth = Math.max(existing?.waterfallMaxDepth ?? 0, params.waterfallCount ?? 0);
    const avgHeap =
      typeof params.jsHeapMb === 'number'
        ? Math.round((((existing?.avgJsHeapMb ?? 0) * prevSamples + params.jsHeapMb) / nextSamples) * 10) / 10
        : (existing?.avgJsHeapMb ?? 0);

    const next: ScreenPerformanceStat = {
      route: params.route,
      sampleCount: nextSamples,
      avgInpMs: avgInp,
      maxInpMs: maxInp,
      longTaskCount,
      rageClickCount,
      waterfallMaxDepth,
      avgJsHeapMb: avgHeap,
    };

    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      await pool.query(
        `INSERT INTO public.pulse_screen_perf (
          project_id, route, sample_count, avg_inp_ms, max_inp_ms, long_task_count, rage_click_count, waterfall_max_depth, avg_js_heap_mb
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (project_id, route) DO UPDATE SET
          sample_count = EXCLUDED.sample_count,
          avg_inp_ms = EXCLUDED.avg_inp_ms,
          max_inp_ms = GREATEST(public.pulse_screen_perf.max_inp_ms, EXCLUDED.max_inp_ms),
          long_task_count = public.pulse_screen_perf.long_task_count + $10,
          rage_click_count = public.pulse_screen_perf.rage_click_count + $11,
          waterfall_max_depth = GREATEST(public.pulse_screen_perf.waterfall_max_depth, EXCLUDED.waterfall_max_depth),
          avg_js_heap_mb = EXCLUDED.avg_js_heap_mb,
          updated_at = NOW()`,
        [
          params.projectId,
          params.route,
          next.sampleCount,
          next.avgInpMs,
          next.maxInpMs,
          next.longTaskCount,
          next.rageClickCount,
          next.waterfallMaxDepth,
          next.avgJsHeapMb,
          params.longTask ? 1 : 0,
          params.rageClick ? 1 : 0,
        ],
      );
      return;
    }

    const idx = list.findIndex((s) => s.route === params.route);
    if (idx >= 0) list[idx] = next;
    else this.screenPerf.set(params.projectId, [next, ...list]);
  }

  public async listScreenPerf(projectId: string): Promise<ScreenPerformanceStat[]> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_screen_perf WHERE project_id = $1 ORDER BY max_inp_ms DESC, waterfall_max_depth DESC LIMIT 30',
        [projectId],
      );
      return res.rows.map((r) => ({
        route: r.route as string,
        sampleCount: Number(r.sample_count),
        avgInpMs: Number(r.avg_inp_ms),
        maxInpMs: Number(r.max_inp_ms),
        longTaskCount: Number(r.long_task_count),
        rageClickCount: Number(r.rage_click_count),
        waterfallMaxDepth: Number(r.waterfall_max_depth),
        avgJsHeapMb: Number(r.avg_js_heap_mb),
      }));
    }

    return this.screenPerf.get(projectId) ?? [];
  }

  public async saveRepoScan(scan: RepoScanSnapshot): Promise<RepoScanSnapshot> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      await pool.query(
        `INSERT INTO public.pulse_repo_scans (
          id, project_id, repo_path, branch, commit_hash, commit_message, summary, deploy_diff, architecture, patrol, scanned_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11)`,
        [
          scan.id,
          scan.projectId,
          scan.repoPath,
          scan.branch,
          scan.commitHash,
          scan.commitMessage,
          JSON.stringify(scan.summary),
          scan.deployDiff ? JSON.stringify(scan.deployDiff) : null,
          JSON.stringify(scan.architecture),
          JSON.stringify(scan.patrol),
          scan.scannedAt,
        ],
      );
      return scan;
    }

    const list = this.scans.get(scan.projectId) ?? [];
    this.scans.set(scan.projectId, [scan, ...list].slice(0, 15));
    return scan;
  }

  public async getLatestRepoScan(projectId: string): Promise<RepoScanSnapshot | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_repo_scans WHERE project_id = $1 ORDER BY scanned_at DESC LIMIT 1',
        [projectId],
      );
      return res.rows[0] ? mapScanRow(res.rows[0]) : null;
    }

    return this.scans.get(projectId)?.[0] ?? null;
  }

  public async recordReleaseEvent(params: {
    projectId: string;
    environment: EnvironmentName;
    version: string;
    commitHash?: string;
    kind: 'session' | 'crash' | 'drift' | 'chunk' | 'freeze' | 'deploy';
    p95LatencyMs?: number;
  }): Promise<ReleaseSnapshot> {
    const pool = getPgPool();
    const list = this.releases.get(params.projectId) ?? [];
    const computeNext = (prev?: ReleaseSnapshot): ReleaseSnapshot => {
      const crashCount = (prev?.crashCount ?? 0) + (params.kind === 'crash' ? 1 : 0);
      const driftCount = (prev?.driftCount ?? 0) + (params.kind === 'drift' ? 1 : 0);
      const chunkErrorCount = (prev?.chunkErrorCount ?? 0) + (params.kind === 'chunk' ? 1 : 0);
      const freezeCount = (prev?.freezeCount ?? 0) + (params.kind === 'freeze' ? 1 : 0);
      const sessionsCount = Math.max(1, (prev?.sessionsCount ?? 0) + 1);
      const penalty = crashCount * 4 + driftCount * 3 + chunkErrorCount * 5 + freezeCount * 2;
      const stabilityScore = Math.max(20, Math.min(100, 100 - penalty));

      return {
        id: prev?.id ?? randomUUID(),
        projectId: params.projectId,
        environment: params.environment,
        version: params.version,
        commitHash: params.commitHash ?? prev?.commitHash,
        deployedAt: prev?.deployedAt ?? new Date().toISOString(),
        sessionsCount,
        crashCount,
        driftCount,
        chunkErrorCount,
        freezeCount,
        p95LatencyMs: params.p95LatencyMs ?? prev?.p95LatencyMs ?? 0,
        stabilityScore,
      };
    };

    if (pool) {
      await ensurePulseSchema(pool);
      const existing = await pool.query(
        `SELECT * FROM public.pulse_releases
         WHERE project_id = $1 AND environment = $2 AND version = $3 LIMIT 1`,
        [params.projectId, params.environment, params.version],
      );
      const prev = existing.rows[0] ? mapReleaseRow(existing.rows[0]) : undefined;
      const next = computeNext(prev);

      if (prev) {
        await pool.query(
          `UPDATE public.pulse_releases
           SET commit_hash = COALESCE($2, commit_hash), sessions_count = $3, crash_count = $4,
               drift_count = $5, chunk_error_count = $6, freeze_count = $7, p95_latency_ms = $8,
               stability_score = $9
           WHERE id = $1`,
          [
            prev.id,
            next.commitHash ?? null,
            next.sessionsCount,
            next.crashCount,
            next.driftCount,
            next.chunkErrorCount,
            next.freezeCount,
            next.p95LatencyMs,
            next.stabilityScore,
          ],
        );
      } else {
        await pool.query(
          `INSERT INTO public.pulse_releases (
            id, project_id, environment, version, commit_hash, deployed_at, sessions_count,
            crash_count, drift_count, chunk_error_count, freeze_count, p95_latency_ms, stability_score
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            next.id,
            next.projectId,
            next.environment,
            next.version,
            next.commitHash ?? null,
            next.deployedAt,
            next.sessionsCount,
            next.crashCount,
            next.driftCount,
            next.chunkErrorCount,
            next.freezeCount,
            next.p95LatencyMs,
            next.stabilityScore,
          ],
        );
      }
      return next;
    }

    const idx = list.findIndex(
      (r) => r.environment === params.environment && r.version === params.version,
    );
    const next = computeNext(idx >= 0 ? list[idx] : undefined);
    if (idx >= 0) list[idx] = next;
    else this.releases.set(params.projectId, [next, ...list]);
    return next;
  }

  public async listReleases(projectId: string): Promise<ReleaseSnapshot[]> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_releases WHERE project_id = $1 ORDER BY deployed_at DESC LIMIT 20',
        [projectId],
      );
      return res.rows.map(mapReleaseRow);
    }

    return this.releases.get(projectId) ?? [];
  }

  public async saveReport(report: PulseReportRecord): Promise<PulseReportRecord> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      await pool.query(
        `INSERT INTO public.pulse_reports (
          id, project_id, title, category, tldr, markdown_body, html_body, share_token, is_public, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          report.id,
          report.projectId,
          report.title,
          report.category,
          report.tldr,
          report.markdownBody,
          report.htmlBody,
          report.shareToken ?? null,
          report.isPublic,
          report.createdAt,
        ],
      );
      return report;
    }

    const list = this.reports.get(report.projectId) ?? [];
    this.reports.set(report.projectId, [report, ...list]);
    return report;
  }

  public async listReports(projectId: string): Promise<PulseReportRecord[]> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_reports WHERE project_id = $1 ORDER BY created_at DESC LIMIT 25',
        [projectId],
      );
      return res.rows.map(mapReportRow);
    }

    return this.reports.get(projectId) ?? [];
  }

  public async getReportByShareToken(token: string): Promise<PulseReportRecord | null> {
    const pool = getPgPool();
    if (pool) {
      await ensurePulseSchema(pool);
      const res = await pool.query(
        'SELECT * FROM public.pulse_reports WHERE share_token = $1 AND is_public = true LIMIT 1',
        [token],
      );
      return res.rows[0] ? mapReportRow(res.rows[0]) : null;
    }

    for (const list of this.reports.values()) {
      const found = list.find((r) => r.shareToken === token && r.isPublic);
      if (found) return found;
    }
    return null;
  }
}

function mapProjectRow(row: Record<string, unknown>): PulseProject {
  return {
    id: row['id'] as string,
    userId: row['user_id'] as string,
    name: row['name'] as string,
    projectKey: row['project_key'] as string,
    repoPath: row['repo_path'] as string,
    defaultBranch: row['default_branch'] as string,
    createdAt: new Date(row['created_at'] as string).toISOString(),
    updatedAt: new Date(row['updated_at'] as string).toISOString(),
  };
}

function mapIncidentRow(row: Record<string, unknown>): PulseIncident {
  return {
    id: row['id'] as string,
    projectId: row['project_id'] as string,
    fingerprint: row['fingerprint'] as string,
    environment: row['environment'] as EnvironmentName,
    kind: row['kind'] as PulseIncident['kind'],
    owner: row['owner'] as PulseIncident['owner'],
    severity: row['severity'] as PulseIncident['severity'],
    status: row['status'] as PulseIncident['status'],
    title: row['title'] as string,
    message: row['message'] as string,
    stack: (row['stack'] as string | null) ?? undefined,
    route: row['route'] as string,
    viewport: row['viewport'] as string,
    latestRelease: row['latest_release'] as string,
    apiEndpoint: (row['api_endpoint'] as string | null) ?? undefined,
    apiMethod: (row['api_method'] as string | null) ?? undefined,
    httpStatus: row['http_status'] !== null ? Number(row['http_status']) : undefined,
    latencyMs: row['latency_ms'] !== null ? Number(row['latency_ms']) : undefined,
    correlationId: (row['correlation_id'] as string | null) ?? undefined,
    occurrences: Number(row['occurrences']),
    affectedSessions: Number(row['affected_sessions']),
    breadcrumbs: (row['breadcrumbs'] as PulseIncident['breadcrumbs']) ?? [],
    networkWaterfall: (row['network_waterfall'] as PulseIncident['networkWaterfall']) ?? [],
    matchedCommits: (row['matched_commits'] as PulseIncident['matchedCommits']) ?? [],
    rcaSummary: (row['rca_summary'] as string | null) ?? undefined,
    fixHint: (row['fix_hint'] as string | null) ?? undefined,
    shareToken: (row['share_token'] as string | null) ?? undefined,
    firstSeenAt: new Date(row['first_seen_at'] as string).toISOString(),
    lastSeenAt: new Date(row['last_seen_at'] as string).toISOString(),
  };
}

function mapContractRow(row: Record<string, unknown>): ApiContractRecord {
  return {
    id: row['id'] as string,
    projectId: row['project_id'] as string,
    environment: row['environment'] as EnvironmentName,
    method: row['method'] as string,
    pathPattern: row['path_pattern'] as string,
    consumerRoutes: (row['consumer_routes'] as string[]) ?? [],
    callCount: Number(row['call_count']),
    errorCount: Number(row['error_count']),
    p95LatencyMs: Number(row['p95_latency_ms']),
    avgLatencyMs: Number(row['avg_latency_ms']),
    latencySamples: (row['latency_samples'] as number[]) ?? [],
    status: row['status'] as ApiContractRecord['status'],
    baselineSchema: (row['baseline_schema'] as SchemaShapeMap) ?? {},
    latestSchema: (row['latest_schema'] as SchemaShapeMap) ?? {},
    driftFields: (row['drift_fields'] as ApiContractRecord['driftFields']) ?? [],
    lastSeenAt: new Date(row['last_seen_at'] as string).toISOString(),
  };
}

function mapScanRow(row: Record<string, unknown>): RepoScanSnapshot {
  return {
    id: row['id'] as string,
    projectId: row['project_id'] as string,
    repoPath: row['repo_path'] as string,
    branch: row['branch'] as string,
    commitHash: row['commit_hash'] as string,
    commitMessage: row['commit_message'] as string,
    scannedAt: new Date(row['scanned_at'] as string).toISOString(),
    summary: row['summary'] as RepoScanSnapshot['summary'],
    deployDiff: (row['deploy_diff'] as RepoScanSnapshot['deployDiff']) ?? undefined,
    architecture: row['architecture'] as RepoScanSnapshot['architecture'],
    patrol: row['patrol'] as RepoScanSnapshot['patrol'],
  };
}

function mapReleaseRow(row: Record<string, unknown>): ReleaseSnapshot {
  return {
    id: row['id'] as string,
    projectId: row['project_id'] as string,
    environment: row['environment'] as EnvironmentName,
    version: row['version'] as string,
    commitHash: (row['commit_hash'] as string | null) ?? undefined,
    deployedAt: new Date(row['deployed_at'] as string).toISOString(),
    sessionsCount: Number(row['sessions_count']),
    crashCount: Number(row['crash_count']),
    driftCount: Number(row['drift_count']),
    chunkErrorCount: Number(row['chunk_error_count']),
    freezeCount: Number(row['freeze_count']),
    p95LatencyMs: Number(row['p95_latency_ms']),
    stabilityScore: Number(row['stability_score']),
  };
}

function mapReportRow(row: Record<string, unknown>): PulseReportRecord {
  return {
    id: row['id'] as string,
    projectId: row['project_id'] as string,
    title: row['title'] as string,
    category: row['category'] as PulseReportRecord['category'],
    tldr: row['tldr'] as string,
    markdownBody: row['markdown_body'] as string,
    htmlBody: row['html_body'] as string,
    shareToken: (row['share_token'] as string | null) ?? undefined,
    isPublic: Boolean(row['is_public']),
    createdAt: new Date(row['created_at'] as string).toISOString(),
  };
}

export const pulseStore = new PulseStore();
