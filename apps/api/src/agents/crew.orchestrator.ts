import { randomUUID } from 'node:crypto';
import type {
  ActionCard,
  BackgroundJobType,
  CommandRequest,
  CommandResponse,
  ResearchJob,
} from '@vantage/shared';
import { store } from '../db/store.js';
import { buildJobDedupeHash, jobTracker } from '../queue/job-tracker.js';
import { rateLimiter } from '../services/rate-limiter.js';
import { analystAgent } from './analyst.agent.js';
import { commanderAgent } from './commander.agent.js';
import { mentorAgent } from './mentor.agent.js';
import { publisherAgent } from './publisher.agent.js';
import { scoutAgent } from './scout.agent.js';

export type EnqueueJobFn = (job: {
  jobId: string;
  userId: string;
  jobType: BackgroundJobType;
  query: string;
}) => Promise<void>;

/**
 * Coordinates Commander, Mentor, Scout, Analyst, and Publisher cleanly.
 */
export class CrewOrchestrator {
  public async handleCommand(
    req: CommandRequest,
    enqueueJob: EnqueueJobFn,
  ): Promise<CommandResponse> {
    const profile = store.getOrCreateProfile(req.userId);
    const conversationId = req.conversationId ?? randomUUID();
    const turnId = randomUUID();
    const intent = commanderAgent.classifyIntent(req.transcript, Boolean(req.reportContextId));

    // Fast Path: Q&A or Vault Report Follow-up
    if (intent === 'qa_fast' || intent === 'vault_followup') {
      const reportContext = req.reportContextId
        ? store.getReport(req.reportContextId)?.markdownBody
        : undefined;
      const answer = await mentorAgent.answerFast(req.transcript, profile, reportContext);
      return {
        conversationId,
        turnId,
        intent,
        agentsUsed: ['commander', 'mentor'],
        spokenSummary: commanderAgent.toSpokenReply(answer.screenText),
        screenText: answer.screenText,
        actionCards: answer.actionCards,
      };
    }

    // Email Preview Card Path (1-line confirmation before Resend delivery)
    if (intent === 'make_report_email') {
      const latestReport = store.listReports(req.userId)[0];
      const subject = latestReport
        ? latestReport.title
        : `Vantage Report: ${req.transcript.slice(0, 60)}`;
      const tldr = latestReport
        ? latestReport.tldr
        : 'Confirm to generate and email this report to your inbox.';

      const previewCard: ActionCard = {
        id: randomUUID(),
        type: 'email_preview_card',
        reportId: latestReport?.id,
        recipientEmail: profile.email,
        subject,
        tldr,
        status: 'pending_confirmation',
      };

      const screenText = `Prepared an email preview to **${profile.email}**. Confirm on screen or say "Send it" to deliver.`;
      return {
        conversationId,
        turnId,
        intent,
        agentsUsed: ['commander', 'publisher'],
        spokenSummary: commanderAgent.toSpokenReply(screenText),
        screenText,
        actionCards: [previewCard],
      };
    }

    // Background Crew Path: bg_research, tech_radar, job_hunter (#1), stack_alert (#10)
    const jobType: BackgroundJobType = intent;
    const dedupeHash = buildJobDedupeHash(req.userId, jobType, req.transcript);
    const existingDuplicate = jobTracker.findActiveDuplicate(req.userId, dedupeHash);
    if (existingDuplicate) {
      const screenText = `A matching ${jobType.replace('_', ' ')} task is already running in Mission Control.`;
      return {
        conversationId,
        turnId,
        intent,
        agentsUsed: ['commander'],
        spokenSummary: screenText,
        screenText,
        actionCards: [],
        queuedJob: existingDuplicate,
      };
    }

    const quota = rateLimiter.checkAndIncrement(req.userId, 'research_job');
    if (!quota.allowed) {
      const screenText = `Daily background job limit (${quota.limit}) reached for today.`;
      return {
        conversationId,
        turnId,
        intent,
        agentsUsed: ['commander'],
        spokenSummary: screenText,
        screenText,
        actionCards: [],
      };
    }

    const job = jobTracker.create({
      id: randomUUID(),
      userId: req.userId,
      jobType,
      query: req.transcript,
    });

    await enqueueJob({
      jobId: job.id,
      userId: req.userId,
      jobType,
      query: req.transcript,
    });

    const screenText = `Started background ${jobType.replace('_', ' ')} job. Track live agent progress in Mission Control while we keep talking.`;
    return {
      conversationId,
      turnId,
      intent,
      agentsUsed: ['commander', 'scout', 'analyst'],
      spokenSummary: screenText,
      screenText,
      actionCards: [],
      queuedJob: job,
    };
  }

