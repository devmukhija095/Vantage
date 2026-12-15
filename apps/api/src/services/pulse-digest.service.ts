import { randomUUID } from 'node:crypto';
import type {
  ApiContractRecord,
  PulseIncident,
  PulseProject,
  PulseReportRecord,
  RepoScanSnapshot,
} from '@vantage/shared';

/**
 * Generates a structured, shareable Release & Telemetry Brief (Markdown + Light HTML)
 * saved internally in Graviton Pulse with a read-only /share/:token link.
 */
export function buildReleaseDigestReport(params: {
  project: PulseProject;
  incidents: PulseIncident[];
  contracts: ApiContractRecord[];
  latestScan: RepoScanSnapshot | null;
}): PulseReportRecord {
  const openIncidents = params.incidents.filter((i) => i.status === 'open');
  const feCount = openIncidents.filter((i) => i.owner === 'frontend').length;
  const beCount = openIncidents.filter((i) => i.owner === 'backend_api').length;
  const drifted = params.contracts.filter((c) => c.status === 'drifted' || c.status === 'failing');
  const slow = params.contracts.filter((c) => c.status === 'slow');
  const scanSummary = params.latestScan?.summary;

  const tldr = `${params.project.name}: ${feCount} Frontend / ${beCount} Backend open incidents, ${drifted.length} API contract drifts, ${scanSummary ? `Repo Health ${scanSummary.healthScore}/100 (${scanSummary.rxjsLeakCount} RxJS leaks, ${scanSummary.unprotectedRoutes} guard gaps)` : 'no repo scan yet'}.`;

  const markdownLines = [
    `# ${params.project.name} — Engineering Pulse Brief`,
    '',
    `> ${tldr}`,
    '',
    '## 1. Open Incidents (Frontend vs Backend API)',
    ...openIncidents
      .slice(0, 8)
      .map(
        (i) =>
          `- **[${i.owner.toUpperCase()} | ${i.severity.toUpperCase()}]** ${i.title} on \`${i.route}\` (${i.occurrences}x, release \`${i.latestRelease}\`)`,
      ),
    openIncidents.length === 0 ? '- Zero open incidents recorded.' : '',
    '',
    '## 2. Silent HTTP 200 Drift & Slow APIs',
    ...drifted
      .slice(0, 8)
      .map(
        (c) =>
          `- **${c.method} ${c.pathPattern}** (${c.status.toUpperCase()}, P95 ${c.p95LatencyMs}ms): ${c.driftFields.map((d) => `${d.path}: ${d.expected} -> ${d.observed}`).join('; ') || `${c.errorCount} failed calls`}`,
      ),
    ...slow.slice(0, 5).map((c) => `- **SLOW ${c.method} ${c.pathPattern}** — P95 ${c.p95LatencyMs}ms`),
    drifted.length + slow.length === 0 ? '- All observed endpoints match baseline schema & speed.' : '',
    '',
    '## 3. Architecture & Code Patrol Summary',
    scanSummary
      ? `- Health Score: **${scanSummary.healthScore}/100** | Routes: **${scanSummary.totalRoutes}** (${scanSummary.unprotectedRoutes} without guards) | RxJS Leaks: **${scanSummary.rxjsLeakCount}** | Reachable CVEs: **${scanSummary.reachableCveCount}** | Single-Owner Files: **${scanSummary.singleOwnerFilesCount}**`
      : '- Run an AST scan in Architecture Map to populate code patrol metrics.',
  ].filter(Boolean);

  const htmlBody = `<div style="font-family: Inter, sans-serif; color:#0f172a;"><h2>${escapeHtml(params.project.name)}</h2><p>${escapeHtml(tldr)}</p></div>`;

  return {
    id: randomUUID(),
    projectId: params.project.id,
    title: `${params.project.name} Release Brief`,
    category: 'release_digest',
    tldr,
    markdownBody: markdownLines.join('\n'),
    htmlBody,
    shareToken: randomUUID().slice(0, 12),
    isPublic: true,
    createdAt: new Date().toISOString(),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
