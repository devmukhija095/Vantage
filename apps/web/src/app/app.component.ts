import { Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { VantageApiService } from './core/services/vantage-api.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
      <header class="border-b border-slate-800 bg-[#0d1322]/90 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <span class="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400 font-bold border border-sky-500/30">
            V
          </span>
          <div>
            <div class="font-semibold tracking-tight text-slate-100 leading-none">Vantage</div>
            <div class="text-[11px] text-slate-400 mt-0.5">Multi-Agent Tech & Career Radar</div>
          </div>
        </div>

        <nav class="flex items-center gap-2 text-xs font-medium">
          <a
            routerLink="/"
            routerLinkActive="bg-sky-500/20 text-sky-300 border-sky-500/40"
            [routerLinkActiveOptions]="{ exact: true }"
            class="px-3 py-1.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/70 transition"
          >
            Mission Control
          </a>
          <a
            routerLink="/vault"
            routerLinkActive="bg-sky-500/20 text-sky-300 border-sky-500/40"
            class="px-3 py-1.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/70 transition"
          >
            Reports Vault
          </a>
          <a
            routerLink="/onboarding"
            routerLinkActive="bg-sky-500/20 text-sky-300 border-sky-500/40"
            class="px-3 py-1.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/70 transition"
          >
            Stack & Profile
          </a>
          <span
            class="ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border"
            [class]="
              api.wsConnected()
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            "
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              [class]="api.wsConnected() ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'"
            ></span>
            {{ api.wsConnected() ? 'Live' : 'Reconnecting' }}
          </span>
        </nav>
      </header>

      <main class="flex-1 min-h-0">
        <router-outlet />
      </main>
    </div>
  `,
})
export class AppComponent implements OnInit {
  protected readonly api = inject(VantageApiService);

  public ngOnInit(): void {
    this.api.connectMissionControlWs();
  }
}
