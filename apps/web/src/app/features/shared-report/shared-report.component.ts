import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { ReportVaultItem } from '@vantage/shared';
import { VantageApiService } from '../../core/services/vantage-api.service';

@Component({
  selector: 'app-shared-report',
  standalone: true,
  template: `
    <div class="max-w-3xl mx-auto p-6">
      @if (report(); as item) {
        <article class="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div class="text-xs text-sky-400 uppercase tracking-wider">
            Vantage Shared Brief • {{ item.agentsUsed.join(' → ') }}
          </div>
          <h1 class="text-2xl font-bold text-slate-100">{{ item.title }}</h1>
          <div class="rounded-xl border-l-4 border-sky-400 bg-[#090d16] p-3 text-sm text-slate-200">
            {{ item.tldr }}
          </div>
          <div class="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
            {{ item.markdownBody }}
          </div>
        </article>
      } @else if (error()) {
        <div class="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
          {{ error() }}
        </div>
      } @else {
        <p class="text-xs text-slate-400">Loading shared report...</p>
      }
    </div>
  `,
})
export class SharedReportComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(VantageApiService);

  protected readonly report = signal<ReportVaultItem | null>(null);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.api.getSharedReport(token).subscribe({
      next: ({ report }) => this.report.set(report),
      error: () => this.error.set('This shared report was not found or is private.'),
    });
  }
}
