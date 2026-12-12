import { env } from '../../config/env.js';

export interface GithubReleaseInfo {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  body: string;
  prerelease: boolean;
}

/**
 * Fetches recent official releases from a GitHub repository (`owner/repo`) for Feature #10.
 */
export async function fetchGithubReleases(
  ownerRepo: string,
  limit = 5,
): Promise<GithubReleaseInfo[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Vantage-Stack-Monitor',
  };
  if (env.GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${env.GITHUB_TOKEN}`;
  }

  const res = await fetch(
    `https://api.github.com/repos/${ownerRepo}/releases?per_page=${limit}`,
    { headers },
  );
  if (!res.ok) {
    return [];
  }

  const raw = (await res.json()) as Array<{
    tag_name: string;
    name: string | null;
    published_at: string;
    html_url: string;
    body: string | null;
    prerelease: boolean;
  }>;

  return raw.map((r) => ({
    tagName: r.tag_name,
    name: r.name || r.tag_name,
    publishedAt: r.published_at,
    htmlUrl: r.html_url,
    body: r.body ?? '',
    prerelease: r.prerelease,
  }));
}
