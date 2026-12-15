import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { EnvironmentName, PulseIncident } from '@vantage/shared';
import { PulseApiService } from '../../core/services/pulse-api.service';

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <!-- Project & Quick Actions Bar -->
      <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-lg font-bold text-[#111827]">
              {{ api.overview()?.project?.name || 'Graviton Enterprise Frontend' }}
            </h1>
            <span class="px-2 py-0.5 rounded-md bg-[#e5efff] text-[#204887] border border-[#204887]/20 text-[11px] font-semibold">
              {{ api.overview()?.latestScan?.branch || api.overview()?.project?.defaultBranch || 'main' }}
            </span>
            @if (api.overview()?.latestScan?.commitHash) {
              <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-[#e0e0e0] text-[11px] font-mono">
                {{ api.overview()?.latestScan?.commitHash }}
              </span>
            }
          </div>
          <p class="text-xs text-slate-500">
            Repo: <span class="font-mono text-slate-700">{{ api.overview()?.project?.repoPath || 'Loading workspace...' }}</span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-xl border border-[#e0e0e0] bg-slate-50 p-0.5 text-xs">
            @for (envOpt of environments; track envOpt.value) {
              <button
                type="button"
                (click)="api.setEnvironmentFilter(envOpt.value)"
                class="px-2.5 py-1.5 rounded-lg font-medium transition cursor-pointer"
                [class]="
                  api.selectedEnvironment() === envOpt.value
                    ? 'bg-white text-[#204887] shadow-xs border border-[#e0e0e0]'
                    : 'text-slate-600 hover:text-[#111827]'
                "
              >
                {{ envOpt.label }}
              </button>
            }
          </div>

          <button
            type="button"
            (click)="api.sdkModalOpen.set(true)"
            class="px-3 py-2 rounded-xl border border-[#e0e0e0] bg-white hover:bg-[#f5f9ff] text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            SDK &amp; Webhook Setup
          </button>

          <button
            type="button"
            (click)="runSelfTest()"
            [disabled]="busyAction()"
            class="px-3.5 py-2 rounded-xl bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold disabled:opacity-50 transition shadow-xs cursor-pointer"
          >
            {{ busyAction() === 'sim' ? 'Simulating...' : 'Run Live SDK Self-Test' }}
          </button>

          <button
            type="button"
            (click)="generateBrief()"
            [disabled]="busyAction()"
            class="px-3 py-2 rounded-xl border border-[#204887]/20 bg-[#e5efff] hover:bg-[#d7e6ff] text-xs font-semibold text-[#204887] disabled:opacity-50 transition cursor-pointer"
          >
            {{ busyAction() === 'brief' ? 'Saving...' : 'Save Release Brief' }}
          </button>
        </div>
      </div>

      @if (bannerMessage()) {
        <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] px-4 py-2.5 text-xs font-medium text-[#204887] flex items-center justify-between gap-2">
          <span>{{ bannerMessage() }}</span>
          <button type="button" (click)="bannerMessage.set('')" class="text-[#204887] font-semibold hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      }

      @if (api.apiError()) {
        <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 flex items-center justify-between gap-2">
          <span>{{ api.apiError() }}</span>
          <button
            type="button"
            (click)="api.refreshOverview()"
            class="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
          >
            Retry GET
          </button>
        </div>
      }

      <!-- SKELETON STATE: Shown whenever GET /api/pulse/overview has not returned data or is reloading -->
      @if (api.loading() || !api.overview()) {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          @for (k of [1, 2, 3, 4]; track k) {
            <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-2.5">
              <div class="gp-skeleton h-3 w-28"></div>
              <div class="gp-skeleton h-7 w-20"></div>
              <div class="gp-skeleton h-2.5 w-36"></div>
            </div>
          }
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-5 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs p-4 space-y-3">
            <div class="gp-skeleton h-4 w-44"></div>
            @for (row of [1, 2, 3, 4]; track row) {
              <div class="rounded-xl border border-slate-100 p-3.5 space-y-2">
                <div class="flex justify-between">
                  <div class="gp-skeleton h-4 w-24"></div>
                  <div class="gp-skeleton h-4 w-10"></div>
                </div>
                <div class="gp-skeleton h-3.5 w-full"></div>
                <div class="gp-skeleton h-2.5 w-2/3"></div>
              </div>
            }
          </div>

          <div class="lg:col-span-7 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs p-5 space-y-4">
            <div class="flex justify-between items-start gap-4">
              <div class="space-y-2 flex-1">
                <div class="gp-skeleton h-3.5 w-36"></div>
                <div class="gp-skeleton h-5 w-3/4"></div>
                <div class="gp-skeleton h-3 w-1/2"></div>
              </div>
              <div class="gp-skeleton h-8 w-28"></div>
            </div>
            <div class="flex gap-2">
              <div class="gp-skeleton h-8 w-32"></div>
              <div class="gp-skeleton h-8 w-36"></div>
              <div class="gp-skeleton h-8 w-36"></div>
            </div>
            <div class="space-y-3 pt-2">
              @for (s of [1, 2, 3, 4]; track s) {
                <div class="gp-skeleton h-14 w-full"></div>
              }
            </div>
          </div>
        </div>
      } @else {
        @if (api.overview(); as data) {
        <!-- 4 Core Feature KPI Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-1">
            <div class="text-xs font-medium text-slate-500">Crash-Free Sessions</div>
            <div class="text-2xl font-bold text-[#111827]">{{ data.kpis.crashFreePct }}%</div>
            <div class="text-[11px] text-emerald-700 font-medium">
              {{ data.releases.length }} release(s) tracked
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-1">
            <div class="text-xs font-medium text-slate-500">Open Incident Split</div>
            <div class="flex items-baseline gap-2">
              <span class="text-2xl font-bold text-[#111827]">
                {{ data.kpis.frontendIncidents + data.kpis.backendApiIncidents }}
              </span>
              <span class="text-xs text-slate-500">open</span>
            </div>
            <div class="flex items-center gap-2 text-[11px] font-medium">
              <span class="text-[#204887]">{{ data.kpis.frontendIncidents }} Frontend</span>
              <span class="text-slate-300">|</span>
              <span class="text-amber-700">{{ data.kpis.backendApiIncidents }} Backend API</span>
            </div>
          </div>

          <a
            routerLink="/contracts"
            class="bg-white rounded-2xl border border-[#e0e0e0] hover:border-[#204887]/40 p-4 shadow-xs space-y-1 transition block"
          >
            <div class="text-xs font-medium text-slate-500">HTTP 200 Drifts &amp; Slow APIs</div>
            <div class="text-2xl font-bold text-[#111827]">
              {{ data.kpis.driftedEndpoints + data.kpis.slowEndpoints }}
            </div>
            <div class="text-[11px] font-medium" [class]="data.kpis.driftedEndpoints > 0 ? 'text-rose-700' : 'text-emerald-700'">
              {{ data.kpis.driftedEndpoints }} schema drifted &middot; {{ data.kpis.slowEndpoints }} slow
            </div>
          </a>

          <a
            routerLink="/architecture"
            class="bg-white rounded-2xl border border-[#e0e0e0] hover:border-[#204887]/40 p-4 shadow-xs space-y-1 transition block"
          >
            <div class="text-xs font-medium text-slate-500">Repo Health &amp; Security</div>
            <div class="text-2xl font-bold text-[#111827]">{{ data.kpis.repoHealthScore }}/100</div>
            <div class="text-[11px] text-slate-600 font-medium">
              {{ data.kpis.rxjsLeaks }} RxJS leaks &middot; {{ data.kpis.unprotectedRoutes }} guard gaps
            </div>
          </a>
        </div>

        <!-- Split Workspace: Incidents List + Time-Travel Replay & Commit RCA -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-5 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            <div class="p-4 border-b border-[#e0e0e0] space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h2 class="text-sm font-bold text-[#111827]">Captured Incidents &amp; Freezes</h2>
                  <p class="text-[11px] text-slate-500">Grouped by root signature &amp; owner</p>
                </div>
                <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                  {{ filteredIncidents().length }}
                </span>
              </div>

              <div class="flex flex-wrap gap-1.5 text-[11px]">
                @for (tab of ownerTabs; track tab.key) {
                  <button
                    type="button"
                    (click)="ownerFilter.set(tab.key)"
                    class="px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer"
                    [class]="
                      ownerFilter() === tab.key
                        ? 'border-[#204887]/25 bg-[#e5efff] text-[#204887]'
                        : 'border-[#e0e0e0] bg-white text-slate-600 hover:bg-slate-50'
                    "
                  >
                    {{ tab.label }}
                  </button>
                }
              </div>
            </div>

            <div class="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              @for (inc of filteredIncidents(); track inc.id) {
                <button
                  type="button"
                  (click)="selectIncident(inc)"
                  class="w-full text-left p-4 hover:bg-slate-50/80 transition flex flex-col gap-1.5 cursor-pointer"
                  [class]="selectedIncident()?.id === inc.id ? 'bg-[#f5f9ff] border-l-4 border-l-[#204887]' : ''"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                        [class]="
                          inc.owner === 'backend_api'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-[#e5efff] text-[#204887] border-[#204887]/20'
                        "
                      >
                        {{ inc.owner === 'backend_api' ? 'Backend API' : 'Frontend' }}
                      </span>
                      <span
                        class="px-2 py-0.5 rounded-md text-[10px] font-semibold border"
                        [class]="
                          inc.severity === 'critical'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-700 border-[#e0e0e0]'
                        "
                      >
                        {{ inc.kind }}
                      </span>
                      @if (inc.status === 'resolved') {
                        <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                          Resolved
                        </span>
                      }
                    </div>
                    <span class="text-[11px] font-semibold text-slate-500">
                      {{ inc.occurrences }}x
                    </span>
                  </div>

                  <div class="text-xs font-semibold text-[#111827] line-clamp-2">
                    {{ inc.title }}
                  </div>

                  <div class="flex items-center justify-between text-[11px] text-slate-500">
                    <span class="font-mono truncate max-w-[65%]">{{ inc.route }} &middot; {{ inc.viewport }}</span>
                    <span>{{ inc.lastSeenAt | date: 'shortTime' }}</span>
                  </div>
                </button>
              } @empty {
                <div class="p-8 text-center space-y-3">
                  <p class="text-sm font-semibold text-slate-800">No telemetry incidents recorded yet</p>
                  <p class="text-xs text-slate-500">
                    Connect the Angular SDK from <strong>SDK &amp; Webhook Setup</strong> or trigger a real pipeline test.
                  </p>
                  <button
                    type="button"
                    (click)="runSelfTest()"
                    class="px-3.5 py-2 rounded-xl bg-[#204887] text-white text-xs font-semibold hover:bg-[#183462] transition cursor-pointer"
                  >
                    Run Live SDK Self-Test
                  </button>
                </div>
              }
            </div>
          </div>

          <!-- Right Time-Travel Replay & Commit RCA Detail -->
          <div class="lg:col-span-7 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            @if (selectedIncident(); as inc) {
              <div class="p-5 border-b border-[#e0e0e0] space-y-3">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold uppercase">
                        {{ inc.environment }}
                      </span>
                      <span class="text-xs text-slate-500 font-mono">Release {{ inc.latestRelease }}</span>
                      <span class="text-xs text-slate-500">&middot; {{ inc.affectedSessions }} session(s)</span>
                    </div>
                    <h3 class="text-base font-bold text-[#111827]">{{ inc.title }}</h3>
                    <p class="text-xs text-slate-600">{{ inc.message }}</p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      (click)="refreshCommitRca(inc.id)"
                      [disabled]="busyAction() === 'rca'"
                      class="px-3 py-1.5 rounded-xl bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold disabled:opacity-50 transition cursor-pointer"
                    >
                      {{ busyAction() === 'rca' ? 'Correlating...' : 'Refresh Commit RCA' }}
                    </button>
                    <button
                      type="button"
                      (click)="toggleResolve(inc)"
                      class="px-3 py-1.5 rounded-xl border border-[#e0e0e0] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
                    >
                      {{ inc.status === 'resolved' ? 'Reopen' : 'Mark Resolved' }}
                    </button>
                    @if (inc.shareToken) {
                      <a
                        [routerLink]="['/share', inc.shareToken]"
                        class="px-3 py-1.5 rounded-xl border border-[#204887]/20 bg-[#e5efff] hover:bg-[#d7e6ff] text-xs font-semibold text-[#204887] transition"
                      >
                        Share Proof
                      </a>
                    }
                  </div>
                </div>

                <div class="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    (click)="detailTab.set('replay')"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                    [class]="
                      detailTab() === 'replay'
                        ? 'bg-[#204887] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    "
                  >
                    Action Replay ({{ inc.breadcrumbs.length }})
                  </button>
                  <button
                    type="button"
                    (click)="detailTab.set('network')"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                    [class]="
                      detailTab() === 'network'
                        ? 'bg-[#204887] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    "
                  >
                    Network Waterfall ({{ inc.networkWaterfall.length }})
                  </button>
                  <button
                    type="button"
                    (click)="detailTab.set('rca')"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                    [class]="
                      detailTab() === 'rca'
                        ? 'bg-[#204887] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    "
                  >
                    Commit RCA &amp; Fix ({{ inc.matchedCommits.length }})
                  </button>
                </div>
              </div>

              <div class="p-5 space-y-4">
                @if (detailTab() === 'replay') {
                  <div class="flex items-center justify-between text-xs text-slate-500 bg-slate-50 border border-[#e0e0e0] rounded-xl px-3.5 py-2">
                    <span>All input values, tokens, PAN/Aadhaar, and phone numbers are masked inside browser SDK.</span>
                    <span class="font-semibold text-emerald-700">Zero-PII Verified</span>
                  </div>

                  <ol class="space-y-2.5 border-l-2 border-[#e0e0e0] ml-2 pl-4">
                    @for (step of inc.breadcrumbs; track $index) {
                      <li class="relative bg-slate-50/70 rounded-xl border border-[#e0e0e0] p-3 flex flex-wrap items-center justify-between gap-2">
                        <span
                          class="absolute -left-[22px] top-4 h-2.5 w-2.5 rounded-full border-2 border-white"
                          [class]="
                            step.kind === 'error' || step.kind === 'rage_click'
                              ? 'bg-rose-600'
                              : step.kind === 'longtask'
                                ? 'bg-amber-500'
                                : 'bg-[#204887]'
                          "
                        ></span>
                        <div class="space-y-0.5">
                          <div class="flex items-center gap-2">
                            <span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white border border-[#e0e0e0] text-slate-700">
                              {{ step.kind }}
                            </span>
                            <span class="text-xs font-semibold text-[#111827]">{{ step.label }}</span>
                          </div>
                          <div class="text-[11px] font-mono text-slate-500">{{ step.route }}</div>
                        </div>
                        <div class="text-right text-[11px] text-slate-500">
                          <div>{{ step.ts | date: 'mediumTime' }}</div>
                          @if (step.durationMs) {
                            <div class="font-semibold text-slate-700">{{ step.durationMs }} ms</div>
                          }
                        </div>
                      </li>
                    } @empty {
                      <li class="text-xs text-slate-500">No breadcrumbs attached to this event.</li>
                    }
                  </ol>
                }

                @if (detailTab() === 'network') {
                  <div class="overflow-x-auto rounded-xl border border-[#e0e0e0]">
                    <table class="w-full text-left text-xs">
                      <thead class="bg-slate-50 border-b border-[#e0e0e0] text-slate-600">
                        <tr>
                          <th class="px-3 py-2 font-semibold">Method</th>
                          <th class="px-3 py-2 font-semibold">Normalized Endpoint</th>
                          <th class="px-3 py-2 font-semibold">Status</th>
                          <th class="px-3 py-2 font-semibold">Latency</th>
                          <th class="px-3 py-2 font-semibold">Correlation ID</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100">
                        @for (call of inc.networkWaterfall; track $index) {
                          <tr class="hover:bg-slate-50">
                            <td class="px-3 py-2 font-mono font-semibold text-slate-800">{{ call.method }}</td>
                            <td class="px-3 py-2 font-mono text-slate-700">
                              {{ call.pathPattern }}
                              @if (call.schemaChanged) {
                                <span class="ml-1.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-sans font-semibold">
                                  Schema Drift
                                </span>
                              }
                            </td>
                            <td class="px-3 py-2">
                              <span
                                class="px-2 py-0.5 rounded-md text-[11px] font-semibold"
                                [class]="call.status >= 400 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'"
                              >
                                {{ call.status }}
                              </span>
                            </td>
                            <td class="px-3 py-2 text-slate-700">{{ call.durationMs }} ms</td>
                            <td class="px-3 py-2 font-mono text-[11px] text-slate-500">{{ call.correlationId || '—' }}</td>
                          </tr>
                        } @empty {
                          <tr>
                            <td colspan="5" class="px-3 py-4 text-center text-slate-500">
                              No recent API calls captured before this incident.
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>

                  @if (inc.apiEndpoint) {
                    <div class="rounded-xl border border-[#e0e0e0] bg-slate-50 p-3.5 flex items-center justify-between gap-3">
                      <div class="text-xs text-slate-700 font-mono">
                        curl -X {{ inc.apiMethod || 'GET' }} "&lt;UAT_HOST&gt;{{ inc.apiEndpoint }}" -H "X-Request-Id: {{ inc.correlationId || 'trace-id' }}"
                      </div>
                      <button
                        type="button"
                        (click)="copyProof(inc)"
                        class="px-2.5 py-1.5 rounded-lg border border-[#d9d9d9] bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                      >
                        Copy Proof
                      </button>
                    </div>
                  }
                }

                @if (detailTab() === 'rca') {
                  <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] p-4 space-y-2">
                    <div class="text-xs font-bold uppercase tracking-wider text-[#204887]">Root Cause Analysis</div>
                    <p class="text-sm text-[#111827]">{{ inc.rcaSummary || 'Click Refresh Commit RCA for updated analysis.' }}</p>
                    @if (inc.fixHint) {
                      <div class="rounded-lg bg-white border border-[#204887]/20 px-3 py-2 text-xs text-slate-700">
                        <strong>Recommended Fix:</strong> {{ inc.fixHint }}
                      </div>
                    }
                  </div>

                  <div class="space-y-2">
                    <div class="text-xs font-bold text-slate-700">Correlated Frontend Git Commits</div>
                    @for (commit of inc.matchedCommits; track commit.hash) {
                      <div class="rounded-xl border border-[#e0e0e0] bg-slate-50/70 p-3 space-y-1">
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <span class="font-semibold text-[#111827]">{{ commit.message }}</span>
                          <span class="px-2 py-0.5 rounded bg-white border border-[#e0e0e0] font-mono text-[11px] text-[#204887]">
                            {{ commit.hash }}
                          </span>
                        </div>
                        <div class="text-[11px] text-slate-500">
                          {{ commit.author }} &middot; {{ commit.matchReason }}
                        </div>
                      </div>
                    } @empty {
                      <p class="text-xs text-slate-500">
                        No matching recent commit found in local git log for this route.
                      </p>
                    }
                  </div>

                  @if (inc.stack) {
                    <div class="space-y-1">
                      <div class="text-xs font-bold text-slate-700">Sanitized Stack Trace</div>
                      <pre class="rounded-xl border border-[#e0e0e0] bg-slate-50 p-3 text-[11px] font-mono text-slate-800 overflow-x-auto whitespace-pre-wrap">{{ inc.stack }}</pre>
                    </div>
                  }
                }
              </div>
            } @else {
              <div class="p-10 text-center text-xs text-slate-500">
                Select an incident from the left list to inspect its PII-safe Action Replay and Commit RCA.
              </div>
            }
          </div>
        </div>
        }
      }
    </div>
  `,
})
export class OverviewComponent implements OnInit {
  protected readonly api = inject(PulseApiService);

  protected readonly environments: Array<{ value: EnvironmentName | 'all'; label: string }> = [
    { value: 'all', label: 'All Envs' },
    { value: 'uat', label: 'UAT' },
    { value: 'prod', label: 'Prod' },
    { value: 'dev', label: 'Dev' },
    { value: 'local', label: 'Local' },
  ];

  protected readonly ownerTabs: Array<{ key: 'all' | 'frontend' | 'backend_api'; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'frontend', label: 'Frontend Only' },
    { key: 'backend_api', label: 'Backend API' },
  ];

  protected readonly ownerFilter = signal<'all' | 'frontend' | 'backend_api'>('all');
  protected readonly detailTab = signal<'replay' | 'network' | 'rca'>('replay');
  protected readonly selectedIncidentId = signal<string | null>(null);
  protected readonly busyAction = signal<string>('');
  protected readonly bannerMessage = signal<string>('');

  protected readonly filteredIncidents = computed(() => {
    const list = this.api.overview()?.incidents ?? [];
    const filter = this.ownerFilter();
    return filter === 'all' ? list : list.filter((i) => i.owner === filter);
  });

  protected readonly selectedIncident = computed(() => {
    const list = this.filteredIncidents();
    const id = this.selectedIncidentId();
    return (id ? list.find((i) => i.id === id) : null) ?? list[0] ?? null;
  });

  constructor() {
    effect(() => {
      const list = this.filteredIncidents();
      if (list.length > 0 && !this.selectedIncidentId()) {
        this.selectedIncidentId.set(list[0]!.id);
      }
    });
  }

  public ngOnInit(): void {
    this.api.connectWebSocket();
    void this.api.refreshOverview();
  }

  protected selectIncident(inc: PulseIncident): void {
    this.selectedIncidentId.set(inc.id);
  }

  protected runSelfTest(): void {
    this.busyAction.set('sim');
    this.api.runSimulation().subscribe({
      next: (res) => {
        this.busyAction.set('');
        this.bannerMessage.set(
          `Processed ${res.eventsProcessed} telemetry events + repo scan cleanly.`,
        );
      },
      error: () => {
        this.busyAction.set('');
      },
    });
  }

  protected generateBrief(): void {
    this.busyAction.set('brief');
    this.api.generateReleaseBrief().subscribe({
      next: (res) => {
        this.busyAction.set('');
        this.bannerMessage.set(
          `Release brief archived cleanly (share token: ${res.report.shareToken}).`,
        );
      },
      error: () => {
        this.busyAction.set('');
      },
    });
  }

  protected refreshCommitRca(id: string): void {
    this.busyAction.set('rca');
    this.api.refreshRca(id).subscribe({
      next: () => {
        this.busyAction.set('');
        this.detailTab.set('rca');
      },
      error: () => {
        this.busyAction.set('');
      },
    });
  }

  protected toggleResolve(inc: PulseIncident): void {
    const nextStatus = inc.status === 'resolved' ? 'open' : 'resolved';
    this.api.updateIncidentStatus(inc.id, nextStatus).subscribe();
  }

  protected copyProof(inc: PulseIncident): void {
    const proof = [
      `Graviton Pulse Proof (${inc.environment.toUpperCase()})`,
      `Route: ${inc.route}`,
      `API: ${inc.apiMethod ?? 'GET'} ${inc.apiEndpoint ?? ''} -> HTTP ${inc.httpStatus ?? 0} (${inc.latencyMs ?? 0}ms)`,
      `Correlation-ID: ${inc.correlationId ?? 'n/a'}`,
      `Message: ${inc.message}`,
    ].join('\n');
    void navigator.clipboard?.writeText(proof);
    this.bannerMessage.set('Copied Backend API proof bundle to clipboard.');
  }
}
