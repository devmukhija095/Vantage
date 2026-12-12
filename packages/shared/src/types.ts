export type AgentRole = 'commander' | 'mentor' | 'scout' | 'analyst' | 'publisher';

export type IntentType =
  | 'qa_fast'
  | 'tech_radar'
  | 'bg_research'
  | 'job_hunter'
  | 'stack_alert'
  | 'make_report_email'
  | 'vault_followup';

export type SkillLevel = 'beginner' | 'intermediate' | 'senior';

export type RolePack = 'developer' | 'founder' | 'student';

export type DigestSchedule = 'daily' | 'weekly' | 'off';

export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type InputMode = 'voice' | 'text';

export interface Citation {
  title: string;
  url: string;
  source: string;
  publishedAt?: string;
}

export interface StackDependency {
  packageName: string;
  currentVersion: string;
  ecosystem: 'npm' | 'pypi' | 'github' | 'custom';
  source: 'package_json' | 'requirements_txt' | 'github_repo' | 'manual';
}

export interface UserProfile {
  id: string;
  email: string;
  emailVerified: boolean;
  fullName?: string;
  skillLevel: SkillLevel;
  rolePack: RolePack;
  techStack: string[];
  digestSchedule: DigestSchedule;
  onboardingCompleted: boolean;
}

export type ActionCard =
  | {
      id: string;
      type: 'code_card';
      title: string;
      language: string;
      code: string;
      takeaway: string;
      citations: Citation[];
    }
  | {
      id: string;
      type: 'comparison_card';
      title: string;
      columns: string[];
      rows: string[][];
      recommendation: string;
      citations: Citation[];
    }
  | {
      id: string;
      type: 'source_card';
      title: string;
      summary: string;
      citations: Citation[];
    }
  | {
      id: string;
      type: 'email_preview_card';
      reportId?: string;
      recipientEmail: string;
      subject: string;
      tldr: string;
      status: 'pending_confirmation' | 'sending' | 'sent' | 'failed';
      errorMessage?: string;
    }
  | {
      id: string;
      type: 'job_lead_card';
      leads: JobLead[];
    }
  | {
      id: string;
      type: 'stack_alert_card';
      alerts: StackAlert[];
    };

export interface CommandRequest {
  conversationId?: string;
  userId: string;
  inputMode: InputMode;
  transcript: string;
  editedFromTranscript?: string;
  reportContextId?: string;
}

export interface CommandResponse {
  conversationId: string;
  turnId: string;
  intent: IntentType;
  agentsUsed: AgentRole[];
  spokenSummary: string;
  screenText: string;
  actionCards: ActionCard[];
  queuedJob?: ResearchJob;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type BackgroundJobType = 'bg_research' | 'tech_radar' | 'job_hunter' | 'stack_alert';

export interface JobProgressStep {
  agent: AgentRole;
  label: string;
  status: 'pending' | 'active' | 'done' | 'failed';
  timestamp: string;
}

export interface ResearchJob {
  id: string;
  userId: string;
  jobType: BackgroundJobType;
  query: string;
  status: JobStatus;
  activeAgent?: AgentRole;
  currentStep?: string;
  progressSteps: JobProgressStep[];
  resultReportId?: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface ReportVaultItem {
  id: string;
  userId: string;
  title: string;
  category: 'research' | 'tech_radar' | 'job_digest' | 'stack_alert';
  tldr: string;
  markdownBody: string;
  htmlBody: string;
  citations: Citation[];
  agentsUsed: AgentRole[];
  shareToken?: string;
  isPublic: boolean;
  createdAt: string;
}

export interface DraftedAnswer {
  question: string;
  answer: string;
}

export interface JobLead {
  id: string;
  userId: string;
  title: string;
  company: string;
  source: string;
  applyUrl: string;
  location?: string;
  compensation?: string;
  matchScore: number;
  matchReason: string;
  draftedAnswers: DraftedAnswer[];
  status: 'new' | 'saved' | 'applied' | 'dismissed';
  createdAt: string;
}

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'info';

export interface StackAlert {
  id: string;
  userId: string;
  packageName: string;
  currentVersion: string;
  latestVersion: string;
  severity: AlertSeverity;
  isBreaking: boolean;
  isCve: boolean;
  cveId?: string;
  summary: string;
  impactReason: string;
  migrationSnippet?: string;
  sourceUrl: string;
  publishedAt?: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface EmailDeliveryLog {
  id: string;
  userId: string;
  reportId?: string;
  recipientEmail: string;
  subject: string;
  status: 'queued' | 'sent' | 'failed' | 'bounced';
  errorMessage?: string;
  createdAt: string;
  sentAt?: string;
}

export type MissionControlEvent =
  | {
      type: 'job_progress';
      job: ResearchJob;
    }
  | {
      type: 'agent_activity';
      agent: AgentRole;
      message: string;
      timestamp: string;
    }
  | {
      type: 'report_ready';
      report: Pick<ReportVaultItem, 'id' | 'title' | 'category' | 'tldr' | 'createdAt'>;
    }
  | {
      type: 'email_status';
      log: EmailDeliveryLog;
    };
