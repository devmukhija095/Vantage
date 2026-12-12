import type { IntentType } from '@vantage/shared';
import { sanitizeForVoice } from '../services/voice-sanitizer.js';

/**
 * Commander Agent: fast real-time voice/text router and speech output sanitizer.
 */
export class CommanderAgent {
  public classifyIntent(transcript: string, hasReportContext = false): IntentType {
    const text = transcript.toLowerCase();

    if (hasReportContext && !/\b(email|send|mail)\b/.test(text)) {
      return 'vault_followup';
    }
    if (/\b(job|jobs|freelance|opening|hiring|apply|lead|leads)\b/.test(text)) {
      return 'job_hunter';
    }
    if (/\b(breaking|cve|security|vulnerability|package\.json|dependency|outdated|deprecated)\b/.test(text)) {
      return 'stack_alert';
    }
    if (/\b(email|mail|send me details|make a report|send report)\b/.test(text)) {
      return 'make_report_email';
    }
    if (/\b(background|deep research|research all|investigate)\b/.test(text)) {
      return 'bg_research';
    }
    if (/\b(new things|latest|updates|what'?s new|radar|release)\b/.test(text)) {
      return 'tech_radar';
    }
    return 'qa_fast';
  }

  public toSpokenReply(screenMarkdown: string): string {
    return sanitizeForVoice(screenMarkdown);
  }
}

export const commanderAgent = new CommanderAgent();
