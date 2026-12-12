import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { ReportVaultItem } from '@vantage/shared';
import { VantageApiService } from '../../core/services/vantage-api.service';

@Component({
  selector: 'app-vault',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-5xl mx-auto p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold text-slate-100">Reports Vault</h1>
          <p class="text-xs text-slate-400">
            Every researched brief, stack alert report, and job digest saved with citations.
          </p>
        </div>

        <input
          type="text"
          [(ngModel)]="searchTerm"
          placeholder="Search saved reports..."
          class="w-64 rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs text-slate-100"
        />
      </div>

      @if (filteredReports().length === 0) {
        <div class="rounded-2xl border border-slate-800 bg-[#111827] p-8 text-center text-xs text-slate-400">
          No reports in your Vault yet. Trigger a background research task, job scan, or stack check from Mission Control.
        </div>
      }

      <div class="grid grid-cols-1 gap-4">
        @for (report of filteredReports(); track report.id) {
          <article class="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span class="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                  {{ report.category }} • {{ report.agentsUsed.join(' + ') }}
                </span>
                <h2 class="text-base font-semibold text-slate-100 mt-1.5">{{ report.title }}</h2>
              </div>

              <div class="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  (click)="askFollowUp(report)"
                  class="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
                >
                  Talk to Report
                </button>
                <button
                  type="button"
                  (click)="toggleShare(report)"
                  class="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  {{ report.isPublic ? 'Make Private' : 'Create Share Link' }}
                </button>
              </div>
            </div>

            <p class="text-xs text-slate-300">{{ report.tldr }}</p>

            @if (report.isPublic && report.shareToken) {
              <div class="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-1.5">
                Shareable Link: /share/{{ report.shareToken }}
              </div>
            }
          </article>
        }
      </div>
    </div>
  `,
})
export class VaultComponent implements OnInit {
  private readonly api = inject(VantageApiService);
  private readonly router = inject(Router);

  protected readonly reports = signal<ReportVaultItem[]>([]);
  protected searchTerm = '';

  protected readonly filteredReports = computed(() => {
    const q = this.searchTerm.trim().toLowerCase();
    if (!q) return this.reports();
    return this.reports().filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.tldr.toLowerCase().includes(q) ||
        r.markdownBody.toLowerCase().includes(q),
    );
  });

  public ngOnInit(): void {
    this.api.listVault().subscribe(({ reports }) => this.reports.set(reports));
  }

  protected askFollowUp(report: ReportVaultItem): void {
    void this.router.navigate(['/'], {
      queryParams: { reportId: report.id, reportTitle: report.title },
    });
  }

  protected toggleShare(report: ReportVaultItem): void {
    this.api.toggleShare(report.id, !report.isPublic).subscribe(({ report: updated }) => {
      this.reports.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
    });
  }
}
