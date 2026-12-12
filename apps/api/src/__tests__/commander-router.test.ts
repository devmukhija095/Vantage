import { describe, expect, it } from 'vitest';
import { commanderAgent } from '../agents/commander.agent.js';

describe('CommanderAgent intent classification', () => {
  it('routes job, stack alert, research, email, and fast Q&A intents accurately', () => {
    expect(commanderAgent.classifyIntent('Find matching Angular jobs for me')).toBe('job_hunter');
    expect(commanderAgent.classifyIntent('Check my package.json for CVE breaking changes')).toBe('stack_alert');
    expect(commanderAgent.classifyIntent('Research WebRTC architectures in the background')).toBe('bg_research');
    expect(commanderAgent.classifyIntent('Make a report and email it to me')).toBe('make_report_email');
    expect(commanderAgent.classifyIntent('Give me the latest updates in my tech')).toBe('tech_radar');
    expect(commanderAgent.classifyIntent('Explain Angular signals vs RxJS')).toBe('qa_fast');
    expect(commanderAgent.classifyIntent('Explain section 2 deeper', true)).toBe('vault_followup');
  });
});
