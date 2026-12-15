import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { PulseApiService } from '../../core/services/pulse-api.service';
import { GravitonSplashComponent } from '../../shared/splash/splash.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, GravitonSplashComponent],
  template: `
    @if (showIntroSplash()) {
      <app-graviton-splash
        mode="login"
        message="Initializing Graviton Pulse..."
        [beatMs]="3250"
        [ready]="true"
        (completed)="dismissIntroSplash()"
      />
    }

    <!-- 60/40 Split Login: Clean G GRAVITON Top Mark + "Compounding to Infinity." + White Sign-In Form -->
    <div class="min-h-screen w-full flex flex-col lg:flex-row bg-white gp-animate-fade-up">
      <!-- LEFT 60%: Clean Blueprint Grid Panel with only G GRAVITON at top + Compounding to Infinity -->
      <div
        data-login-panel
        class="lg:w-[60%] relative min-h-[360px] sm:min-h-[420px] lg:min-h-screen bg-[#183462] text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between overflow-hidden shrink-0"
        style="
          background-image:
            linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
          background-size: 42px 42px;
        "
      >
        <div
          class="pointer-events-none absolute -top-28 -right-28 w-96 h-96 rounded-full bg-[#85b2f9]/15 blur-3xl"
        ></div>
        <div
          class="pointer-events-none absolute -bottom-28 -left-28 w-80 h-80 rounded-full bg-[#3b82f6]/15 blur-3xl"
        ></div>

        <!-- TOP: Exact 103x80 White G + GRAVITON Logo (target for login splash glide) -->
        <div class="relative z-10 pt-2">
          <div data-login-logo class="inline-block w-[92px] sm:w-[104px]">
            <svg viewBox="0 0 103 80" class="w-full h-auto" fill="none" aria-label="Graviton">
              <path
                d="M53.3062 53.3072C50.0704 53.3072 47.0803 52.7747 44.336 51.7098C41.5917 50.6038 39.1955 49.0678 37.1475 47.1018C35.1405 45.1357 33.584 42.8419 32.4781 40.2205C31.3722 37.5581 30.8192 34.6499 30.8192 31.496C30.8192 28.3421 31.3722 25.4544 32.4781 22.833C33.584 20.1706 35.161 17.8563 37.209 15.8902C39.257 13.9242 41.6326 12.4086 44.336 11.3437C47.0803 10.2378 50.0909 9.6848 53.3677 9.6848C56.4806 9.6848 59.3683 10.1763 62.0307 11.1594C64.6931 12.1424 66.9664 13.617 68.8506 15.583L66.8845 17.672C65.0003 15.8288 62.9318 14.5181 60.679 13.7398C58.4672 12.9616 56.0506 12.5725 53.4291 12.5725C50.6438 12.5725 48.0634 13.0435 45.6877 13.9856C43.312 14.9277 41.2435 16.2589 39.4822 17.9792C37.721 19.6995 36.3488 21.7066 35.3658 24.0003C34.4237 26.2941 33.9526 28.7926 33.9526 31.496C33.9526 34.1994 34.4237 36.6979 35.3658 38.9917C36.3488 41.2854 37.721 43.2925 39.4822 45.0128C41.2435 46.7331 43.312 48.0643 45.6877 49.0064C48.0634 49.9485 50.6438 50.4195 53.4291 50.4195C55.9686 50.4195 58.3648 50.0304 60.6176 49.2522C62.9114 48.4739 65.0003 47.1837 66.8845 45.3814L68.6662 47.7776C66.7411 49.6208 64.4269 51.0134 61.7235 51.9555C59.0611 52.8566 56.2554 53.3072 53.3062 53.3072ZM65.6557 47.4704V31.6803H68.6662V47.7776L65.6557 47.4704Z"
                fill="white"
              />
              <path
                d="M8.3988 72.1415C7.7076 72.1415 7.07186 72.0305 6.4916 71.8087C5.91133 71.5783 5.40786 71.2583 4.98119 70.8487C4.55453 70.4305 4.22173 69.9441 3.98279 69.3895C3.74386 68.8348 3.62439 68.2247 3.62439 67.5591C3.62439 66.8935 3.74386 66.2833 3.98279 65.7287C4.22173 65.174 4.55453 64.6919 4.98119 64.2823C5.41639 63.8641 5.92413 63.5441 6.50439 63.3223C7.08466 63.0919 7.72466 62.9767 8.4244 62.9767C9.13266 62.9767 9.7812 63.0919 10.37 63.3223C10.9588 63.5527 11.458 63.8983 11.8676 64.3591L11.074 65.1527C10.7071 64.7943 10.306 64.534 9.8708 64.3719C9.44413 64.2012 8.97906 64.1159 8.4756 64.1159C7.9636 64.1159 7.48573 64.2012 7.042 64.3719C6.60679 64.5425 6.22706 64.7815 5.90279 65.0887C5.58706 65.3959 5.33959 65.7628 5.16039 66.1895C4.98973 66.6076 4.90439 67.0641 4.90439 67.5591C4.90439 68.0455 4.98973 68.502 5.16039 68.9287C5.33959 69.3468 5.58706 69.7137 5.90279 70.0295C6.22706 70.3367 6.60679 70.5756 7.042 70.7463C7.4772 70.9169 7.9508 71.0023 8.4628 71.0023C8.94066 71.0023 9.3972 70.9297 9.8324 70.7847C10.2761 70.6311 10.6857 70.3793 11.0612 70.0295L11.7908 71.0023C11.3471 71.3777 10.8265 71.6636 10.2292 71.8599C9.6404 72.0476 9.03026 72.1415 8.3988 72.1415ZM10.562 70.8359V67.5079H11.7908V71.0023L10.562 70.8359ZM18.0815 72.0391V63.0791H21.5759C22.361 63.0791 23.0308 63.2028 23.5855 63.4503C24.1402 63.6977 24.5668 64.0561 24.8655 64.5255C25.1642 64.9948 25.3135 65.5537 25.3135 66.2023C25.3135 66.8508 25.1642 67.4097 24.8655 67.8791C24.5668 68.3399 24.1402 68.694 23.5855 68.9415C23.0308 69.1889 22.361 69.3127 21.5759 69.3127H18.7855L19.3615 68.7239V72.0391H18.0815ZM24.0719 72.0391L21.7935 68.7879H23.1631L25.4671 72.0391H24.0719ZM19.3615 68.8519L18.7855 68.2247H21.5375C22.3567 68.2247 22.9754 68.0497 23.3935 67.6999C23.8202 67.3415 24.0335 66.8423 24.0335 66.2023C24.0335 65.5623 23.8202 65.0673 23.3935 64.7175C22.9754 64.3676 22.3567 64.1927 21.5375 64.1927H18.7855L19.3615 63.5527V68.8519ZM29.8647 72.0391L33.9223 63.0791H35.1895L39.2599 72.0391H37.9159L34.2935 63.7959H34.8055L31.1831 72.0391H29.8647ZM31.5927 69.7991L31.9383 68.7751H36.9815L37.3527 69.7991H31.5927ZM46.5471 72.0391L42.6047 63.0791H43.9871L47.6095 71.3479H46.8159L50.4639 63.0791H51.7439L47.8143 72.0391H46.5471ZM56.7265 72.0391V63.0791H58.0065V72.0391H56.7265ZM66.3082 72.0391V64.1927H63.2362V63.0791H70.6474V64.1927H67.5754V72.0391H66.3082ZM79.8013 72.1415C79.1186 72.1415 78.4829 72.0263 77.8941 71.7959C77.3138 71.5655 76.8104 71.2455 76.3837 70.8359C75.957 70.4177 75.6242 69.9313 75.3853 69.3767C75.1464 68.822 75.0269 68.2161 75.0269 67.5591C75.0269 66.902 75.1464 66.2961 75.3853 65.7415C75.6242 65.1868 75.957 64.7047 76.3837 64.2951C76.8104 63.8769 77.3138 63.5527 77.8941 63.3223C78.4744 63.0919 79.1101 62.9767 79.8013 62.9767C80.484 62.9767 81.1112 63.0919 81.6829 63.3223C82.2632 63.5441 82.7666 63.8641 83.1933 64.2823C83.6285 64.6919 83.9613 65.174 84.1917 65.7287C84.4306 66.2833 84.5501 66.8935 84.5501 67.5591C84.5501 68.2247 84.4306 68.8348 84.1917 69.3895C83.9613 69.9441 83.6285 70.4305 83.1933 70.8487C82.7666 71.2583 82.2632 71.5783 81.6829 71.8087C81.1112 72.0305 80.484 72.1415 79.8013 72.1415ZM79.8013 71.0023C80.2962 71.0023 80.7528 70.9169 81.1709 70.7463C81.5976 70.5756 81.9645 70.3367 82.2717 70.0295C82.5874 69.7137 82.8306 69.3468 83.0013 68.9287C83.1805 68.5105 83.2701 68.054 83.2701 67.5591C83.2701 67.0641 83.1805 66.6076 83.0013 66.1895C82.8306 65.7713 82.5874 65.4087 82.2717 65.1015C81.9645 64.7857 81.5976 64.5425 81.1709 64.3719C80.7528 64.2012 80.2962 64.1159 79.8013 64.1159C79.2978 64.1159 78.8328 64.2012 78.4061 64.3719C77.988 64.5425 77.621 64.7857 77.3053 65.1015C76.9896 65.4087 76.7421 65.7713 76.5629 66.1895C76.3922 66.6076 76.3069 67.0641 76.3069 67.5591C76.3069 68.054 76.3922 68.5105 76.5629 68.9287C76.7421 69.3468 76.9896 69.7137 77.3053 70.0295C77.621 70.3367 77.988 70.5756 78.4061 70.7463C78.8328 70.9169 79.2978 71.0023 79.8013 71.0023ZM90.3465 72.0391V63.0791H91.3961L97.3225 70.4391H96.7721V63.0791H98.0521V72.0391H97.0025L91.0761 64.6791H91.6265V72.0391H90.3465Z"
                fill="white"
              />
            </svg>
          </div>
        </div>

        <!-- CENTER: Compounding to Infinity + Graviton Inner Architecture Coverage -->
        <div class="relative z-10 my-auto max-w-2xl w-full space-y-6">
          <div class="space-y-3.5">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c4daff]">
              Graviton Pulse &middot; Internal Suite
            </div>
            <h2
              class="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08]"
              style="font-family: Montserrat, Inter, sans-serif;"
            >
              Compounding to Infinity.
            </h2>
            <p class="text-sm text-[#dbeafe]/85 leading-relaxed max-w-xl">
              Engineered around Graviton&rsquo;s internal frontend architecture — protecting LOS origination, LMS servicing, Collections v2, Accounting v2, and Admin permission flows on every UAT &amp; Production deploy.
            </p>
          </div>

          <!-- 2x2 Minimal Hairline Typographic Matrix (Graviton Inner Engines) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div class="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#85b2f9]">
                01 &middot; Overview &amp; Replay
              </div>
              <div class="text-xs text-white/90 font-medium">
                /application &middot; /account &middot; /view-client
              </div>
              <p class="text-[11px] text-[#c4daff]/75 leading-snug">
                Zero-PII click breadcrumbs, rage-click traces, and exact commit blame on UI crashes.
              </p>
            </div>

            <div class="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#85b2f9]">
                02 &middot; API Radar (200 Drift)
              </div>
              <div class="text-xs text-white/90 font-medium">
                LOS &middot; LMS &middot; Accounting v2 &middot; Collections
              </div>
              <p class="text-[11px] text-[#c4daff]/75 leading-snug">
                Detects silent HTTP 200 nullable fields, enum shifts, and P95 latency spikes live.
              </p>
            </div>

            <div class="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#85b2f9]">
                03 &middot; Architecture Map
              </div>
              <div class="text-xs text-white/90 font-medium">
                Admin v2 &middot; Role &amp; Permission Guards
              </div>
              <p class="text-[11px] text-[#c4daff]/75 leading-snug">
                Live AST graph across routes, READ_* permissions, services, and shared blast radius.
              </p>
            </div>

            <div class="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#85b2f9]">
                04 &middot; Code Patrol
              </div>
              <div class="text-xs text-white/90 font-medium">
                Angular v2 Views &amp; RxJS Streams
              </div>
              <p class="text-[11px] text-[#c4daff]/75 leading-snug">
                Flags uncleaned subscribe leaks, duplicate utilities, orphan screens, and bus-factor files.
              </p>
            </div>
          </div>
        </div>

        <!-- BOTTOM: Real Graviton Internal Stack Strip -->
        <div class="relative z-10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#c4daff]/80 border-t border-white/10 pt-4">
          <span>LOS &middot; LMS &middot; Collections v2 &middot; Accounting v2 &middot; Admin v2 &middot; BRE</span>
          <span class="px-2.5 py-0.5 rounded-full border border-[#85b2f9]/40 text-[#85b2f9] font-medium">
            Zero-PII Angular SDK
          </span>
        </div>
      </div>

      <!-- RIGHT 40%: Crisp White Login Form Panel -->
      <div class="lg:w-[40%] bg-white p-7 sm:p-12 flex flex-col justify-center items-center">
        <div class="w-full max-w-[380px] space-y-7">
          <div class="text-center space-y-3">
            <div class="mx-auto h-14 w-14 rounded-2xl bg-[#204887] text-white flex items-center justify-center shadow-sm">
              <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <path
                  d="M34 52C20.5 52 11 43 11 31.5C11 20 20.5 11 34 11C42.2 11 49.1 14 53.6 19.3L48.1 24.4C44.8 20.5 39.8 18.4 34.1 18.4C24.8 18.4 18.7 23.9 18.7 31.5C18.7 39.1 24.8 44.6 34.1 44.6C39.6 44.6 44.2 42.9 47.4 39.7V34.6H35.5V28H54.5V43.1C49.5 48.9 42.4 52 34 52Z"
                  fill="white"
                />
              </svg>
            </div>
            <h1 class="text-xl font-semibold text-[#111827]">
              Log in to your Graviton Pulse account
            </h1>
            <p class="text-xs text-[#4b5563]">
              Monitor Graviton LOS, LMS, Collections v2, Accounting v2 &amp; Admin routes live.
            </p>
          </div>

          @if (statusMessage()) {
            <div
              class="rounded-[10px] border px-3.5 py-2.5 text-xs font-medium"
              [class]="
                isError()
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              "
            >
              {{ statusMessage() }}
            </div>
          }

          <div class="space-y-4">
            <button
              type="button"
              (click)="continueWithGoogle()"
              [disabled]="busy()"
              class="w-full py-3 px-4 rounded-[10px] border border-[#d9d9d9] bg-white hover:bg-[#f5f9ff] text-[#111827] font-semibold text-sm disabled:opacity-50 transition flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.225 1.18-3.25 0-6.01-2.19-6.995-5.14H1.01v3.14C3.02 21.17 7.19 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.005 14.03A7.22 7.22 0 0 1 4.62 12c0-.7.13-1.38.385-2.03V6.83H1.01A11.98 11.98 0 0 0 0 12c0 1.94.465 3.77 1.01 5.17l3.995-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.075 1.15 15.295 0 12 0 7.19 0 3.02 2.83 1.01 6.83l3.995 3.14C5.99 6.94 8.75 4.75 12 4.75Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div class="relative flex items-center py-1">
              <div class="flex-grow border-t border-[#e0e0e0]"></div>
              <span class="px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                or work email
              </span>
              <div class="flex-grow border-t border-[#e0e0e0]"></div>
            </div>

            <div class="space-y-2.5">
              <label class="block text-xs font-medium text-[#4b5563]">Work Email</label>
              <input
                type="email"
                [(ngModel)]="email"
                (keyup.enter)="sendMagicLink()"
                placeholder="teammate@company.com"
                class="w-full rounded-[10px] border border-[#d9d9d9] bg-white px-3.5 py-3 text-sm text-[#111827] placeholder:text-slate-400 outline-none focus:border-[#204887] focus:ring-2 focus:ring-[#e5efff]"
              />
              <button
                type="button"
                (click)="sendMagicLink()"
                [disabled]="busy() || !email.trim()"
                class="w-full py-3 px-4 rounded-[10px] bg-[#204887] hover:bg-[#183462] text-white font-semibold text-sm disabled:opacity-45 transition cursor-pointer"
              >
                Send 1-Click Sign-In Link
              </button>
            </div>
          </div>

          <div class="pt-5 border-t border-[#e0e0e0] space-y-2.5">
            <button
              type="button"
              (click)="enterDemo()"
              class="w-full py-2.5 px-4 rounded-[10px] bg-[#e5efff] hover:bg-[#d7e6ff] text-[#204887] font-semibold text-xs transition cursor-pointer"
            >
              Open Local Workspace Now
            </button>
            <div class="text-center text-[11px] text-[#4b5563]">
              Auth Status: {{ auth.publicConfig().authEnabled ? 'OAuth Ready' : 'Local Mode Ready' }}
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(PulseApiService);
  private readonly router = inject(Router);

  protected email = '';
  protected readonly busy = signal<boolean>(false);
  protected readonly statusMessage = signal<string>('');
  protected readonly isError = signal<boolean>(false);
  protected readonly showIntroSplash = signal<boolean>(!this.auth.consumeSuppressLoginSplash());

  private routed = false;
  private splashSafetyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.user();
      if (user && !this.routed) {
        this.api.setActiveUserId(user.id);
        void this.routeAfterLogin();
      }
    });
  }

  public async ngOnInit(): Promise<void> {
    if (this.showIntroSplash()) {
      this.splashSafetyTimer = setTimeout(() => {
        this.dismissIntroSplash();
      }, 5200);
    }

    await this.auth.init();
    const user = this.auth.user();
    if (user && !this.routed) {
      this.api.setActiveUserId(user.id);
      await this.routeAfterLogin();
    }
  }

  public ngOnDestroy(): void {
    if (this.splashSafetyTimer) clearTimeout(this.splashSafetyTimer);
  }

  protected async continueWithGoogle(): Promise<void> {
    this.busy.set(true);
    this.statusMessage.set('');
    const result = await this.auth.signInWithGoogle();
    this.busy.set(false);
    if (result.error) {
      this.isError.set(true);
      this.statusMessage.set(result.error);
    }
  }

  protected async sendMagicLink(): Promise<void> {
    const clean = this.email.trim();
    if (!clean) return;
    this.busy.set(true);
    this.statusMessage.set('');
    const result = await this.auth.signInWithMagicLink(clean);
    this.busy.set(false);

    if (result.error) {
      this.isError.set(true);
      this.statusMessage.set(result.error);
      return;
    }

    this.isError.set(false);
    this.statusMessage.set(`Sign-in link sent to ${clean}. Check your inbox!`);
  }

  protected async enterDemo(): Promise<void> {
    this.auth.enterDemoMode(this.email.trim() || 'team@graviton.local');
    await this.routeAfterLogin();
  }

  protected dismissIntroSplash(): void {
    if (this.splashSafetyTimer) {
      clearTimeout(this.splashSafetyTimer);
      this.splashSafetyTimer = null;
    }
    this.showIntroSplash.set(false);
  }

  private async routeAfterLogin(): Promise<void> {
    if (this.routed) return;
    this.routed = true;
    // Do not replay splash after logging in
    this.dismissIntroSplash();
    await this.router.navigate(['/']);
  }
}
