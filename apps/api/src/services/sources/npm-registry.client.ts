export interface NpmPackageSnapshot {
  packageName: string;
  latestVersion: string;
  deprecatedMessage?: string;
  repositoryUrl?: string;
  publishedAt?: string;
}

/**
 * Checks the official npm registry (free, zero API key) for latest versions & deprecations (#10).
 */
export async function fetchNpmPackageSnapshot(
  packageName: string,
): Promise<NpmPackageSnapshot | null> {
  const encoded = encodeURIComponent(packageName);
  const res = await fetch(`https://registry.npmjs.org/${encoded}`, {
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
  });
  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as {
    'dist-tags'?: { latest?: string };
    versions?: Record<string, { deprecated?: string }>;
    time?: Record<string, string>;
    repository?: { url?: string };
  };

  const latest = data['dist-tags']?.latest;
  if (!latest) return null;

  return {
    packageName,
    latestVersion: latest,
    deprecatedMessage: data.versions?.[latest]?.deprecated,
    repositoryUrl: data.repository?.url,
    publishedAt: data.time?.[latest],
  };
}
