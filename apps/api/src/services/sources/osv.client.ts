export interface OsvVulnerability {
  id: string;
  summary: string;
  severity: 'critical' | 'high' | 'medium' | 'info';
  referenceUrl: string;
  publishedAt?: string;
}

/**
 * Queries Google's free OSV.dev vulnerability database for known CVEs in synced dependencies (#10).
 */
export async function queryOsvVulnerabilities(params: {
  packageName: string;
  version: string;
  ecosystem: 'npm' | 'pypi';
}): Promise<OsvVulnerability[]> {
  const osvEcosystem = params.ecosystem === 'npm' ? 'npm' : 'PyPI';
  const res = await fetch('https://api.osv.dev/v1/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(3500),
    body: JSON.stringify({
      version: params.version,
      package: {
        name: params.packageName,
        ecosystem: osvEcosystem,
      },
    }),
  });

  if (!res.ok) {
    return [];
  }

  const data = (await res.json()) as {
    vulns?: Array<{
      id: string;
      summary?: string;
      details?: string;
      published?: string;
      database_specific?: { severity?: string };
      references?: Array<{ url?: string }>;
    }>;
  };

  return (data.vulns ?? []).map((v) => ({
    id: v.id,
    summary: v.summary || v.details?.slice(0, 240) || `Security advisory ${v.id}`,
    severity: mapSeverity(v.database_specific?.severity),
    referenceUrl: v.references?.[0]?.url || `https://osv.dev/vulnerability/${v.id}`,
    publishedAt: v.published,
  }));
}

function mapSeverity(raw?: string): OsvVulnerability['severity'] {
  const norm = raw?.toUpperCase();
  if (norm === 'CRITICAL') return 'critical';
  if (norm === 'HIGH') return 'high';
  if (norm === 'MODERATE' || norm === 'MEDIUM') return 'medium';
  return 'info';
}
