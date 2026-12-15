import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PulseApiService } from '../../core/services/pulse-api.service';

@Component({
  selector: 'app-patrol',
  standalone: true,
  imports: [DatePipe, RouterLink],
  template: `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-bold text-[#111827]">Code, Memory Leak, Security &amp; Release Patrol</h1>
          <p class="text-xs text-slate-500">
            Catches uncleaned RxJS subscriptions, unreachable files, duplicate libs, reachable CVEs, and release stability trends.
          </p>
        </div>
        <button
          type="button"
          (click)="generateBrief()"
          [disabled]="generating()"
          class="px-4 py-2 rounded-xl bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold disabled:opacity-50 transition cursor-pointer"
        >
          {{ generating() ? 'Generating...' : 'Generate Shareable Release Brief' }}
        </button>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] px-4 py-2.5 text-xs font-medium text-[#204887]">
          {{ notice() }}
        </div>
      }

      @if (api.apiError()) {
        <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 flex items-center justify-between gap-2">
          <span>{{ api.apiError() }}</span>
          <button
            type="button"
            (click)="api.refreshOverview()"
            class="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold cursor-pointer"
          >
            Retry GET
          </button>
        </div>
      }

      <!-- SKELETON STATE while GET /api/pulse/overview has not arrived -->
      @if (api.loading() || !api.overview()) {
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          @for (c of [1, 2, 3, 4]; track c) {
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-2.5">
              <div class="gp-skeleton h-3 w-28"></div>
              <div class="gp-skeleton h-7 w-16"></div>
            </div>
          }
        </div>
        <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-3">
          @for (r of [1, 2, 3]; track r) {
            <div class="gp-skeleton h-20 w-full"></div>
          }
        </div>
      } @else {
        @if (api.overview()?.latestScan?.summary; as s) {
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs">
              <div class="text-xs text-slate-500">RxJS Memory Leaks</div>
              <div class="text-2xl font-bold text-[#111827] mt-1">{{ s.rxjsLeakCount }}</div>
            </div>
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs">
              <div class="text-xs text-slate-500">Dead Files &amp; Dup Libs</div>
              <div class="text-2xl font-bold text-[#111827] mt-1">{{ s.deadFilesCount + s.duplicateLibCount }}</div>
            </div>
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs">
              <div class="text-xs text-slate-500">Reachable CVEs &amp; Sinks</div>
              <div class="text-2xl font-bold text-[#111827] mt-1">{{ s.reachableCveCount + s.securitySinkCount }}</div>
            </div>
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs">
              <div class="text-xs text-slate-500">Overall Health Score</div>
              <div class="text-2xl font-bold text-[#204887] mt-1">{{ s.healthScore }}/100</div>
            </div>
          </div>
        }

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            (click)="tab.set('leaks')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
            [class]="tab() === 'leaks' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
          >
            RxJS Leaks ({{ leaks().length }})
          </button>
          <button
            type="button"
            (click)="tab.set('bloat')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
            [class]="tab() === 'bloat' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
          >
            Dead Code &amp; Bundle Bloat ({{ deadItems().length }})
          </button>
          <button
            type="button"
            (click)="tab.set('security')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
            [class]="tab() === 'security' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
          >
            Security &amp; Reachable CVEs ({{ securityItems().length }})
          </button>
          <button
            type="button"
            (click)="tab.set('releases')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
            [class]="tab() === 'releases' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
          >
            Releases &amp; Saved Briefs ({{ (api.overview()?.releases?.length || 0) + (api.overview()?.reports?.length || 0) }})
          </button>
        </div>

        @if (tab() === 'leaks') {
          <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs divide-y divide-slate-100">
            @for (leak of leaks(); track $index) {
              <div class="p-4 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-mono text-xs font-bold text-[#111827]">{{ leak.filePath }}:{{ leak.line }}</span>
                  <span
                    class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                    [class]="leak.risk === 'high' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200'"
                  >
                    {{ leak.risk }} leak risk
                  </span>
                </div>
                <pre class="rounded-lg bg-slate-50 border border-[#e0e0e0] px-3 py-2 text-[11px] font-mono text-slate-800 overflow-x-auto">{{ leak.snippet }}</pre>
                <div class="text-xs text-[#204887]"><strong>Fix:</strong> {{ leak.fixHint }}</div>
              </div>
            } @empty {
              <div class="p-8 text-center text-xs text-slate-500">
                No uncleaned .subscribe() leaks detected (or run AST scan in Architecture Map).
              </div>
            }
          </div>
        }

        @if (tab() === 'bloat') {
          <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs divide-y divide-slate-100">
            @for (item of deadItems(); track $index) {
              <div class="p-4 flex flex-wrap items-start justify-between gap-3">
                <div class="space-y-1">
                  <div class="flex items-center gap-2">
                    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                      {{ item.kind }}
                    </span>
                    <span class="text-xs font-bold text-[#111827]">{{ item.label }}</span>
                  </div>
                  <div class="text-[11px] font-mono text-slate-500">{{ item.filePath }}</div>
                  <p class="text-xs text-slate-600">{{ item.detail }}</p>
                </div>
                @if (item.estimatedSizeKb) {
                  <span class="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                    ~{{ item.estimatedSizeKb }} KB
                  </span>
                }
              </div>
            } @empty {
              <div class="p-8 text-center text-xs text-slate-500">No dead files or duplicate packages flagged.</div>
            }
          </div>
        }

        @if (tab() === 'security') {
          <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs divide-y divide-slate-100">
            @for (sec of securityItems(); track $index) {
              <div class="p-4 space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <span
                      class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                      [class]="
                        sec.severity === 'critical' || sec.severity === 'high'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-700 border-[#e0e0e0]'
                      "
                    >
                      {{ sec.severity }}
                    </span>
                    <span class="text-xs font-bold text-[#111827]">{{ sec.title }}</span>
                  </div>
                  <span class="text-[11px] font-semibold" [class]="sec.reachable ? 'text-rose-700' : 'text-slate-500'">
                    {{ sec.reachable ? 'Directly Imported / Reachable' : 'Declared Only' }}
                  </span>
                </div>
                <div class="text-[11px] font-mono text-slate-500">
                  {{ sec.filePath }}{{ sec.line ? ':' + sec.line : '' }}
                </div>
                <p class="text-xs text-slate-600">{{ sec.detail }}</p>
              </div>
            } @empty {
              <div class="p-8 text-center text-xs text-slate-500">Zero CVEs or security sinks flagged in last scan.</div>
            }
          </div>
        }

        @if (tab() === 'releases') {
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
              <div class="p-4 border-b border-[#e0e0e0] text-sm font-bold text-[#111827]">
                Release Stability History
              </div>
              <div class="divide-y divide-slate-100">
                @for (rel of api.overview()?.releases ?? []; track rel.id) {
                  <div class="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div class="text-xs font-bold text-[#111827]">
                        {{ rel.version }}
                        <span class="ml-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] uppercase">
                          {{ rel.environment }}
                        </span>
                      </div>
                      <div class="text-[11px] text-slate-500">
                        Crashes {{ rel.crashCount }} &middot; Drifts {{ rel.driftCount }} &middot; P95 {{ rel.p95LatencyMs }}ms
                      </div>
                    </div>
                    <div class="text-right">
                      <div class="text-sm font-bold text-[#204887]">{{ rel.stabilityScore }}/100</div>
                      <div class="text-[10px] text-slate-400">{{ rel.deployedAt | date: 'shortDate' }}</div>
                    </div>
                  </div>
                } @empty {
                  <div class="p-6 text-center text-xs text-slate-500">No releases recorded yet.</div>
                }
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
              <div class="p-4 border-b border-[#e0e0e0] text-sm font-bold text-[#111827]">
                Saved Release Briefs &amp; Share Links
              </div>
              <div class="divide-y divide-slate-100">
                @for (rep of api.overview()?.reports ?? []; track rep.id) {
                  <div class="p-4 flex items-start justify-between gap-3">
                    <div class="space-y-1">
                      <div class="text-xs font-bold text-[#111827]">{{ rep.title }}</div>
                      <p class="text-[11px] text-slate-600 line-clamp-2">{{ rep.tldr }}</p>
                      <div class="text-[10px] text-slate-400">{{ rep.createdAt | date: 'medium' }}</div>
                    </div>
                    @if (rep.shareToken) {
                      <a
                        [routerLink]="['/share', rep.shareToken]"
                        class="px-2.5 py-1.5 rounded-lg border border-[#204887]/20 bg-[#e5efff] text-[#204887] text-[11px] font-semibold shrink-0"
                      >
                        Open
                      </a>
                    }
                  </div>
                } @empty {
                  <div class="p-6 text-center text-xs text-slate-500">
                    Click <strong>Generate Shareable Release Brief</strong> above to create a team share link.
                  </div>
                }
              </div>
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class PatrolComponent implements OnInit {
  protected readonly api = inject(PulseApiService);

  protected readonly tab = signal<'leaks' | 'bloat' | 'security' | 'releases'>('leaks');
  protected readonly generating = signal<boolean>(false);
  protected readonly notice = signal<string>('');

  protected readonly leaks = computed(() => this.api.overview()?.latestScan?.patrol?.rxjsLeaks ?? []);
  protected readonly deadItems = computed(() => this.api.overview()?.latestScan?.patrol?.deadItems ?? []);
  protected readonly securityItems = computed(
    () => this.api.overview()?.latestScan?.patrol?.securityFindings ?? [],
  );

  public ngOnInit(): void {
    if (!this.api.overview()) {
      void this.api.refreshOverview();
    }
  }

  protected generateBrief(): void {
    this.generating.set(true);
    this.api.generateReleaseBrief().subscribe({
      next: (res) => {
        this.generating.set(false);
        this.tab.set('releases');
        this.notice.set(`Shareable release brief created (link: /share/${res.report.shareToken}).`);
      },
      error: () => this.generating.set(false),
    });
  }
}
