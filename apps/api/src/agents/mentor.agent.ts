import { randomUUID } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { ActionCard, UserProfile } from '@vantage/shared';
import { env } from '../config/env.js';

export interface MentorAnswer {
  screenText: string;
  actionCards: ActionCard[];
}

/**
 * Mentor Agent: stack-aware fast technical Q&A + visual Code/Comparison Action Cards.
 */
export class MentorAgent {
  public async answerFast(
    question: string,
    profile: UserProfile,
    reportContext?: string,
  ): Promise<MentorAnswer> {
    if (!env.GEMINI_API_KEY) {
      return {
        screenText:
          `[Scaffold Ready] Connect GEMINI_API_KEY in .env to enable live Mentor responses for "${question}" ` +
          `tailored to your ${profile.skillLevel} profile (${profile.techStack.join(', ')}).`,
        actionCards: [
          {
            id: randomUUID(),
            type: 'source_card',
            title: `Stack Profile Active (${profile.skillLevel})`,
            summary: `Ready to tailor explanations to ${profile.techStack.join(', ')}.`,
            citations: [],
          },
        ],
      };
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const systemPrompt =
      `You are Vantage Mentor, a concise senior software engineer. ` +
      `User skill level: ${profile.skillLevel}. Tech stack: ${profile.techStack.join(', ')}. ` +
      `Give a crisp, practical answer under 140 words with concrete engineering clarity.` +
      (reportContext ? `\n\nSaved Report Context:\n${reportContext.slice(0, 6000)}` : '');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `${systemPrompt}\n\nQuestion: ${question}`,
    });

    const text = response.text?.trim() || 'I could not generate a response right now.';
    return {
      screenText: text,
      actionCards: [],
    };
  }
}

export const mentorAgent = new MentorAgent();