  public async executeBackgroundJob(params: {
    jobId: string;
    userId: string;
    jobType: BackgroundJobType;
    query: string;
  }): Promise<ResearchJob | undefined> {
    const profile = store.getOrCreateProfile(params.userId);

    try {
      if (params.jobType === 'job_hunter') {
        jobTracker.updateStep(params.jobId, 'scout', 'Scanning matching job & freelance feeds');
        const leads = await scoutAgent.scanJobLeads(profile);
        store.saveJobLeads(params.userId, leads);

        jobTracker.updateStep(params.jobId, 'analyst', 'Scoring matches & drafting screening answers');
        const markdownBody =
          leads.length > 0
            ? leads
                .map(
                  (l, idx) =>
                    `### ${idx + 1}. ${l.title} — ${l.company} (${l.matchScore}% match)\n- **Source:** ${l.source}\n- **Why:** ${l.matchReason}\n- **Apply:** ${l.applyUrl}`,
                )
                .join('\n\n')
            : 'No matching listings returned right now.';

        const report = publisherAgent.saveToVault({
          userId: params.userId,
          title: `Top Job Matches (${profile.techStack.slice(0, 3).join(', ')})`,
          category: 'job_digest',
          tldr: `Found ${leads.length} matching opportunities with pre-drafted answers.`,
          markdownBody,
          citations: leads.map((l) => ({ title: `${l.title} @ ${l.company}`, url: l.applyUrl, source: l.source })),
          agentsUsed: ['scout', 'analyst', 'publisher'],
        });

        return jobTracker.complete(params.jobId, report.id);
      }

      if (params.jobType === 'stack_alert') {
        jobTracker.updateStep(params.jobId, 'scout', 'Checking npm Registry & OSV.dev CVEs');
        const deps = store.getStackDependencies(params.userId);
        const alerts = await scoutAgent.scanStackAlerts(params.userId, deps);
        store.saveStackAlerts(params.userId, alerts);

        jobTracker.updateStep(params.jobId, 'analyst', 'Filtering zero-noise breaking changes');
        const markdownBody =
          alerts.length > 0
            ? alerts
                .map(
                  (a) =>
                    `- **${a.packageName}** (${a.currentVersion} → ${a.latestVersion}) [${a.severity.toUpperCase()}]: ${a.summary} (${a.sourceUrl})`,
                )
                .join('\n')
            : 'All synced dependencies look clean—zero breaking major upgrades or known CVEs detected.';

        const report = publisherAgent.saveToVault({
          userId: params.userId,
          title: 'Zero-Noise Stack Security & Upgrade Check',
          category: 'stack_alert',
          tldr: `${alerts.length} actionable stack alerts found across ${deps.length} dependencies.`,
          markdownBody,
          citations: alerts.map((a) => ({ title: a.packageName, url: a.sourceUrl, source: a.isCve ? 'OSV.dev' : 'npm' })),
          agentsUsed: ['scout', 'analyst', 'publisher'],
        });

        return jobTracker.complete(params.jobId, report.id);
      }

      // Default: bg_research or tech_radar
      jobTracker.updateStep(params.jobId, 'scout', 'Gathering live official sources & release notes');
      const hits = await scoutAgent.gatherSources(params.query, profile);

      jobTracker.updateStep(params.jobId, 'analyst', 'Synthesizing & verifying dated citations');
      const analyzed = await analystAgent.synthesize(params.query, hits, profile);

      jobTracker.updateStep(params.jobId, 'publisher', 'Formatting report & archiving in Vault');
      const report = publisherAgent.saveToVault({
        userId: params.userId,
        title: analyzed.title,
        category: params.jobType === 'tech_radar' ? 'tech_radar' : 'research',
        tldr: analyzed.tldr,
        markdownBody: analyzed.markdownBody,
        citations: analyzed.citations,
        agentsUsed: ['scout', 'analyst', 'publisher'],
      });

      return jobTracker.complete(params.jobId, report.id);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Background crew execution failed';
      return jobTracker.fail(params.jobId, msg);
    }
  }
}

export const crewOrchestrator = new CrewOrchestrator();
