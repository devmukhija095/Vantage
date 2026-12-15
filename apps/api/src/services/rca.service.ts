import type { PulseIncident } from '@vantage/shared';

export interface RcaAnalysisResult {
  summary: string;
  fixHint: string;
}

/**
 * Deterministic root-cause analyzer combining fault ownership, HTTP contract proof,
 * stack frames, and matched frontend git commits without sending any proprietary data externally.
 */
export function buildDeterministicRca(incident: PulseIncident): RcaAnalysisResult {
  const topCommit = incident.matchedCommits[0];
  const commitNote = topCommit
    ? ` Closest recent commit: ${topCommit.hash} by ${topCommit.author} ("${topCommit.message}").`
    : '';
  const stackLineMatch = incident.stack?.match(/\b([A-Za-z0-9_.-]+\.(?:ts|js):\d+(?::\d+)?)/);
  const stackSite = stackLineMatch?.[1] ? ` at ${stackLineMatch[1]}` : '';

  if (incident.kind === 'schema_drift') {
    return {
      summary: `Silent HTTP 200 contract change on ${incident.apiMethod ?? 'GET'} ${incident.apiEndpoint ?? incident.route}: ${incident.message}.`,
      fixHint: `Share this field diff with Backend or click "Approve New Baseline" if intentional, and guard optional property access on ${incident.route}.`,
    };
  }

  if (incident.owner === 'backend_api') {
    return {
      summary: `Confirmed Backend API failure on ${incident.apiMethod ?? 'HTTP'} ${incident.apiEndpoint ?? incident.route} (HTTP ${incident.httpStatus ?? 500}, ${incident.latencyMs ?? 0}ms) triggered from ${incident.route}.`,
      fixHint: `Escalate endpoint, HTTP ${incident.httpStatus ?? 500}, and Correlation-ID (${incident.correlationId ?? 'n/a'}) to Backend team; keep retry/fallback UI clean on ${incident.route}.`,
    };
  }

  if (incident.kind === 'chunk_error') {
    return {
      summary: `Lazy-loaded chunk failure on ${incident.route} after deployment (stale browser tab requested an older chunk hash).${commitNote}`,
      fixHint:
        'Detect ChunkLoadError once inside ErrorHandler to trigger a controlled reload and set Cache-Control: no-store on index.html.',
    };
  }

  if (incident.kind === 'ui_freeze' || incident.kind === 'rage_click') {
    return {
      summary: `Main-thread UI stall or repeated clicks on ${incident.route} at ${incident.viewport}.${commitNote}`,
      fixHint:
        'Lock action CTA while in-flight API calls run and offload synchronous formatting/table work out of change detection.',
    };
  }

  return {
    summary: `Unhandled frontend exception${stackSite} on ${incident.route}: ${incident.title}.${commitNote}`,
    fixHint: topCommit?.files[0]
      ? `Inspect ${topCommit.files[0]} and add null-safe guards around the failing property access.`
      : `Add null/undefined guards around the failing handler${stackSite || ` on ${incident.route}`}.`,
  };
}
