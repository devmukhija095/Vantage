import { env } from '../../config/env.js';

export interface RawJobListing {
  externalId: string;
  title: string;
  company: string;
  source: string;
  applyUrl: string;
  location?: string;
  compensation?: string;
  description: string;
  postedAt?: string;
}

/**
 * Fetches structured job listings from Adzuna when configured, or RemoteOK public JSON feed
 * as a zero-key remote developer fallback for Feature #1.
 */
export async function fetchJobListings(keywords: string[], limit = 15): Promise<RawJobListing[]> {
  if (env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY) {
    const query = encodeURIComponent(keywords.slice(0, 4).join(' '));
    const url =
      `https://api.adzuna.com/v1/api/jobs/${env.ADZUNA_COUNTRY}/search/1` +
      `?app_id=${encodeURIComponent(env.ADZUNA_APP_ID)}` +
      `&app_key=${encodeURIComponent(env.ADZUNA_APP_KEY)}` +
      `&results_per_page=${limit}&what=${query}`;

    const res = await fetch(url);
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          id: string;
          title: string;
          company?: { display_name?: string };
          location?: { display_name?: string };
          redirect_url: string;
          salary_min?: number;
          salary_max?: number;
          description: string;
          created?: string;
        }>;
      };

      return (data.results ?? []).map((item) => ({
        externalId: String(item.id),
        title: item.title,
        company: item.company?.display_name ?? 'Unknown Company',
        source: 'Adzuna',
        applyUrl: item.redirect_url,
        location: item.location?.display_name,
        compensation:
          item.salary_min && item.salary_max
            ? `${Math.round(item.salary_min)} - ${Math.round(item.salary_max)}`
            : undefined,
        description: item.description,
        postedAt: item.created,
      }));
    }
  }

  // Fallback: public RemoteOK API (no key required)
  const res = await fetch('https://remoteok.com/api', {
    headers: { 'User-Agent': 'Vantage-Job-Hunter' },
  });
  if (!res.ok) return [];

  const raw = (await res.json()) as Array<{
    id?: string;
    position?: string;
    company?: string;
    location?: string;
    url?: string;
    tags?: string[];
    description?: string;
    date?: string;
  }>;

  const lowerKeywords = keywords.map((k) => k.toLowerCase());
  return raw
    .filter((item) => item.position && item.url)
    .filter((item) => {
      const haystack = `${item.position} ${(item.tags ?? []).join(' ')} ${item.description ?? ''}`.toLowerCase();
      return lowerKeywords.some((kw) => haystack.includes(kw));
    })
    .slice(0, limit)
    .map((item) => ({
      externalId: String(item.id ?? item.url),
      title: item.position ?? 'Developer Role',
      company: item.company ?? 'Remote Company',
      source: 'RemoteOK',
      applyUrl: item.url ?? 'https://remoteok.com',
      location: item.location || 'Remote',
      description: (item.description ?? '').slice(0, 1200),
      postedAt: item.date,
    }));
}
