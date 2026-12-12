import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import type {
  ActionCard,
  JobLead,
  ResearchJob,
  StackAlert,
  UserProfile,
} from '@vantage/shared';
import { VantageApiService } from '../../core/services/vantage-api.service';
import { VoiceSessionService } from '../../core/services/voice-session.service';

interface TurnView {
  id: string;
  userText: string;
  screenText: string;
  agentsUsed: string[];
  actionCards: ActionCard[];
}

@Component({
  selector: 'app-mission-control',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      <!-- Left/Center: Voice Orb, Action Cards & Command Bar -->
      <section class="lg:col-span-7 flex flex-col gap-4 min-w-0">
        <!-- Stack Chips & Mic Controls Strip -->
        <div class="rounded-xl border border-slate-800 bg-[#111827] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-1.5">
            @for (tech of profile()?.techStack ?? []; track tech) {
              <span class="px-2.5 py-0.5 rounded-full text-xs bg-sky-500/15 text-sky-300 border border-sky-500/30">
                {{ tech }}
              </span>
            }
            <span class="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-300 uppercase">
              {{ profile()?.skillLevel ?? 'intermediate' }}
            </span>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="voice.toggleMode()"
              class="px-2.5 py-1 rounded-lg text-xs border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700 transition"
            >
              Mode: {{ voice.mode() === 'push_to_talk' ? 'Push-to-Talk' : 'Hands-Free' }}
            </button>
            @if (voice.voiceState() === 'speaking') {
              <button
                type="button"
                (click)="voice.stopSpeaking()"
                class="px-2.5 py-1 rounded-lg text-xs bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30 transition"
              >
                Stop Speaking
              </button>
            }
          </div>
        </div>

        <!-- Mic Permission / Error Banner -->
        @if (voice.micError()) {
          <div class="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
            <span>{{ voice.micError() }}</span>
            <button
              type="button"
              (click)="voice.micError.set(null)"
              class="text-amber-300 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        }

        <!-- Report Follow-Up Banner (Talk to Vault) -->
        @if (activeReportContextId()) {
          <div class="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200 flex items-center justify-between">
            <span>Talking with context from saved report: <strong>{{ activeReportTitle() }}</strong></span>
            <button
              type="button"
              (click)="clearReportContext()"
              class="text-sky-300 hover:underline"
            >
              Clear Context
            </button>
          </div>
        }

        <!-- Voice Orb & Starter Prompt Chips -->
        <div class="rounded-2xl border border-slate-800 bg-[#111827] p-6 flex flex-col items-center text-center gap-4">
          <div
            class="h-24 w-24 rounded-full flex items-center justify-center border-2 transition-all duration-300"
            [class]="orbClass()"
          >
            <span class="text-xs font-semibold uppercase tracking-widest">{{ voice.voiceState() }}</span>
          </div>

          @if (voice.liveTranscript()) {
            <div class="w-full max-w-xl rounded-xl border border-slate-700 bg-[#090d16] p-3 text-left">
              <div class="text-[11px] text-slate-400 mb-1">Editable Transcript (fix STT terms if needed)</div>
              <div class="flex gap-2">
                <input
                  type="text"
                  [(ngModel)]="editableTranscript"
                  class="flex-1 bg-transparent text-sm text-slate-100 outline-none border-b border-slate-700 focus:border-sky-400 pb-1"
                />
                <button
                  type="button"
                  (click)="submitCommand(editableTranscript, 'voice')"
                  class="px-3 py-1 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
                >
                  Run
                </button>
              </div>
            </div>
          }

          @if (turns().length === 0) {
            <div class="flex flex-wrap justify-center gap-2 pt-2">
              @for (starter of starterPrompts; track starter) {
                <button
                  type="button"
                  (click)="submitCommand(starter, 'text')"
                  class="px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800/70 hover:border-sky-500/50 hover:text-sky-300 text-xs text-slate-300 transition"
                >
                  {{ starter }}
                </button>
              }
            </div>
          }
        </div>

        <!-- Conversation & Action Cards Stream -->
        <div class="flex flex-col gap-3">
          @for (turn of turns(); track turn.id) {
            <div class="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3">
              <div class="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span class="font-medium text-slate-200">You: {{ turn.userText }}</span>
                <span class="px-2 py-0.5 rounded bg-slate-800 text-[11px] text-sky-300">
                  {{ turn.agentsUsed.join(' → ') }}
                </span>
              </div>

              <div class="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {{ turn.screenText }}
              </div>

              @for (card of turn.actionCards; track card.id) {
                @if (card.type === 'code_card') {
                  <div class="rounded-xl border border-slate-700 bg-[#090d16] p-3 space-y-2">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold text-sky-300">{{ card.title }}</span>
                      <button
                        type="button"
                        (click)="copyText(card.code)"
                        class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                      >
                        Copy Code
                      </button>
                    </div>
                    <pre class="text-xs font-mono text-slate-200 overflow-x-auto p-2 rounded bg-slate-900/80">{{ card.code }}</pre>
                    <p class="text-xs text-slate-400">{{ card.takeaway }}</p>
                  </div>
                }

                @if (card.type === 'source_card') {
                  <div class="rounded-xl border border-slate-700 bg-[#090d16] p-3 space-y-1.5">
                    <div class="text-xs font-semibold text-sky-300">{{ card.title }}</div>
                    <p class="text-xs text-slate-300">{{ card.summary }}</p>
                    <div class="flex flex-wrap gap-1.5 pt-1">
                      @for (cite of card.citations; track cite.url) {
                        <a
                          [href]="cite.url"
                          target="_blank"
                          rel="noopener"
                          class="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-sky-300 hover:underline"
                        >
                          {{ cite.source }}
                        </a>
                      }
                    </div>
                  </div>
                }

                @if (card.type === 'email_preview_card') {
                  <div class="rounded-xl border border-sky-500/40 bg-sky-950/20 p-3 space-y-2">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold text-sky-300">Email Preview Confirmation</span>
                      <span class="text-slate-400">To: {{ card.recipientEmail }}</span>
                    </div>
                    <div class="text-sm font-medium text-slate-100">{{ card.subject }}</div>
                    <p class="text-xs text-slate-300">{{ card.tldr }}</p>
                    <div class="flex items-center gap-2 pt-1">
                      @if (card.status === 'pending_confirmation') {
                        <button
                          type="button"
                          (click)="confirmSendEmail(card)"
                          class="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
                        >
                          Confirm & Send Email
                        </button>
                      } @else if (card.status === 'sent') {
                        <span class="text-xs text-emerald-400 font-medium">Sent ✓</span>
                      } @else if (card.status === 'failed') {
                        <span class="text-xs text-rose-400">{{ card.errorMessage || 'Failed to send' }}</span>
                      } @else {
                        <span class="text-xs text-slate-300">Sending...</span>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          }
        </div>

        <!-- Bottom Command Input + Thumb-Friendly Mic Control -->
        <div class="sticky bottom-3 rounded-2xl border border-slate-700 bg-[#111827]/95 backdrop-blur p-2.5 flex items-center gap-2 shadow-xl">
          <button
            type="button"
            (click)="toggleMic()"
            class="h-11 px-4 rounded-xl font-semibold text-xs shrink-0 transition"
            [class]="
              voice.voiceState() === 'listening'
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
            "
          >
            {{ voice.voiceState() === 'listening' ? 'Stop Mic' : 'Talk' }}
          </button>

          <input
            type="text"
            [(ngModel)]="textInput"
            (keyup.enter)="submitFromTextBox()"
            placeholder="Speak or type a command (e.g. Find Angular jobs, Check CVEs, Research RAG...)"
            class="flex-1 bg-[#090d16] border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
          />

          <button
            type="button"
            (click)="submitFromTextBox()"
            [disabled]="!textInput.trim() || loading()"
            class="h-11 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 shrink-0"
          >
            {{ loading() ? '...' : 'Send' }}
          </button>
        </div>
      </section>

      <!-- Right Drawer: Live Mission Control, Job Leads (#1), Stack Alerts (#10) -->
      <aside class="lg:col-span-5 flex flex-col gap-3 min-w-0">
        <div class="rounded-2xl border border-slate-800 bg-[#111827] p-4 flex flex-col gap-4">
          <div class="flex items-center gap-2 border-b border-slate-800 pb-3">
            <button
              type="button"
              (click)="drawerTab.set('crew')"
              class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
              [class]="drawerTab() === 'crew' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'"
            >
              Agent Crew ({{ jobs().length }})
            </button>
            <button
              type="button"
              (click)="drawerTab.set('leads')"
              class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
              [class]="drawerTab() === 'leads' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'"
            >
              Job Leads ({{ leads().length }})
            </button>
            <button
              type="button"
              (click)="drawerTab.set('alerts')"
              class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
              [class]="drawerTab() === 'alerts' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'"
            >
              Stack Alerts ({{ alerts().length }})
            </button>
          </div>

          @if (drawerTab() === 'crew') {
            <div class="space-y-3">
              @if (jobs().length === 0) {
                <p class="text-xs text-slate-400">
                  No background jobs running yet. Trigger background research, Job Hunter, or Stack Check to watch Scout, Analyst, and Publisher collaborate live.
                </p>
              }
              @for (job of jobs(); track job.id) {
                <div class="rounded-xl border border-slate-800 bg-[#090d16] p-3 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-semibold text-slate-200 truncate">{{ job.query }}</span>
                    <span class="text-[10px] px-2 py-0.5 rounded uppercase bg-slate-800 text-sky-300">
                      {{ job.status }}
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-400">
                    Active: {{ job.activeAgent || 'commander' }} — {{ job.currentStep }}
                  </div>
                  <div class="flex gap-2">
                    @if (job.status === 'running' || job.status === 'queued') {
                      <button
                        type="button"
                        (click)="cancelJob(job.id)"
                        class="text-[11px] text-rose-300 hover:underline"
                      >
                        Cancel
                      </button>
                    }
                    @if (job.status === 'failed' || job.status === 'cancelled') {
                      <button
                        type="button"
                        (click)="retryJob(job.id)"
                        class="text-[11px] text-sky-300 hover:underline"
                      >
                        Retry
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }

          @if (drawerTab() === 'leads') {
            <div class="space-y-3">
              <button
                type="button"
                (click)="submitCommand('Find matching jobs for my tech stack', 'text')"
                class="w-full py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25"
              >
                Scan Fresh Job Leads Now
              </button>
              @for (lead of leads(); track lead.id) {
                <div class="rounded-xl border border-slate-800 bg-[#090d16] p-3 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-semibold text-slate-100">{{ lead.title }}</span>
                    <span class="text-[11px] font-semibold text-emerald-400">{{ lead.matchScore }}%</span>
                  </div>
                  <div class="text-[11px] text-slate-400">{{ lead.company }} • {{ lead.source }}</div>
                  <p class="text-xs text-slate-300">{{ lead.matchReason }}</p>
                  <div class="flex items-center justify-between pt-1">
                    <a
                      [href]="lead.applyUrl"
                      target="_blank"
                      rel="noopener"
                      class="text-xs text-sky-400 hover:underline"
                    >
                      Open Listing
                    </a>
                    <button
                      type="button"
                      (click)="markLeadApplied(lead.id)"
                      class="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
                    >
                      {{ lead.status === 'applied' ? 'Applied ✓' : 'Mark Applied' }}
                    </button>
                  </div>
                </div>
              }
            </div>
          }

          @if (drawerTab() === 'alerts') {
            <div class="space-y-3">
              <button
                type="button"
                (click)="submitCommand('Check my synced package.json for CVE and breaking changes', 'text')"
                class="w-full py-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium hover:bg-amber-500/25"
              >
                Run Zero-Noise Stack Check
              </button>
              @for (alert of alerts(); track alert.id) {
                <div class="rounded-xl border border-slate-800 bg-[#090d16] p-3 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-semibold text-slate-100">
                      {{ alert.packageName }} ({{ alert.currentVersion }} → {{ alert.latestVersion }})
                    </span>
                    <span class="text-[10px] px-2 py-0.5 rounded uppercase bg-rose-500/20 text-rose-300">
                      {{ alert.severity }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-300">{{ alert.summary }}</p>
                  <div class="flex items-center justify-between pt-1">
                    <a
                      [href]="alert.sourceUrl"
                      target="_blank"
                      rel="noopener"
                      class="text-xs text-sky-400 hover:underline"
                    >
                      Source
                    </a>
                    @if (!alert.acknowledged) {
                      <button
                        type="button"
                        (click)="ackAlert(alert.id)"
                        class="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-200"
                      >
                        Acknowledge
                      </button>
                    } @else {
                      <span class="text-[11px] text-emerald-400">Acknowledged</span>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </aside>
    </div>
  `,
})
export class MissionControlComponent implements OnInit {
  protected readonly api = inject(VantageApiService);
  protected readonly voice = inject(VoiceSessionService);
  private readonly route = inject(ActivatedRoute);

  protected readonly profile = signal<UserProfile | null>(null);
  protected readonly turns = signal<TurnView[]>([]);
  protected readonly jobs = signal<ResearchJob[]>([]);
  protected readonly leads = signal<JobLead[]>([]);
  protected readonly alerts = signal<StackAlert[]>([]);
  protected readonly drawerTab = signal<'crew' | 'leads' | 'alerts'>('crew');
  protected readonly loading = signal<boolean>(false);

  protected readonly activeReportContextId = signal<string | undefined>(undefined);
  protected readonly activeReportTitle = signal<string>('');

  protected textInput = '';
  protected editableTranscript = '';

  protected readonly starterPrompts = [
    "What's new in Angular & GenAI for my stack?",
    'Find matching jobs for my tech stack',
    'Check my package.json for CVE breaking changes',
  ];

  protected readonly orbClass = computed(() => {
    switch (this.voice.voiceState()) {
      case 'listening':
        return 'border-rose-400 bg-rose-500/20 text-rose-200 shadow-[0_0_30px_rgba(244,63,94,0.35)] animate-pulse';
      case 'thinking':
        return 'border-amber-400 bg-amber-500/20 text-amber-200 animate-spin';
      case 'speaking':
        return 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-[0_0_30px_rgba(16,185,129,0.3)]';
      case 'error':
        return 'border-amber-500 bg-amber-500/15 text-amber-300';
      default:
        return 'border-sky-400/60 bg-sky-500/10 text-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.2)]';
    }
  });

  public ngOnInit(): void {
    const reportId = this.route.snapshot.queryParamMap.get('reportId');
    const reportTitle = this.route.snapshot.queryParamMap.get('reportTitle');
    if (reportId) {
      this.activeReportContextId.set(reportId);
      this.activeReportTitle.set(reportTitle ?? 'Saved Report');
    }

    this.refreshState();
  }

  public refreshState(): void {
    this.api.getProfile().subscribe((res) => this.profile.set(res.profile));
    this.api.listJobs().subscribe((res) => this.jobs.set(res.jobs));
    this.api.listLeads().subscribe((res) => this.leads.set(res.leads));
    this.api.listAlerts().subscribe((res) => this.alerts.set(res.alerts));
  }

  protected toggleMic(): void {
    if (this.voice.voiceState() === 'listening') {
      this.voice.stopListening();
      return;
    }
    this.voice.startListening((transcript) => {
      this.editableTranscript = transcript;
      this.submitCommand(transcript, 'voice');
    });
  }

  protected submitFromTextBox(): void {
    const text = this.textInput.trim();
    if (!text) return;
    this.textInput = '';
    this.submitCommand(text, 'text');
  }

  public submitCommand(transcript: string, inputMode: 'voice' | 'text'): void {
    const clean = transcript.trim();
    if (!clean) return;
    this.loading.set(true);
    this.voice.voiceState.set('thinking');

    this.api
      .sendCommand({
        transcript: clean,
        inputMode,
        reportContextId: this.activeReportContextId(),
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.turns.update((prev) => [
            {
              id: res.turnId,
              userText: clean,
              screenText: res.screenText,
              agentsUsed: res.agentsUsed,
              actionCards: res.actionCards,
            },
            ...prev,
          ]);
          this.voice.speak(res.spokenSummary);
          this.refreshState();
        },
        error: () => {
          this.loading.set(false);
          this.voice.voiceState.set('error');
        },
      });
  }

  protected confirmSendEmail(
    card: Extract<ActionCard, { type: 'email_preview_card' }>,
  ): void {
    card.status = 'sending';
    this.api
      .sendEmail({
        reportId: card.reportId,
        recipientEmail: card.recipientEmail,
        subject: card.subject,
        tldr: card.tldr,
      })
      .subscribe({
        next: (res) => {
          card.status = res.log.status === 'sent' ? 'sent' : 'failed';
          card.errorMessage = res.log.errorMessage;
        },
        error: () => {
          card.status = 'failed';
          card.errorMessage = 'Failed to reach API email endpoint';
        },
      });
  }

  protected clearReportContext(): void {
    this.activeReportContextId.set(undefined);
    this.activeReportTitle.set('');
  }

  protected cancelJob(jobId: string): void {
    this.api.cancelJob(jobId).subscribe(() => this.refreshState());
  }

  protected retryJob(jobId: string): void {
    this.api.retryJob(jobId).subscribe(() => this.refreshState());
  }

  protected markLeadApplied(leadId: string): void {
    this.api.updateLeadStatus(leadId, 'applied').subscribe(() => this.refreshState());
  }

  protected ackAlert(alertId: string): void {
    this.api.acknowledgeAlert(alertId).subscribe(() => this.refreshState());
  }

  protected copyText(text: string): void {
    void navigator.clipboard?.writeText(text);
  }
}
