import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ArchitectureNode } from '@vantage/shared';
import { PulseApiService } from '../../core/services/pulse-api.service';

@Component({
  selector: 'app-architecture',
  standalone: true,
  imports: [DatePipe, FormsModule],
  template: `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div class="bg-white rounded-2xl border border-[#e0e0e0] p-4 shadow-xs space-y-3">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 class="text-lg font-bold text-[#111827]">Architecture Map, Role Guards &amp; Bus Factor</h1>
            <p class="text-xs text-slate-500">
              Strictly read-only TypeScript AST + Git history scan across your Angular repository.
            </p>
          </div>
          @if (api.overview()?.latestScan; as scan) {
            <div class="text-xs text-slate-500">
              Last scanned {{ scan.scannedAt | date: 'medium' }} &middot;
              <span class="font-mono text-slate-700">{{ scan.commitHash }}</span>
            </div>
          }
        </div>

        <div class="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            [(ngModel)]="repoPathInput"
            placeholder="D:\\Vantage\\apps\\web or local Angular repository path"
            class="flex-1 rounded-xl border border-[#d9d9d9] bg-white px-3.5 py-2 text-xs font-mono text-[#111827] outline-none focus:border-[#204887] focus:ring-2 focus:ring-[#e5efff]"
          />
          <button
            type="button"
            (click)="scanRepo()"
            [disabled]="scanning()"
            class="px-4 py-2 rounded-xl bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold disabled:opacity-50 transition shrink-0 cursor-pointer"
          >
            {{ scanning() ? 'Scanning AST + Git...' : 'Run AST & Git Scan' }}
          </button>
        </div>

        @if (api.overview()?.latestScan?.deployDiff; as diff) {
          <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] px-3.5 py-2 text-xs text-[#183462] flex flex-wrap items-center gap-4">
            <span class="font-bold">Deploy Sync Diff:</span>
            <span>+{{ diff.addedRoutes.length }} routes added</span>
            <span>-{{ diff.removedRoutes.length }} routes removed</span>
            <span>RxJS Leak delta: {{ diff.leakDelta >= 0 ? '+' + diff.leakDelta : diff.leakDelta }}</span>
            <span>Guard Gap delta: {{ diff.guardGapDelta >= 0 ? '+' + diff.guardGapDelta : diff.guardGapDelta }}</span>
          </div>
        }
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

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          (click)="activeTab.set('graph')"
          class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
          [class]="activeTab() === 'graph' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
        >
          Dependency &amp; Blast-Radius Graph
        </button>
        <button
          type="button"
          (click)="activeTab.set('guards')"
          class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
          [class]="activeTab() === 'guards' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
        >
          Role-Guard Security Matrix ({{ api.overview()?.latestScan?.architecture?.routeMatrix?.length || 0 }})
        </button>
        <button
          type="button"
          (click)="activeTab.set('bus')"
          class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer"
          [class]="activeTab() === 'bus' ? 'bg-[#204887] text-white border-[#204887]' : 'bg-white text-slate-700 border-[#e0e0e0] hover:bg-slate-50'"
        >
          Git Bus-Factor Heatmap ({{ api.overview()?.latestScan?.architecture?.busFactor?.length || 0 }})
        </button>
      </div>

      <!-- SKELETON STATE while initial GET or live AST scan is running -->
      @if (api.loading() || !api.overview() || scanning()) {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-4 bg-white rounded-2xl border border-[#e0e0e0] p-4 space-y-3 shadow-xs">
            <div class="gp-skeleton h-8 w-full"></div>
            @for (n of [1, 2, 3, 4, 5]; track n) {
              <div class="gp-skeleton h-11 w-full"></div>
            }
          </div>
          <div class="lg:col-span-8 bg-white rounded-2xl border border-[#e0e0e0] p-5 space-y-4 shadow-xs">
            <div class="gp-skeleton h-6 w-64"></div>
            <div class="grid grid-cols-3 gap-4 pt-2">
              <div class="gp-skeleton h-40 w-full"></div>
              <div class="gp-skeleton h-40 w-full"></div>
              <div class="gp-skeleton h-40 w-full"></div>
            </div>
          </div>
        </div>
      } @else {
        @if (activeTab() === 'graph') {
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div class="lg:col-span-4 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
              <div class="p-3 border-b border-[#e0e0e0]">
                <input
                  type="text"
                  [(ngModel)]="nodeQuery"
                  placeholder="Search route, service, or API..."
                  class="w-full rounded-xl border border-[#e0e0e0] bg-slate-50 px-3 py-1.5 text-xs text-[#111827] outline-none focus:border-[#204887]"
                />
              </div>
              <div class="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                @for (node of filteredNodes(); track node.id) {
                  <button
                    type="button"
                    (click)="selectedNodeId.set(node.id)"
                    class="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition flex items-center justify-between gap-2 cursor-pointer"
                    [class]="focusedNode()?.id === node.id ? 'bg-[#f5f9ff]' : ''"
                  >
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-[#111827] truncate">{{ node.label }}</div>
                      @if (node.filePath) {
                        <div class="text-[10px] font-mono text-slate-500 truncate">{{ node.filePath }}</div>
                      }
                    </div>
                    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase shrink-0">
                      {{ node.kind }}
                    </span>
                  </button>
                } @empty {
                  <div class="p-6 text-center text-xs text-slate-500">Run AST scan to populate dependency graph.</div>
                }
              </div>
            </div>

            <div class="lg:col-span-8 bg-white rounded-2xl border border-[#e0e0e0] shadow-xs p-5 space-y-4">
              @if (focusedNode(); as node) {
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span class="text-[11px] font-bold uppercase text-[#204887]">Selected {{ node.kind }}</span>
                    <h2 class="text-base font-bold text-[#111827]">{{ node.label }}</h2>
                  </div>
                  <div class="text-xs text-slate-500">
                    {{ upstreamNodes().length }} upstream caller(s) &middot; {{ downstreamNodes().length }} downstream target(s)
                  </div>
                </div>

                <div class="rounded-2xl border border-[#e0e0e0] bg-slate-50/80 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                  <div class="space-y-2">
                    <div class="text-[11px] font-bold uppercase text-slate-500">Upstream Impact (Callers)</div>
                    @for (u of upstreamNodes(); track u.id) {
                      <button
                        type="button"
                        (click)="selectedNodeId.set(u.id)"
                        class="w-full text-left rounded-xl border border-[#e0e0e0] bg-white hover:border-[#204887]/40 px-3 py-2 text-xs transition shadow-2xs cursor-pointer"
                      >
                        <div class="font-semibold text-[#111827] truncate">{{ u.label }}</div>
                        <div class="text-[10px] text-slate-500 uppercase">{{ u.kind }}</div>
                      </button>
                    } @empty {
                      <div class="rounded-xl border border-dashed border-[#d9d9d9] px-3 py-4 text-center text-[11px] text-slate-400">
                        Entry node (no upstream)
                      </div>
                    }
                  </div>

                  <div class="rounded-2xl border-2 border-[#204887] bg-white p-4 text-center shadow-sm space-y-1">
                    <span class="px-2 py-0.5 rounded-full bg-[#e5efff] text-[#204887] text-[10px] font-bold uppercase">
                      {{ node.kind }}
                    </span>
                    <div class="text-sm font-bold text-[#111827] break-all">{{ node.label }}</div>
                    @if (node.filePath) {
                      <div class="text-[10px] font-mono text-slate-500 break-all">{{ node.filePath }}</div>
                    }
                  </div>

                  <div class="space-y-2">
                    <div class="text-[11px] font-bold uppercase text-slate-500">Downstream Dependencies</div>
                    @for (d of downstreamNodes(); track d.id) {
                      <button
                        type="button"
                        (click)="selectedNodeId.set(d.id)"
                        class="w-full text-left rounded-xl border border-[#e0e0e0] bg-white hover:border-[#204887]/40 px-3 py-2 text-xs transition shadow-2xs cursor-pointer"
                      >
                        <div class="font-semibold text-[#111827] truncate">{{ d.label }}</div>
                        <div class="text-[10px] text-slate-500 uppercase">{{ d.kind }}</div>
                      </button>
                    } @empty {
                      <div class="rounded-xl border border-dashed border-[#d9d9d9] px-3 py-4 text-center text-[11px] text-slate-400">
                        Leaf dependency
                      </div>
                    }
                  </div>
                </div>
              } @else {
                <div class="p-10 text-center text-xs text-slate-500">
                  Click <strong>Run AST &amp; Git Scan</strong> above to visualize Routes, Services, Guards, and API endpoints.
                </div>
              }
            </div>
          </div>
        }

        @if (activeTab() === 'guards') {
          <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-[#e0e0e0] text-slate-600">
                  <tr>
                    <th class="px-4 py-3 font-semibold">Route Path</th>
                    <th class="px-4 py-3 font-semibold">Guards</th>
                    <th class="px-4 py-3 font-semibold">Target</th>
                    <th class="px-4 py-3 font-semibold">Source File</th>
                    <th class="px-4 py-3 font-semibold">Security Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (r of api.overview()?.latestScan?.architecture?.routeMatrix ?? []; track $index) {
                    <tr class="hover:bg-slate-50">
                      <td class="px-4 py-2.5 font-mono font-semibold text-[#111827]">/{{ r.routePath.replace('/', '') }}</td>
                      <td class="px-4 py-2.5 font-mono text-[11px] text-slate-700">{{ r.guards.join(', ') || 'None' }}</td>
                      <td class="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-xs truncate">{{ r.target }}</td>
                      <td class="px-4 py-2.5 font-mono text-[11px] text-slate-500">{{ r.filePath }}</td>
                      <td class="px-4 py-2.5">
                        <span
                          class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                          [class]="
                            r.status === 'unprotected'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : r.status === 'protected'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-[#e0e0e0]'
                          "
                        >
                          {{ r.status === 'unprotected' ? 'Guard Gap' : r.status === 'protected' ? 'Protected' : 'Public' }}
                        </span>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="px-4 py-6 text-center text-slate-500">No route definitions scanned yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }

        @if (activeTab() === 'bus') {
          <div class="bg-white rounded-2xl border border-[#e0e0e0] shadow-xs overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-[#e0e0e0] text-slate-600">
                  <tr>
                    <th class="px-4 py-3 font-semibold">Module / File</th>
                    <th class="px-4 py-3 font-semibold">Commits</th>
                    <th class="px-4 py-3 font-semibold">Authors</th>
                    <th class="px-4 py-3 font-semibold">Primary Owner</th>
                    <th class="px-4 py-3 font-semibold">Risk</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (b of api.overview()?.latestScan?.architecture?.busFactor ?? []; track b.filePath) {
                    <tr class="hover:bg-slate-50">
                      <td class="px-4 py-2.5 font-mono text-[11px] text-[#111827]">{{ b.filePath }}</td>
                      <td class="px-4 py-2.5 text-slate-700">{{ b.totalCommits }}</td>
                      <td class="px-4 py-2.5 text-slate-700">{{ b.authorCount }}</td>
                      <td class="px-4 py-2.5 text-slate-700">{{ b.topAuthor }} ({{ b.topAuthorSharePct }}%)</td>
                      <td class="px-4 py-2.5">
                        <span
                          class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border"
                          [class]="
                            b.risk === 'single_owner'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          "
                        >
                          {{ b.risk === 'single_owner' ? 'Single Owner Risk' : b.risk === 'low_redundancy' ? 'Low Redundancy' : 'Healthy' }}
                        </span>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="px-4 py-6 text-center text-slate-500">No git commit history inspected yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class ArchitectureComponent implements OnInit {
  protected readonly api = inject(PulseApiService);

  protected repoPathInput = '';
  protected nodeQuery = '';
  protected readonly scanning = signal<boolean>(false);
  protected readonly activeTab = signal<'graph' | 'guards' | 'bus'>('graph');
  protected readonly selectedNodeId = signal<string | null>(null);

  protected readonly filteredNodes = computed(() => {
    const nodes = this.api.overview()?.latestScan?.architecture?.nodes ?? [];
    const q = this.nodeQuery.trim().toLowerCase();
    return q ? nodes.filter((n) => n.label.toLowerCase().includes(q) || n.kind.includes(q)) : nodes;
  });

  protected readonly focusedNode = computed<ArchitectureNode | null>(() => {
    const nodes = this.api.overview()?.latestScan?.architecture?.nodes ?? [];
    const id = this.selectedNodeId();
    return (id ? nodes.find((n) => n.id === id) : null) ?? nodes[0] ?? null;
  });

  protected readonly upstreamNodes = computed(() => {
    const node = this.focusedNode();
    const scan = this.api.overview()?.latestScan?.architecture;
    if (!node || !scan) return [];
    const map = new Map(scan.nodes.map((n) => [n.id, n]));
    const ids = Array.from(new Set(scan.edges.filter((e) => e.to === node.id).map((e) => e.from)));
    return ids.map((id) => map.get(id)).filter((x): x is ArchitectureNode => Boolean(x));
  });

  protected readonly downstreamNodes = computed(() => {
    const node = this.focusedNode();
    const scan = this.api.overview()?.latestScan?.architecture;
    if (!node || !scan) return [];
    const map = new Map(scan.nodes.map((n) => [n.id, n]));
    const ids = Array.from(new Set(scan.edges.filter((e) => e.from === node.id).map((e) => e.to)));
    return ids.map((id) => map.get(id)).filter((x): x is ArchitectureNode => Boolean(x));
  });

  constructor() {
    effect(() => {
      const p = this.api.overview()?.project?.repoPath;
      if (p && !this.repoPathInput) {
        this.repoPathInput = p;
      }
    });
  }

  public ngOnInit(): void {
    if (!this.api.overview()) {
      void this.api.refreshOverview();
    }
  }

  protected scanRepo(): void {
    this.scanning.set(true);
    this.api.triggerRepoScan(this.repoPathInput.trim() || undefined).subscribe({
      next: () => this.scanning.set(false),
      error: () => this.scanning.set(false),
    });
  }
}
