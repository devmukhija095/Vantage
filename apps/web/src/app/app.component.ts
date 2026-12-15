import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  GravitonPulseClient,
  getAngularIntegrationSnippet,
  initGravitonPulse,
} from '@graviton/pulse-sdk';
import { filter } from 'rxjs';
import { AuthService } from './core/services/auth.service';
import { PulseApiService } from './core/services/pulse-api.service';
import { GravitonSplashComponent } from './shared/splash/splash.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    FormsModule,
    GravitonSplashComponent,
  ],
  template: `
    @if (refreshSplashActive()) {
      <app-graviton-splash
        mode="app"
        message="Connecting to workspace…"
        [beatMs]="3250"
        [ready]="!api.loading()"
        (completed)="dismissRefreshSplash()"
      />
    }

    <div class="min-h-screen bg-[#f6f6f6] text-[#111827] flex flex-col">
      @if (auth.user(); as currentUser) {
        <!-- Fixed Light Top Header (matching Graviton New UI header) -->
        <header class="sticky top-0 z-30 h-14 border-b border-[#e0e0e0] bg-white px-4 sm:px-5 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <button
              type="button"
              (click)="mobileNavOpen.set(!mobileNavOpen())"
              aria-label="Toggle sidebar"
              class="lg:hidden h-9 w-9 rounded-lg border border-[#e0e0e0] bg-white hover:bg-[#f5f9ff] text-[#204887] flex items-center justify-center cursor-pointer"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <a routerLink="/" class="flex items-center gap-2.5">
              <svg
                data-app-header-logo
                width="120"
                height="14"
                viewBox="0 0 156 18"
                fill="none"
                aria-label="GRAVITON"
                class="w-[120px] h-[14px] shrink-0"
              >
                <path
                  d="M9.16775 17.192C7.87175 17.192 6.67975 16.984 5.59175 16.568C4.50375 16.136 3.55975 15.536 2.75975 14.768C1.95975 13.984 1.33575 13.072 0.887751 12.032C0.439751 10.992 0.215751 9.848 0.215751 8.6C0.215751 7.352 0.439751 6.208 0.887751 5.168C1.33575 4.128 1.95975 3.224 2.75975 2.456C3.57575 1.672 4.52775 1.072 5.61575 0.655999C6.70375 0.224 7.90375 0.0079999 9.21575 0.0079999C10.5438 0.0079999 11.7598 0.224 12.8638 0.655999C13.9678 1.088 14.9038 1.736 15.6718 2.6L14.1838 4.088C13.4958 3.416 12.7438 2.928 11.9278 2.624C11.1278 2.304 10.2558 2.144 9.31175 2.144C8.35175 2.144 7.45575 2.304 6.62375 2.624C5.80775 2.944 5.09575 3.392 4.48775 3.968C3.89575 4.544 3.43175 5.232 3.09575 6.032C2.77575 6.816 2.61575 7.672 2.61575 8.6C2.61575 9.512 2.77575 10.368 3.09575 11.168C3.43175 11.952 3.89575 12.64 4.48775 13.232C5.09575 13.808 5.80775 14.256 6.62375 14.576C7.43975 14.896 8.32775 15.056 9.28775 15.056C10.1838 15.056 11.0398 14.92 11.8558 14.648C12.6878 14.36 13.4558 13.888 14.1598 13.232L15.5278 15.056C14.6958 15.76 13.7198 16.296 12.5998 16.664C11.4958 17.016 10.3518 17.192 9.16775 17.192ZM13.2238 14.744V8.504H15.5278V15.056L13.2238 14.744ZM24.2028 17V0.199999H30.7548C32.2268 0.199999 33.4828 0.431999 34.5228 0.896C35.5628 1.36 36.3628 2.032 36.9228 2.912C37.4828 3.792 37.7628 4.84 37.7628 6.056C37.7628 7.272 37.4828 8.32 36.9228 9.2C36.3628 10.064 35.5628 10.728 34.5228 11.192C33.4828 11.656 32.2268 11.888 30.7548 11.888H25.5228L26.6028 10.784V17H24.2028ZM35.4348 17L31.1628 10.904H33.7308L38.0508 17H35.4348ZM26.6028 11.024L25.5228 9.848H30.6828C32.2188 9.848 33.3788 9.52 34.1628 8.864C34.9628 8.192 35.3628 7.256 35.3628 6.056C35.3628 4.856 34.9628 3.928 34.1628 3.272C33.3788 2.616 32.2188 2.288 30.6828 2.288H25.5228L26.6028 1.088V11.024ZM43.1763 17L50.7843 0.199999H53.1603L60.7923 17H58.2723L51.4803 1.544H52.4403L45.6483 17H43.1763ZM46.4163 12.8L47.0643 10.88H56.5203L57.2163 12.8H46.4163ZM71.3358 17L63.9438 0.199999H66.5358L73.3278 15.704H71.8398L78.6798 0.199999H81.0798L73.7118 17H71.3358ZM87.3022 17V0.199999H89.7022V17H87.3022ZM102.148 17V2.288H96.3879V0.199999H110.284V2.288H104.524V17H102.148ZM124.327 17.192C123.047 17.192 121.855 16.976 120.751 16.544C119.663 16.112 118.719 15.512 117.919 14.744C117.119 13.96 116.495 13.048 116.047 12.008C115.599 10.968 115.375 9.832 115.375 8.6C115.375 7.368 115.599 6.232 116.047 5.192C116.495 4.152 117.119 3.248 117.919 2.48C118.719 1.696 119.663 1.088 120.751 0.655999C121.839 0.224 123.031 0.0079999 124.327 0.0079999C125.607 0.0079999 126.783 0.224 127.855 0.655999C128.943 1.072 129.887 1.672 130.687 2.456C131.503 3.224 132.127 4.128 132.559 5.168C133.007 6.208 133.231 7.352 133.231 8.6C133.231 9.848 133.007 10.992 132.559 12.032C132.127 13.072 131.503 13.984 130.687 14.768C129.887 15.536 128.943 16.136 127.855 16.568C126.783 16.984 125.607 17.192 124.327 17.192ZM124.327 15.056C125.255 15.056 126.111 14.896 126.895 14.576C127.695 14.256 128.383 13.808 128.959 13.232C129.551 12.64 130.007 11.952 130.327 11.168C130.663 10.384 130.831 9.528 130.831 8.6C130.831 7.672 130.663 6.816 130.327 6.032C130.007 5.248 129.551 4.568 128.959 3.992C128.383 3.4 127.695 2.944 126.895 2.624C126.111 2.304 125.255 2.144 124.327 2.144C123.383 2.144 122.511 2.304 121.711 2.624C120.927 2.944 120.239 3.4 119.647 3.992C119.055 4.568 118.591 5.248 118.255 6.032C117.935 6.816 117.775 7.672 117.775 8.6C117.775 9.528 117.935 10.384 118.255 11.168C118.591 11.952 119.055 12.64 119.647 13.232C120.239 13.808 120.927 14.256 121.711 14.576C122.511 14.896 123.383 15.056 124.327 15.056ZM140.98 17V0.199999H142.948L154.06 14H153.028V0.199999H155.428V17H153.46L142.348 3.2H143.38V17H140.98Z"
                  fill="#204887"
                />
              </svg>
              <span class="px-2 py-0.5 rounded-md bg-[#e5efff] text-[#204887] text-[10px] font-bold">
                PULSE
              </span>
            </a>
          </div>

          <div class="flex items-center gap-2.5 text-xs">
            <button
              type="button"
              (click)="api.sdkModalOpen.set(true)"
              class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#f5f9ff] border border-[#e0e0e0] font-semibold text-[#204887] transition cursor-pointer"
            >
              <span>SDK &amp; Webhook</span>
            </button>

            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border"
              [class]="
                api.wsConnected()
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              "
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                [class]="api.wsConnected() ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'"
              ></span>
              {{ api.wsConnected() ? 'Live' : 'Connecting' }}
            </span>

            <div class="flex items-center gap-2 pl-2 border-l border-[#e0e0e0]">
              <span class="h-8 w-8 rounded-lg bg-[#2f4b7c] text-white font-semibold text-xs flex items-center justify-center">
                {{ userInitials() }}
              </span>
              <span class="hidden md:inline text-xs font-medium text-[#4b5563]">
                {{ currentUser.email }}
              </span>
              <button
                type="button"
                (click)="auth.signOut()"
                class="px-2.5 py-1.5 rounded-lg border border-[#d9d9d9] bg-white hover:bg-[#f5f9ff] text-xs font-semibold text-[#4b5563] hover:text-[#204887] transition cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>
        </header>

        <!-- Fixed Sidebar + Scrollable Content Shell matching Graviton New UI -->
        <div class="flex-1 flex min-h-0 relative">
          @if (mobileNavOpen()) {
            <div
              class="fixed inset-0 z-30 bg-slate-900/15 lg:hidden"
              (click)="mobileNavOpen.set(false)"
            ></div>
          }

          <!-- Left Sidebar Rail (Upper 4 Core Features pinned cleanly at top) -->
          <aside
            class="fixed lg:sticky top-14 z-40 h-[calc(100vh-3.5rem)] bg-white border-r border-[#e0e0e0] flex flex-col justify-between transition-all duration-200 shrink-0"
            [class]="
              (mobileNavOpen() ? 'translate-x-0 ' : '-translate-x-full lg:translate-x-0 ') +
              (sidebarCompact() ? 'w-[84px]' : 'w-60')
            "
          >
            <!-- UPPER: 4 Primary Features in Sidebar -->
            <div class="p-2.5 space-y-1.5 overflow-y-auto">
              <div
                class="px-2 pt-1 pb-1.5 flex items-center"
                [class]="sidebarCompact() ? 'justify-center' : 'justify-between'"
              >
                @if (!sidebarCompact()) {
                  <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Modules
                  </span>
                }
                <button
                  type="button"
                  (click)="sidebarCompact.set(!sidebarCompact())"
                  [title]="sidebarCompact() ? 'Expand sidebar' : 'Compact rail'"
                  class="hidden lg:inline-flex h-6 w-6 rounded-md hover:bg-[#f5f9ff] text-[#4b5563] hover:text-[#204887] items-center justify-center cursor-pointer"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    @if (sidebarCompact()) {
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                    } @else {
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
                    }
                  </svg>
                </button>
              </div>

              <nav class="space-y-1">
                <!-- Feature 1: Overview & Replay -->
                <a
                  routerLink="/"
                  routerLinkActive="gp-nav-active"
                  #rla1="routerLinkActive"
                  [routerLinkActiveOptions]="{ exact: true }"
                  (click)="mobileNavOpen.set(false)"
                  class="group flex items-center gap-3 rounded-lg transition font-medium"
                  [class]="
                    (sidebarCompact() ? 'flex-col py-2.5 px-1 text-center gap-1 ' : 'px-3 py-2.5 text-xs ') +
                    (rla1.isActive
                      ? 'bg-[#204887] text-white font-semibold shadow-2xs'
                      : 'text-[#4b5563] hover:bg-[#f5f9ff] hover:text-[#204887]')
                  "
                >
                  <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 12h3l3-7 4 14 3-7h5" />
                  </svg>
                  <span [class]="sidebarCompact() ? 'text-[10px] leading-tight' : 'truncate'">
                    Overview &amp; Replay
                  </span>
                </a>

                <!-- Feature 2: API Radar -->
                <a
                  routerLink="/contracts"
                  routerLinkActive="gp-nav-active"
                  #rla2="routerLinkActive"
                  (click)="mobileNavOpen.set(false)"
                  class="group flex items-center gap-3 rounded-lg transition font-medium"
                  [class]="
                    (sidebarCompact() ? 'flex-col py-2.5 px-1 text-center gap-1 ' : 'px-3 py-2.5 text-xs ') +
                    (rla2.isActive
                      ? 'bg-[#204887] text-white font-semibold shadow-2xs'
                      : 'text-[#4b5563] hover:bg-[#f5f9ff] hover:text-[#204887]')
                  "
                >
                  <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3a9 9 0 109 9m-9-4a5 5 0 015 5m-5-1v.01" />
                  </svg>
                  <span [class]="sidebarCompact() ? 'text-[10px] leading-tight' : 'truncate'">
                    API Radar
                  </span>
                </a>

                <!-- Feature 3: Architecture Map -->
                <a
                  routerLink="/architecture"
                  routerLinkActive="gp-nav-active"
                  #rla3="routerLinkActive"
                  (click)="mobileNavOpen.set(false)"
                  class="group flex items-center gap-3 rounded-lg transition font-medium"
                  [class]="
                    (sidebarCompact() ? 'flex-col py-2.5 px-1 text-center gap-1 ' : 'px-3 py-2.5 text-xs ') +
                    (rla3.isActive
                      ? 'bg-[#204887] text-white font-semibold shadow-2xs'
                      : 'text-[#4b5563] hover:bg-[#f5f9ff] hover:text-[#204887]')
                  "
                >
                  <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 6h4v4H6V6zm8 8h4v4h-4v-4zM6 14h4v4H6v-4zm4-6h4m-4 8h4M8 10v4" />
                  </svg>
                  <span [class]="sidebarCompact() ? 'text-[10px] leading-tight' : 'truncate'">
                    Architecture Map
                  </span>
                </a>

                <!-- Feature 4: Code & Release Patrol -->
                <a
                  routerLink="/patrol"
                  routerLinkActive="gp-nav-active"
                  #rla4="routerLinkActive"
                  (click)="mobileNavOpen.set(false)"
                  class="group flex items-center gap-3 rounded-lg transition font-medium"
                  [class]="
                    (sidebarCompact() ? 'flex-col py-2.5 px-1 text-center gap-1 ' : 'px-3 py-2.5 text-xs ') +
                    (rla4.isActive
                      ? 'bg-[#204887] text-white font-semibold shadow-2xs'
                      : 'text-[#4b5563] hover:bg-[#f5f9ff] hover:text-[#204887]')
                  "
                >
                  <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z" />
                  </svg>
                  <span [class]="sidebarCompact() ? 'text-[10px] leading-tight' : 'truncate'">
                    Code Patrol
                  </span>
                </a>
              </nav>
            </div>

            <!-- LOWER: Quick SDK Connect & Privacy Badge -->
            <div class="p-2.5 border-t border-[#e0e0e0] space-y-2">
              <button
                type="button"
                (click)="api.sdkModalOpen.set(true); mobileNavOpen.set(false)"
                class="w-full flex items-center justify-center gap-2 rounded-lg bg-[#e5efff] hover:bg-[#d7e6ff] text-[#204887] font-semibold py-2 px-2.5 text-xs transition cursor-pointer"
              >
                <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                @if (!sidebarCompact()) {
                  <span>SDK &amp; Webhook</span>
                }
              </button>
              @if (!sidebarCompact()) {
                <div class="px-2 py-1 text-[10px] text-[#4b5563] flex items-center justify-between">
                  <span>PII Masking</span>
                  <span class="font-semibold text-emerald-700">Active</span>
                </div>
              }
            </div>
          </aside>

          <!-- Main Content Canvas -->
          <main class="flex-1 min-w-0">
            <router-outlet />
          </main>
        </div>
      } @else {
        <main class="flex-1 min-h-0">
          <router-outlet />
        </main>
      }

      <!-- Light SDK & Deploy Webhook Setup Modal -->
      @if (api.sdkModalOpen()) {
        <div class="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div class="w-full max-w-2xl bg-white rounded-2xl border border-[#e0e0e0] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div class="p-5 border-b border-[#e0e0e0] flex items-center justify-between gap-3">
              <div>
                <h2 class="text-base font-bold text-[#111827]">SDK &amp; Auto-Deploy Webhook Setup</h2>
                <p class="text-xs text-[#4b5563]">
                  Zero-PII Angular SDK + Bitbucket deploy hook to auto-update routes &amp; API schemas after every deployment.
                </p>
              </div>
              <button
                type="button"
                (click)="api.sdkModalOpen.set(false)"
                class="px-3 py-1.5 rounded-lg border border-[#d9d9d9] text-xs font-semibold text-[#4b5563] hover:bg-[#f5f9ff] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div class="p-5 overflow-y-auto space-y-5">
              <div class="rounded-xl border border-[#204887]/20 bg-[#f5f9ff] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div class="text-xs">
                  <div class="font-semibold text-[#111827]">Project Ingestion Key</div>
                  <div class="font-mono text-[#204887] font-semibold mt-0.5">{{ projectKey() }}</div>
                </div>
                <button
                  type="button"
                  (click)="sendLiveSdkPing()"
                  class="px-3 py-1.5 rounded-lg bg-[#204887] hover:bg-[#183462] text-white text-xs font-semibold transition cursor-pointer"
                >
                  {{ pingStatus() || 'Verify Live SDK Ping' }}
                </button>
              </div>

              <div class="space-y-1.5">
                <div class="text-xs font-bold text-[#111827]">
                  1. Drop into Frontend App (ErrorHandler + HttpInterceptor)
                </div>
                <pre class="rounded-xl border border-[#e0e0e0] bg-[#f8fafc] p-3.5 text-[11px] font-mono text-[#111827] overflow-x-auto">{{ sdkSnippet() }}</pre>
              </div>

              <div class="space-y-1.5">
                <div class="text-xs font-bold text-[#111827]">
                  2. Call After Deploy in Bitbucket Pipeline (Auto-Syncs New/Deleted Routes)
                </div>
                <pre class="rounded-xl border border-[#e0e0e0] bg-[#f8fafc] p-3.5 text-[11px] font-mono text-[#111827] overflow-x-auto">curl -X POST "{{ api.getApiOrigin() }}/api/pulse/webhooks/deploy" \
  -H "Content-Type: application/json" \
  -d '&#123;"projectKey":"{{ projectKey() }}","environment":"uat","version":"$BITBUCKET_TAG","commitHash":"$BITBUCKET_COMMIT","runScan":true&#125;'</pre>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class AppComponent implements OnInit, OnDestroy {
  protected readonly api = inject(PulseApiService);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly pingStatus = signal<string>('');
  protected readonly sidebarCompact = signal<boolean>(false);
  protected readonly mobileNavOpen = signal<boolean>(false);
  protected readonly refreshSplashActive = signal<boolean>(false);
  private selfSdkClient: GravitonPulseClient | null = null;
  private refreshSafetyTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly userInitials = computed(() => {
    const u = this.auth.user();
    const source = u?.fullName || u?.email || 'GP';
    return source.slice(0, 2).toUpperCase();
  });

  protected readonly projectKey = computed(
    () => this.api.overview()?.project?.projectKey || 'gp_live_graviton_default',
  );

  protected readonly sdkSnippet = computed(() =>
    getAngularIntegrationSnippet({
      apiEndpoint: this.api.getApiOrigin(),
      projectKey: this.projectKey(),
      environment: 'uat',
    }),
  );

  constructor() {
    if (this.shouldPlayLoggedInRefreshSplash()) {
      this.refreshSplashActive.set(true);
      this.refreshSafetyTimer = setTimeout(() => {
        this.dismissRefreshSplash();
      }, 5500);
    }

    effect(() => {
      const user = this.auth.user();
      if (user) {
        this.api.setActiveUserId(user.id);
      } else if (this.auth.initialized()) {
        this.dismissRefreshSplash();
      }
    });
  }

  public ngOnInit(): void {
    void this.auth.init().then(() => {
      const user = this.auth.user();
      if (user) {
        this.api.setActiveUserId(user.id);
        this.api.connectWebSocket();
        void this.api.refreshOverview();
      } else {
        this.dismissRefreshSplash();
      }
    });

    this.selfSdkClient = initGravitonPulse({
      endpoint: this.api.getApiOrigin(),
      projectKey: 'gp_live_graviton_default',
      environment: 'local',
      releaseVersion: 'pulse-1.0.0',
    });

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.selfSdkClient?.trackRoute(e.urlAfterRedirects);
      });
  }

  public ngOnDestroy(): void {
    if (this.refreshSafetyTimer) clearTimeout(this.refreshSafetyTimer);
  }

  protected dismissRefreshSplash(): void {
    if (this.refreshSafetyTimer) {
      clearTimeout(this.refreshSafetyTimer);
      this.refreshSafetyTimer = null;
    }
    this.refreshSplashActive.set(false);
  }

  private shouldPlayLoggedInRefreshSplash(): boolean {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname || '/';
    if (path.startsWith('/login') || path.startsWith('/share/')) return false;
    return this.auth.hasStoredSessionHint();
  }

  protected async sendLiveSdkPing(): Promise<void> {
    if (!this.selfSdkClient) return;
    this.pingStatus.set('Pinging...');
    const ok = await this.selfSdkClient.sendTestPing();
    this.pingStatus.set(ok ? 'Live Ping Verified!' : 'Check API Server');
    if (ok) {
      void this.api.refreshOverview();
    }
    setTimeout(() => this.pingStatus.set(''), 3000);
  }
}
