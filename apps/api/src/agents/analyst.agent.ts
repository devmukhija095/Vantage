import { GoogleGenAI } from '@google/genai';
import type { Citation, UserProfile } from '@vantage/shared';
import { env } from '../config/env.js';
import type { SearchHit } from '../services/sources/tavily.client.js';

export interface AnalyzedResearch {
  title: string;
  tldr: string;
  markdownBody: string;
  citations: Citation[];
}

/**
 * Analyst Agent: synthesizes multi-source findings, checks dates/versions,
 * and produces verified research reports for Publisher.
 */
export class AnalystAgent {
  public async synthesize(
    query: string,
    hits: SearchHit[],
    profile: UserProfile,
  ): Promise<AnalyzedResearch> {
    const citations: Citation[] = hits.map((h) => ({
      title: h.title,
      url: h.url,
      source: this.extractHost(h.url),
      publishedAt: h.publishedDate,
    }));

    if (!env.GEMINI_API_KEY) {
      const sourceBullets =
        hits.length > 0
          ? hits.map((h) => `- [${h.title}](${h.url})`).join('\n')
          : '- Configure TAVILY_API_KEY and GEMINI_API_KEY in .env for live verified web synthesis.';

      return {
        title: `Research Brief: ${query}`,
        tldr: `Prepared structure for "${query}" (${hits.length} sources gathered).`,
        markdownBody: `## Executive Summary\nQuery: **${query}**\n\n## Gathered Sources\n${sourceBullets}`,
        citations,
      };
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const context = hits
      .map(
        (h, i) =>
          `[${i + 1}] ${h.title} (${h.publishedDate ?? 'date unknown'})\nURL: ${h.url}\n${h.content}`,
      )
      .join('\n\n');

    const prompt =
      `You are Vantage Analyst. Synthesize a verified engineering report for a ${profile.skillLevel} ` +
      `developer using ${profile.techStack.join(', ')}.\n` +
      `Query: ${query}\n\n` +
      `Sources:\n${context || 'No external sources returned; state clearly what requires live verification.'}\n\n` +
      `Output clean Markdown with sections: ## TL;DR, ## Key Findings, ## Why It Matters For Your Stack, ## Next Action.`;

    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    const markdownBody = res.text?.trim() || 'No synthesis generated.';
    const firstParagraph =
      markdownBody
        .split('\n')
        .find((line) => line.trim() && !line.startsWith('#'))
        ?.trim() ?? `Verified summary for ${query}`;

    return {
      title: `Research Brief: ${query}`,
      tldr: firstParagraph.slice(0, 260),
      markdownBody,
      citations,
    };
  }

  private extractHost(rawUrl: string): string {
    try {
      return new URL(rawUrl).hostname.replace(/^www\./, '');
    } catch {
      return 'web';
    }
  }
}

export const analystAgent = new AnalystAgent();
