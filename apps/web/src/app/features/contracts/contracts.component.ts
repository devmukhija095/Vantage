import { DatePipe, KeyValuePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import type { ApiContractRecord } from '@vantage/shared';
import { PulseApiService } from '../../core/services/pulse-api.service';

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [DatePipe, KeyValuePipe],
  template: `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-bold text-[#111827]">API Radar — Silent 200 OK Drift &amp; Latency</h1>
          <p class="text-xs text-slate-500">
            Compares live API response structure and P95 latency against learned baseline without storing customer values.
          </p>
        </div>
        <div class="flex flex-wrap gap-1.5 text-xs">
          @for (f of filters; track f.key) {
            <button
              type="button"
              (click)="statusFilter.set(f.key)"
              class="px-3 py-1.5 rounded-xl border font-semibold transition cursor-pointer"
              [class]="
                statusFilter() === f.key
                  ? 'border-[#204887]/25 bg-[#e5efff] text-[#204887]'
                  : 'border-[#e0e0e0] bg-white text-slate-600 hover:bg-slate-50'
              "
            >
              {{ f.label }}
            </button>
          }
        </div>
      </div>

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

      <!-- SKELETON STATE while API GET data is loading/missing -->
      @if (api.loading() || !api.overview()) {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-6 bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-3">
            <div class="gp-skeleton h-4 w-48"></div>
            @for (r of [1, 2, 3, 4]; track r) {
              <div class="rounded-xl border border-slate-100 p-3.5 space-y-2">
                <div class="flex justify-between">
                  <div class="gp-skeleton h-4 w-48"></div>
                  <div class="gp-skeleton h-4 w-16"></div>
                </div>
                <div class="gp-skeleton h-3 w-36"></div>
              </div>
            }
          </div>
          <div class="lg:col-span-6 bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-4">
            <div class="flex justify-between">
              <div class="gp-skeleton h-5 w-56"></div>
              <div class="gp-skeleton h-8 w-36"></div>
            </div>
            <div class="gp-skeleton h-24 w-full"></div>
            <div class="grid grid-cols-2 gap-3">
              <div class="gp-skeleton h-36 w-full"></div>
              <div class="gp-skeleton h-36 w-full"></div>
            </div>
          </div>
        </div>
        <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-3">
          <div class="gp-skeleton h-4 w-64"></div>
          <div class="gp-skeleton h-28 w-full"></div>
        </div>
      } @else {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-6 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            <div class="p-4 border-b border-[#e0e0e0] flex items-center justify-between">
              <span class="text-sm font-bold text-[#111827]">Auto-Discovered Endpoints</span>
              <span class="text-xs text-slate-500">{{ filteredContracts().length }} tracked</span>
            </div>

            <div class="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              @for (c of filteredContracts(); track c.id) {
                <button
                  type="button"
                  (click)="selectedId.set(c.id)"
                  class="w-full text-left p-4 hover:bg-slate-50 transition flex items-start justify-between gap-3 cursor-pointer"
                  [class]="activeContract()?.id === c.id ? 'bg-[#f5f9ff] border-l-4 border-l-[#204887]' : ''"
                >
                  <div class="space-y-1 min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[10px] font-bold">
                        {{ c.method }}
                      </span>
                      <span class="font-mono text-xs font-semibold text-[#111827] truncate">{{ c.pathPattern }}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 truncate">
                      Used on: {{ c.consumerRoutes.join(', ') }}
                    </div>
                  </div>

                  <div class="text-right shrink-0 space-y-1">
                    <span
                      class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                      [class]="statusPillClass(c.status)"
                    >
                      {{ c.status }}
                    </span>
                    <div class="text-[11px] font-mono text-slate-600">
                      P95 {{ c.p95LatencyMs }}ms &middot; {{ c.callCount }} calls
                    </div>
                  </div>
                </button>
              } @empty {
                <div class="p-8 text-center text-xs text-slate-500">
                  No API calls observed yet. Run Live SDK Self-Test on Overview or integrate the HttpInterceptor.
                </div>
              }
            </div>
          </div>

          <div class="lg:col-span-6 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            @if (activeContract(); as c) {
              <div class="p-4 border-b border-[#e0e0e0] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="font-mono text-sm font-bold text-[#111827]">{{ c.method }} {{ c.pathPattern }}</div>
                  <div class="text-[11px] text-slate-500">
                    Env: {{ c.environment.toUpperCase() }} &middot; Errors: {{ c.errorCount }}/{{ c.callCount }} &middot; Updated {{ c.lastSeenAt | date: 'shortTime' }}
                  </div>
                </div>
                <button
                  type="button"
                  (click)="approveBaseline(c.id)"
                  class="px-3 py-1.5 rounded-xl bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold transition cursor-pointer"
                >
                  Approve New Baseline
                </button>
              </div>

              <div class="p-4 space-y-4">
                @if (c.driftFields.length > 0) {
                  <div class="rounded-xl border border-rose-200 bg-rose-50 p-3.5 space-y-2">
                    <div class="text-xs font-bold text-rose-800">
                      Detected Schema Changes ({{ c.driftFields.length }})
                    </div>
                    @for (d of c.driftFields; track d.path) {
                      <div class="rounded-lg bg-white border border-rose-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span class="font-mono font-bold text-[#111827]">{{ d.path }}</span>
                          <span class="ml-2 text-[11px] font-semibold text-rose-700 uppercase">{{ d.kind }}</span>
                        </div>
                        <div class="font-mono text-[11px] text-slate-600">
                          expected <strong>{{ d.expected }}</strong> -> got <strong class="text-rose-700">{{ d.observed }}</strong>
                        </div>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    Live response structure matches the locked contract baseline.
                  </div>
                }

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div class="rounded-xl border border-[#e0e0e0] bg-slate-50 p-3 space-y-2">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Locked Baseline Shape
                    </div>
                    @for (item of c.baselineSchema | keyvalue; track item.key) {
                      <div class="flex items-center justify-between text-xs border-b border-[#e0e0e0] pb-1">
                        <span class="font-mono text-slate-800">{{ item.key }}</span>
                        <span class="font-mono text-[11px] text-[#204887]">
                          {{ item.value.type }}{{ item.value.nullable ? '?' : '' }}
                        </span>
                      </div>
                    } @empty {
                      <p class="text-[11px] text-slate-500">No baseline fields recorded yet.</p>
                    }
                  </div>

                  <div class="rounded-xl border border-[#e0e0e0] bg-slate-50 p-3 space-y-2">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Latest Live 200 OK Shape
                    </div>
                    @for (item of c.latestSchema | keyvalue; track item.key) {
                      <div class="flex items-center justify-between text-xs border-b border-[#e0e0e0] pb-1">
                        <span class="font-mono text-slate-800">{{ item.key }}</span>
                        <span class="font-mono text-[11px] text-slate-700">
                          {{ item.value.type }}
                          @if (item.value.enumValues?.length) {
                            ({{ item.value.enumValues?.join('|') }})
                          }
                        </span>
                      </div>
                    } @empty {
                      <p class="text-[11px] text-slate-500">Waiting for 200 OK response sample.</p>
                    }
                  </div>
                </div>
              </div>
            } @else {
              <div class="p-10 text-center text-xs text-slate-500">
                Select an endpoint to inspect its locked JSON shape and live latency profile.
              </div>
            }
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
          <div class="p-4 border-b border-[#e0e0e0]">
            <h2 class="text-sm font-bold text-[#111827]">Screen Freeze (INP), Rage-Clicks &amp; API Waterfall Depth</h2>
            <p class="text-[11px] text-slate-500">Identifies heavy screens firing sequential requests or blocking the main thread.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-[#e0e0e0] text-slate-600">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">Route</th>
                  <th class="px-4 py-2.5 font-semibold">Max INP / Stall</th>
                  <th class="px-4 py-2.5 font-semibold">Rage Clicks</th>
                  <th class="px-4 py-2.5 font-semibold">Max API Waterfall</th>
                  <th class="px-4 py-2.5 font-semibold">Avg JS Heap</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (s of api.overview()?.screenPerf ?? []; track s.route) {
                  <tr class="hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-mono font-semibold text-slate-800">{{ s.route }}</td>
                    <td class="px-4 py-2.5">
                      <span
                        class="px-2 py-0.5 rounded text-[11px] font-semibold"
                        [class]="s.maxInpMs >= 250 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'"
                      >
                        {{ s.maxInpMs }} ms
                      </span>
                    </td>
                    <td class="px-4 py-2.5 font-semibold" [class]="s.rageClickCount > 0 ? 'text-rose-700' : 'text-slate-600'">
                      {{ s.rageClickCount }}
                    </td>
                    <td class="px-4 py-2.5 text-slate-700">{{ s.waterfallMaxDepth }} calls / view</td>
                    <td class="px-4 py-2.5 text-slate-700">{{ s.avgJsHeapMb }} MB</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="px-4 py-5 text-center text-slate-500">No route performance observations yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `,
})
export class ContractsComponent implements OnInit {
  protected readonly api = inject(PulseApiService);

  protected readonly filters: Array<{ key: 'all' | 'drifted' | 'slow' | 'failing'; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'drifted', label: '200 Drift' },
    { key: 'slow', label: 'Slow P95' },
    { key: 'failing', label: 'Failing' },
  ];

  protected readonly statusFilter = signal<'all' | 'drifted' | 'slow' | 'failing'>('all');
  protected readonly selectedId = signal<string | null>(null);

  protected readonly filteredContracts = computed(() => {
    const list = this.api.overview()?.contracts ?? [];
    const f = this.statusFilter();
    return f === 'all' ? list : list.filter((c) => c.status === f);
  });

  protected readonly activeContract = computed<ApiContractRecord | null>(() => {
    const list = this.filteredContracts();
    const id = this.selectedId();
    return (id ? list.find((c) => c.id === id) : null) ?? list[0] ?? null;
  });

  public ngOnInit(): void {
    if (!this.api.overview()) {
      void this.api.refreshOverview();
    }
  }

  protected approveBaseline(id: string): void {
    this.api.approveContractBaseline(id).subscribe();
  }

  protected statusPillClass(status: ApiContractRecord['status']): string {
    if (status === 'drifted' || status === 'failing') {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (status === 'slow') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
}
