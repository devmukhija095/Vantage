import { tavily } from '@tavily/core';
import type { Citation } from '@vantage/shared';
import { env } from '../../config/env.js';

export interface SearchHit {
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
}

/**
 * Searches live web documentation, release notes, and engineering sources via Tavily.
 */
export async function searchWebWithTavily(query: string, maxResults = 5): Promise<SearchHit[]> {
  if (!env.TAVILY_API_KEY) {
    return [];
  }
  const client = tavily({ apiKey: env.TAVILY_API_KEY });
  const response = await client.search(query, {
    searchDepth: 'advanced',
    maxResults,
    includeAnswer: false,
  });

  return (response.results ?? []).map((item) => ({
    title: item.title,
    url: item.url,
    content: item.content,
    publishedDate: item.publishedDate,
  }));
}

export function hitsToCitations(hits: SearchHit[]): Citation[] {
  return hits.map((hit) => ({
    title: hit.title,
    url: hit.url,
    source: safeHost(hit.url),
    publishedAt: hit.publishedDate,
  }));
}

function safeHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}
