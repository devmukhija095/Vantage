import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { PulseIncident, PulseReportRecord } from '@vantage/shared';
import { PulseApiService } from '../../core/services/pulse-api.service';

@Component({
  selector: 'app-shared-report',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div class="max-w-3xl mx-auto px-4 py-8">
      @if (report(); as item) {
        <article class="rounded-2xl border border-[#e0e0e0] bg-white p-6 shadow-xs space-y-4">
          <div class="text-xs font-bold uppercase tracking-wider text-[#204887]">
            Graviton Pulse Shared Brief &middot; {{ item.createdAt | date: 'medium' }}
          </div>
          <h1 class="text-2xl font-bold text-[#111827]">{{ item.title }}</h1>
          <div class="rounded-xl border-l-4 border-l-[#204887] bg-[#f5f9ff] px-4 py-3 text-sm text-[#183462]">
            {{ item.tldr }}
          </div>
          <pre class="rounded-xl border border-[#e0e0e0] bg-slate-50 p-4 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">{{ item.markdownBody }}</pre>
        </article>
      } @else if (incident()) {
        @if (incident(); as inc) {
          <article class="rounded-2xl border border-[#e0e0e0] bg-white p-6 shadow-xs space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="px-2.5 py-1 rounded-md bg-[#e5efff] border border-[#204887]/20 text-[#204887] text-xs font-bold uppercase">
                {{ inc.owner === 'backend_api' ? 'Backend API Proof' : 'Frontend Incident Proof' }}
              </span>
              <span class="text-xs text-slate-500">
                {{ inc.environment.toUpperCase() }} &middot; Release {{ inc.latestRelease }}
              </span>
            </div>

            <div>
              <h1 class="text-xl font-bold text-[#111827]">{{ inc.title }}</h1>
              <p class="text-sm text-slate-600 mt-1">{{ inc.message }}</p>
              <p class="text-xs font-mono text-slate-500 mt-2">
                Route: {{ inc.route }} &middot; Viewport: {{ inc.viewport }} &middot; Occurrences: {{ inc.occurrences }}
              </p>
            </div>

            @if (inc.rcaSummary) {
              <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] p-4 space-y-1.5">
                <div class="text-xs font-bold text-[#204887] uppercase">Root Cause &amp; Fix</div>
                <p class="text-sm text-[#111827]">{{ inc.rcaSummary }}</p>
                @if (inc.fixHint) {
                  <p class="text-xs text-slate-700"><strong>Suggested Fix:</strong> {{ inc.fixHint }}</p>
                }
              </div>
            }

            <div class="space-y-2">
              <div class="text-xs font-bold text-slate-700 uppercase">Masked User Trail Before Failure</div>
              <div class="space-y-1.5">
                @for (b of inc.breadcrumbs; track $index) {
                  <div class="rounded-lg border border-[#e0e0e0] bg-slate-50 px-3 py-2 text-xs flex justify-between gap-2">
                    <span><strong>[{{ b.kind }}]</strong> {{ b.label }}</span>
                    <span class="font-mono text-slate-500">{{ b.route }}</span>
                  </div>
                }
              </div>
            </div>
          </article>
        }
      } @else if (error()) {
        <div class="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {{ error() }}
        </div>
      } @else {
        <!-- Skeleton Loader while GET /api/pulse/share/:token completes -->
        <div class="rounded-2xl border border-[#e0e0e0] bg-white p-6 shadow-xs space-y-4">
          <div class="gp-skeleton h-3.5 w-44"></div>
          <div class="gp-skeleton h-7 w-3/4"></div>
          <div class="gp-skeleton h-16 w-full"></div>
          <div class="space-y-2 pt-2">
            <div class="gp-skeleton h-10 w-full"></div>
            <div class="gp-skeleton h-10 w-full"></div>
            <div class="gp-skeleton h-10 w-5/6"></div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SharedReportComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(PulseApiService);

  protected readonly report = signal<PulseReportRecord | null>(null);
  protected readonly incident = signal<PulseIncident | null>(null);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) {
      this.error.set('Invalid share link.');
      return;
    }

    this.api.getSharedItem(token).subscribe({
      next: (res) => {
        if (res.kind === 'report') {
          this.report.set(res.report);
        } else {
          this.incident.set(res.incident);
        }
      },
      error: () => {
        this.error.set('This shared report or incident link could not be found.');
      },
    });
  }
}
