import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';

type Vec3Tuple = [number, number, number];
type ScreenPt = [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function seg(t: number, a: number, b: number): number {
  return clamp01((t - a) / (b - a));
}

function smooth(a: number, b: number, x: number): number {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
}

function easeOut(u: number): number {
  return 1 - Math.pow(1 - u, 3);
}

function easeInOut(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function sub3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function norm3(v: Vec3Tuple): Vec3Tuple {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

const GX = 52.6;
const GY = 31.5;
const GR = 20.2;

function sampleGPath(n: number): Array<[number, number]> {
  if (typeof document !== 'undefined') {
    try {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.style.position = 'fixed';
      svg.style.opacity = '0';
      svg.style.pointerEvents = 'none';
      svg.style.width = '0px';
      svg.style.height = '0px';
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M67.13 17.47 A20.2 20.2 0 1 0 66.88 45.78 L67.16 46.4 L67.16 31.68');
      svg.appendChild(p);
      document.body.appendChild(svg);
      const total = typeof p.getTotalLength === 'function' ? p.getTotalLength() : 0;
      if (total > 0) {
        const pts: Array<[number, number]> = [];
        for (let i = 0; i < n; i++) {
          const q = p.getPointAtLength((total * i) / (n - 1));
          pts.push([q.x, q.y]);
        }
        svg.remove();
        return pts;
      }
      svg.remove();
    } catch {
      // Fallback to analytical path sampling below.
    }
  }

  const pts: Array<[number, number]> = [];
  const aStart = Math.atan2(17.47 - GY, 67.13 - GX);
  const aEnd = Math.atan2(45.78 - GY, 66.88 - GX) - Math.PI * 2;
  const arcSteps = Math.floor(n * 0.86);
  for (let i = 0; i < arcSteps; i++) {
    const theta = lerp(aStart, aEnd, i / (arcSteps - 1));
    pts.push([GX + GR * Math.cos(theta), GY + GR * Math.sin(theta)]);
  }
  const stemSteps = n - arcSteps;
  for (let i = 0; i < stemSteps; i++) {
    const u = stemSteps > 1 ? i / (stemSteps - 1) : 1;
    pts.push([67.16, lerp(46.4, 31.68, u)]);
  }
  return pts;
}

@Component({
  selector: 'app-graviton-splash',
  standalone: true,
  imports: [CommonModule],
  styles: [
    `
      @keyframes pulseGlow {
        0%,
        100% {
          filter: drop-shadow(0 0 6px rgba(133, 178, 249, 0.35));
          opacity: 0.92;
        }
        50% {
          filter: drop-shadow(0 0 18px rgba(133, 178, 249, 0.9));
          opacity: 1;
        }
      }
      .gv-waiting-pulse {
        animation: pulseGlow 1.35s ease-in-out infinite;
      }
    `,
  ],
  template: `
    <div #overlayRef class="fixed inset-0 z-50 pointer-events-auto overflow-hidden select-none">
      <div #groundRef class="absolute inset-0 bg-[#183462]"></div>
      <div
        #voidRef
        class="absolute inset-0 pointer-events-none"
        style="
          background:
            radial-gradient(circle at 50% 46%, rgba(133, 178, 249, 0.16), transparent 46%),
            radial-gradient(ellipse 110% 85% at 50% 46%, transparent 45%, rgba(8, 17, 38, 0.6) 100%),
            radial-gradient(ellipse 120% 95% at 50% 44%, #0d1b3a 0%, #070f24 70%, #050a1a 100%);
        "
      ></div>

      <canvas #canvasRef class="absolute inset-0 w-full h-full block"></canvas>

      <!-- Zero-dip SVG Lockup aligned to the 3D G -->
      <svg
        #lockupRef
        viewBox="0 0 103 80"
        class="absolute overflow-visible pointer-events-none"
        style="left: 50%; top: 44%;"
      >
        <path
          #spGRef
          fill="#ffffff"
          style="opacity: 0;"
          d="M53.3062 53.3072C50.0704 53.3072 47.0803 52.7747 44.336 51.7098C41.5917 50.6038 39.1955 49.0678 37.1475 47.1018C35.1405 45.1357 33.584 42.8419 32.4781 40.2205C31.3722 37.5581 30.8192 34.6499 30.8192 31.496C30.8192 28.3421 31.3722 25.4544 32.4781 22.833C33.584 20.1706 35.161 17.8563 37.209 15.8902C39.257 13.9242 41.6326 12.4086 44.336 11.3437C47.0803 10.2378 50.0909 9.6848 53.3677 9.6848C56.4806 9.6848 59.3683 10.1763 62.0307 11.1594C64.6931 12.1424 66.9664 13.617 68.8506 15.583L66.8845 17.672C65.0003 15.8288 62.9318 14.5181 60.679 13.7398C58.4672 12.9616 56.0506 12.5725 53.4291 12.5725C50.6438 12.5725 48.0634 13.0435 45.6877 13.9856C43.312 14.9277 41.2435 16.2589 39.4822 17.9792C37.721 19.6995 36.3488 21.7066 35.3658 24.0003C34.4237 26.2941 33.9526 28.7926 33.9526 31.496C33.9526 34.1994 34.4237 36.6979 35.3658 38.9917C36.3488 41.2854 37.721 43.2925 39.4822 45.0128C41.2435 46.7331 43.312 48.0643 45.6877 49.0064C48.0634 49.9485 50.6438 50.4195 53.4291 50.4195C55.9686 50.4195 58.3648 50.0304 60.6176 49.2522C62.9114 48.4739 65.0003 47.1837 66.8845 45.3814L68.6662 47.7776C66.7411 49.6208 64.4269 51.0134 61.7235 51.9555C59.0611 52.8566 56.2554 53.3072 53.3062 53.3072ZM65.6557 47.4704V31.6803H68.6662V47.7776L65.6557 47.4704Z"
        />
        <g #wordmarkRef>
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M8.3988 72.1415C7.7076 72.1415 7.07186 72.0305 6.4916 71.8087C5.91133 71.5783 5.40786 71.2583 4.98119 70.8487C4.55453 70.4305 4.22173 69.9441 3.98279 69.3895C3.74386 68.8348 3.62439 68.2247 3.62439 67.5591C3.62439 66.8935 3.74386 66.2833 3.98279 65.7287C4.22173 65.174 4.55453 64.6919 4.98119 64.2823C5.41639 63.8641 5.92413 63.5441 6.50439 63.3223C7.08466 63.0919 7.72466 62.9767 8.4244 62.9767C9.13266 62.9767 9.7812 63.0919 10.37 63.3223C10.9588 63.5527 11.458 63.8983 11.8676 64.3591L11.074 65.1527C10.7071 64.7943 10.306 64.534 9.8708 64.3719C9.44413 64.2012 8.97906 64.1159 8.4756 64.1159C7.9636 64.1159 7.48573 64.2012 7.042 64.3719C6.60679 64.5425 6.22706 64.7815 5.90279 65.0887C5.58706 65.3959 5.33959 65.7628 5.16039 66.1895C4.98973 66.6076 4.90439 67.0641 4.90439 67.5591C4.90439 68.0455 4.98973 68.502 5.16039 68.9287C5.33959 69.3468 5.58706 69.7137 5.90279 70.0295C6.22706 70.3367 6.60679 70.5756 7.042 70.7463C7.4772 70.9169 7.9508 71.0023 8.4628 71.0023C8.94066 71.0023 9.3972 70.9297 9.8324 70.7847C10.2761 70.6311 10.6857 70.3793 11.0612 70.0295L11.7908 71.0023C11.3471 71.3777 10.8265 71.6636 10.2292 71.8599C9.6404 72.0476 9.03026 72.1415 8.3988 72.1415ZM10.562 70.8359V67.5079H11.7908V71.0023L10.562 70.8359Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M18.0815 72.0391V63.0791H21.5759C22.361 63.0791 23.0308 63.2028 23.5855 63.4503C24.1402 63.6977 24.5668 64.0561 24.8655 64.5255C25.1642 64.9948 25.3135 65.5537 25.3135 66.2023C25.3135 66.8508 25.1642 67.4097 24.8655 67.8791C24.5668 68.3399 24.1402 68.694 23.5855 68.9415C23.0308 69.1889 22.361 69.3127 21.5759 69.3127H18.7855L19.3615 68.7239V72.0391H18.0815ZM24.0719 72.0391L21.7935 68.7879H23.1631L25.4671 72.0391H24.0719ZM19.3615 68.8519L18.7855 68.2247H21.5375C22.3567 68.2247 22.9754 68.0497 23.3935 67.6999C23.8202 67.3415 24.0335 66.8423 24.0335 66.2023C24.0335 65.5623 23.8202 65.0673 23.3935 64.7175C22.9754 64.3676 22.3567 64.1927 21.5375 64.1927H18.7855L19.3615 63.5527V68.8519Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M29.8647 72.0391L33.9223 63.0791H35.1895L39.2599 72.0391H37.9159L34.2935 63.7959H34.8055L31.1831 72.0391H29.8647ZM31.5927 69.7991L31.9383 68.7751H36.9815L37.3527 69.7991H31.5927Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M46.5471 72.0391L42.6047 63.0791H43.9871L47.6095 71.3479H46.8159L50.4639 63.0791H51.7439L47.8143 72.0391H46.5471Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M56.7265 72.0391V63.0791H58.0065V72.0391H56.7265Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M66.3082 72.0391V64.1927H63.2362V63.0791H70.6474V64.1927H67.5754V72.0391H66.3082Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M79.8013 72.1415C79.1186 72.1415 78.4829 72.0263 77.8941 71.7959C77.3138 71.5655 76.8104 71.2455 76.3837 70.8359C75.957 70.4177 75.6242 69.9313 75.3853 69.3767C75.1464 68.822 75.0269 68.2161 75.0269 67.5591C75.0269 66.902 75.1464 66.2961 75.3853 65.7415C75.6242 65.1868 75.957 64.7047 76.3837 64.2951C76.8104 63.8769 77.3138 63.5527 77.8941 63.3223C78.4744 63.0919 79.1101 62.9767 79.8013 62.9767C80.484 62.9767 81.1112 63.0919 81.6829 63.3223C82.2632 63.5441 82.7666 63.8641 83.1933 64.2823C83.6285 64.6919 83.9613 65.174 84.1917 65.7287C84.4306 66.2833 84.5501 66.8935 84.5501 67.5591C84.5501 68.2247 84.4306 68.8348 84.1917 69.3895C83.9613 69.9441 83.6285 70.4305 83.1933 70.8487C82.7666 71.2583 82.2632 71.5783 81.6829 71.8087C81.1112 72.0305 80.484 72.1415 79.8013 72.1415ZM79.8013 71.0023C80.2962 71.0023 80.7528 70.9169 81.1709 70.7463C81.5976 70.5756 81.9645 70.3367 82.2717 70.0295C82.5874 69.7137 82.8306 69.3468 83.0013 68.9287C83.1805 68.5105 83.2701 68.054 83.2701 67.5591C83.2701 67.0641 83.1805 66.6076 83.0013 66.1895C82.8306 65.7713 82.5874 65.4087 82.2717 65.1015C81.9645 64.7857 81.5976 64.5425 81.1709 64.3719C80.7528 64.2012 80.2962 64.1159 79.8013 64.1159C79.2978 64.1159 78.8328 64.2012 78.4061 64.3719C77.988 64.5425 77.621 64.7857 77.3053 65.1015C76.9896 65.4087 76.7421 65.7713 76.5629 66.1895C76.3922 66.6076 76.3069 67.0641 76.3069 67.5591C76.3069 68.054 76.3922 68.5105 76.5629 68.9287C76.7421 69.3468 76.9896 69.7137 77.3053 70.0295C77.621 70.3367 77.988 70.5756 78.4061 70.7463C78.8328 70.9169 79.2978 71.0023 79.8013 71.0023Z"
          />
          <path
            class="sp-letter"
            fill="#ffffff"
            style="opacity: 0;"
            d="M90.3465 72.0391V63.0791H91.3961L97.3225 70.4391H96.7721V63.0791H98.0521V72.0391H97.0025L91.0761 64.6791H91.6265V72.0391H90.3465Z"
          />
        </g>
      </svg>

      <!-- Subtle connecting caption only when server boot waits past beat -->
      <div
        class="absolute left-1/2 -translate-x-1/2 bottom-10 text-xs text-blue-200/85 tracking-wide transition-opacity duration-300 pointer-events-none"
        [class.opacity-100]="waitingForReady()"
        [class.opacity-0]="!waitingForReady()"
      >
        {{ message() || 'Connecting to workspace…' }}
      </div>
    </div>
  `,
})
export class GravitonSplashComponent implements AfterViewInit, OnDestroy {
  public readonly mode = input<'app' | 'login'>('app');
  public readonly message = input<string>('Connecting to workspace…');
  public readonly beatMs = input<number>(3250);
  public readonly ready = input<boolean>(true);

  public readonly completed = output<void>();

  protected readonly waitingForReady = signal<boolean>(false);

  @ViewChild('overlayRef') private overlayRef?: ElementRef<HTMLDivElement>;
  @ViewChild('groundRef') private groundRef?: ElementRef<HTMLDivElement>;
  @ViewChild('voidRef') private voidRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasRef') private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('lockupRef') private lockupRef?: ElementRef<SVGSVGElement>;
  @ViewChild('spGRef') private spGRef?: ElementRef<SVGPathElement>;
  @ViewChild('wordmarkRef') private wordmarkRef?: ElementRef<SVGGElement>;

  private readonly ngZone = inject(NgZone);

  private rafId = 0;
  private timerIds: Array<ReturnType<typeof setTimeout>> = [];
  private activeAnims: Animation[] = [];
  private letters: SVGPathElement[] = [];
  private gPts2D: Array<[number, number]> = [];
  private elapsedSec = 0;
  private animDurSec = 3.25;
  private beatDone = false;
  private dismissed = false;
  private destroyed = false;
  private hiddenTargetEl: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const isReady = this.ready();
      if (isReady && this.beatDone && !this.dismissed && !this.destroyed) {
        this.dismissSplash();
      }
    });
  }

  private readonly onResize = () => {
    if (!this.beatDone && !this.destroyed) {
      this.drawSpacetimeFrame(this.elapsedSec, this.animDurSec);
    }
  };

  public ngAfterViewInit(): void {
    const overlay = this.overlayRef?.nativeElement;
    if (!overlay) return;

    this.letters = Array.from(overlay.querySelectorAll<SVGPathElement>('.sp-letter'));
    this.gPts2D = sampleGPath(140);
    this.animDurSec = Math.max(2.0, this.beatMs() / 1000);

    window.addEventListener('resize', this.onResize, { passive: true });

    const t0 = performance.now();
    this.ngZone.runOutsideAngular(() => {
      const frame = (now: number) => {
        if (this.destroyed || this.dismissed) return;
        this.elapsedSec = (now - t0) / 1000;
        const clamped = Math.min(this.elapsedSec, this.animDurSec);
        this.drawSpacetimeFrame(clamped, this.animDurSec);

        if (this.elapsedSec < this.animDurSec) {
          this.rafId = requestAnimationFrame(frame);
          return;
        }

        this.beatDone = true;
        if (!this.ready()) {
          this.ngZone.run(() => this.waitingForReady.set(true));
          this.spGRef?.nativeElement.classList.add('gv-waiting-pulse');
          // Safety release if API request stalls so splash never traps UI indefinitely
          this.timerIds.push(
            setTimeout(() => {
              if (!this.dismissed && !this.destroyed) {
                this.dismissSplash();
              }
            }, 1250)
          );
        } else {
          this.dismissSplash();
        }
      };
      this.rafId = requestAnimationFrame(frame);
    });
  }

  public ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    this.timerIds.forEach(clearTimeout);
    this.timerIds = [];
    this.activeAnims.forEach((a) => {
      try {
        a.cancel();
      } catch {
        // Ignore already-finished animations
      }
    });
    this.activeAnims = [];
    if (this.hiddenTargetEl) {
      this.hiddenTargetEl.style.opacity = '1';
      this.hiddenTargetEl = null;
    }
    window.removeEventListener('resize', this.onResize);
  }

  private dismissSplash(): void {
    if (this.dismissed || this.destroyed) return;
    this.dismissed = true;
    this.waitingForReady.set(false);
    this.spGRef?.nativeElement.classList.remove('gv-waiting-pulse');

    const overlay = this.overlayRef?.nativeElement;
    const ground = this.groundRef?.nativeElement;
    const voidEl = this.voidRef?.nativeElement;
    const canvas = this.canvasRef?.nativeElement;
    const lockup = this.lockupRef?.nativeElement;
    const spG = this.spGRef?.nativeElement;
    const wordmark = this.wordmarkRef?.nativeElement;

    if (!overlay || !ground || !voidEl || !canvas || !lockup || !spG || !wordmark) {
      this.finishAndEmit();
      return;
    }

    const EASE = 'cubic-bezier(.65, 0, .35, 1)';

    if (this.mode() === 'login') {
      const panelEl = document.querySelector<HTMLElement>('[data-login-panel]');
      const logoEl = document.querySelector<HTMLElement>('[data-login-logo]');
      if (!panelEl || !logoEl) {
        const fadeOut = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' });
        this.activeAnims.push(fadeOut);
        fadeOut.onfinish = () => this.finishAndEmit();
        return;
      }

      const panelRect = panelEl.getBoundingClientRect();
      const targetRect = logoEl.getBoundingClientRect();
      const srcRect = lockup.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const top = Math.max(0, panelRect.top);
      const left = Math.max(0, panelRect.left);
      const right = Math.max(0, vw - panelRect.right);
      const bottom = Math.max(0, vh - panelRect.bottom);
      const DUR = 750;

      this.activeAnims.push(
        ground.animate(
          [
            { clipPath: 'inset(0px 0px 0px 0px)' },
            { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px)` },
          ],
          { duration: DUR, easing: EASE, fill: 'forwards' }
        )
      );
      this.activeAnims.push(voidEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }));
      this.activeAnims.push(canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }));

      if (srcRect.width > 0 && targetRect.width > 0) {
        this.hiddenTargetEl = logoEl;
        logoEl.style.opacity = '0';
        lockup.style.transformOrigin = '0 0';
        const flight = lockup.animate(
          [
            { transform: 'translate(0px, 0px) scale(1)' },
            {
              transform: `translate(${targetRect.left - srcRect.left}px, ${targetRect.top - srcRect.top}px) scale(${targetRect.width / srcRect.width})`,
            },
          ],
          { duration: DUR, easing: EASE, fill: 'forwards' }
        );
        this.activeAnims.push(flight);
        flight.onfinish = () => {
          logoEl.style.opacity = '1';
          this.hiddenTargetEl = null;
          this.finishAndEmit();
        };
      } else {
        this.timerIds.push(setTimeout(() => this.finishAndEmit(), DUR));
      }
      return;
    }

    // mode === 'app' (Logged-In Page Refresh):
    // G fades out, GRAVITON turns #204887 navy blue and glides directly into top-left header logo!
    const headerLogo = document.querySelector<HTMLElement>('[data-app-header-logo]');
    const DUR = 720;

    this.activeAnims.push(voidEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }));
    this.activeAnims.push(canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }));
    this.activeAnims.push(
      ground.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'forwards' })
    );
    this.activeAnims.push(
      spG.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' })
    );

    this.letters.forEach((l) => {
      this.activeAnims.push(
        l.animate([{ fill: '#ffffff' }, { fill: '#204887' }], {
          duration: 380,
          easing: 'ease-out',
          fill: 'forwards',
        })
      );
    });

    if (headerLogo) {
      const headerRect = headerLogo.getBoundingClientRect();
      const wordRect = wordmark.getBoundingClientRect();
      const svgBox = lockup.getBoundingClientRect();

      if (headerRect.width > 0 && wordRect.width > 0) {
        this.hiddenTargetEl = headerLogo;
        headerLogo.style.opacity = '0';

        const dx = headerRect.left - wordRect.left;
        const dy = headerRect.top - wordRect.top;
        const scX = headerRect.width / wordRect.width;
        const scY = headerRect.height / wordRect.height;

        const ox = wordRect.left - svgBox.left;
        const oy = wordRect.top - svgBox.top;
        lockup.style.transformBox = 'border-box';
        lockup.style.transformOrigin = `${ox}px ${oy}px`;

        const flight = lockup.animate(
          [
            { transform: 'translate(0px, 0px) scale(1, 1)' },
            { transform: `translate(${dx}px, ${dy}px) scale(${scX}, ${scY})` },
          ],
          { duration: DUR, easing: EASE, fill: 'forwards' }
        );
        this.activeAnims.push(flight);
      }
    }

    this.timerIds.push(
      setTimeout(() => {
        if (this.hiddenTargetEl) {
          this.hiddenTargetEl.style.opacity = '1';
          this.hiddenTargetEl = null;
        }
        const ovFade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
        this.activeAnims.push(ovFade);
        ovFade.onfinish = () => this.finishAndEmit();
      }, DUR - 70)
    );
  }

  private finishAndEmit(): void {
    if (this.destroyed) return;
    this.ngZone.run(() => {
      this.completed.emit();
    });
  }

  private drawSpacetimeFrame(t: number, totalDur: number): void {
    const overlay = this.overlayRef?.nativeElement;
    const canvas = this.canvasRef?.nativeElement;
    const lockup = this.lockupRef?.nativeElement;
    const spG = this.spGRef?.nativeElement;
    if (!overlay || !canvas || !lockup || !spG) return;

    const rect = overlay.getBoundingClientRect();
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Layout lockup size & matching 3D camera distance
    const GS = 0.4;
    const G_Y = 1.0;
    const DEPTH = 1.5;
    const gvW = Math.min(H * 0.36, W * 0.56, 300);
    const targetGPx = (GR / 103) * gvW;
    const fovRad = (35 * Math.PI) / 180;
    const tanHalf = Math.tan(fovRad / 2);
    const f = H / 2 / tanHalf;
    const camZ = Math.max(6.2, (GS * f) / targetGPx);

    const yOff = 0.12 * camZ * tanHalf;
    const CAM_A: Vec3Tuple = [0, 6.0, 11.2];
    const LOOK_A: Vec3Tuple = [0, -0.9, 0];
    const CAM_B: Vec3Tuple = [0, G_Y - yOff, camZ];
    const LOOK_B: Vec3Tuple = [0, G_Y - yOff, 0];

    const s = totalDur / 3.45;
    const T_IMP = 1.15 * s;
    const T_SWAP = 2.62 * s;

    const uc = easeInOut(seg(t, 1.25 * s, 2.55 * s));
    const camPos: Vec3Tuple = [
      lerp(CAM_A[0], CAM_B[0], uc),
      lerp(CAM_A[1], CAM_B[1], uc),
      lerp(CAM_A[2], CAM_B[2], uc),
    ];
    const lookPos: Vec3Tuple = [
      lerp(LOOK_A[0], LOOK_B[0], uc),
      lerp(LOOK_A[1], LOOK_B[1], uc),
      lerp(LOOK_A[2], LOOK_B[2], uc),
    ];

    const fwd = norm3(sub3(lookPos, camPos));
    const right = norm3(cross3(fwd, [0, 1, 0]));
    const up = cross3(right, fwd);

    const project = (pt: Vec3Tuple): ScreenPt | null => {
      const d = sub3(pt, camPos);
      const x = dot3(d, right);
      const y = dot3(d, up);
      const z = dot3(d, fwd);
      if (z <= 0.15) return null;
      return [W / 2 + (x / z) * f, H / 2 - (y / z) * f, z];
    };

    const uReveal = 15 * easeOut(seg(t, 0, 1.35 * s));
    const uf = seg(t, 0.12 * s, T_IMP);
    let uDepth: number;
    if (t <= T_IMP) {
      uDepth = DEPTH * Math.pow(uf, 1.8);
    } else {
      uDepth = DEPTH * (1 + 0.25 * Math.sin(Math.PI * seg(t, T_IMP, T_IMP + 0.4 * s)));
      uDepth *= 1 - easeInOut(seg(t, 1.75 * s, 2.9 * s));
    }
    const uWaveT = t > T_IMP ? (t - T_IMP) / s : -1;
    const uOpacity = 1 - 0.65 * smooth(2.2 * s, 3.1 * s, t);

    const gridY = (x: number, z: number): [number, number] => {
      const r = Math.hypot(x, z);
      let y = -uDepth * Math.exp(-(r * r) / (2 * 1.05 * 1.05));
      if (uWaveT > 0) {
        const behind = uWaveT * 5.0 - r;
        if (behind > 0) {
          y +=
            0.34 *
            Math.sin(behind * 3.5) *
            Math.exp(-0.2 * r) *
            Math.exp(-1.05 * uWaveT) *
            smooth(0, 0.45, behind);
        }
      }
      const reveal = 1 - smooth(uReveal - 2.5, uReveal, r);
      const fog = 1 - smooth(3.2, 10.5, r);
      const core = 1 - smooth(0, 2.6, r);
      const alpha =
        reveal *
        fog *
        (0.24 + 0.6 * core) *
        (1 + 0.8 * Math.min(1.5, Math.max(0, -y))) *
        uOpacity;
      return [y, alpha];
    };

    // Draw curved 3D spacetime grid lines
    ctx.lineWidth = 1;
    const EXT = 9.6;
    const STEP = 0.6;
    const SEG = 32;
    for (let line = -EXT; line <= EXT + 0.01; line += STEP) {
      for (let axis = 0; axis < 2; axis++) {
        for (let k = 0; k < SEG; k++) {
          const a = -EXT + (2 * EXT * k) / SEG;
          const b = -EXT + (2 * EXT * (k + 1)) / SEG;
          const x1 = axis === 0 ? a : line;
          const z1 = axis === 0 ? line : a;
          const x2 = axis === 0 ? b : line;
          const z2 = axis === 0 ? line : b;
          const [y1, al1] = gridY(x1, z1);
          const [y2, al2] = gridY(x2, z2);
          const avgA = (al1 + al2) * 0.5;
          if (avgA < 0.015) continue;
          const p1 = project([x1, y1, z1]);
          const p2 = project([x2, y2, z2]);
          if (!p1 || !p2) continue;
          ctx.strokeStyle = `rgba(133, 178, 249, ${avgA.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.stroke();
        }
      }
    }

    const drawGlow = (pt3: Vec3Tuple, radPx: number, opacity: number) => {
      if (opacity <= 0.01) return;
      const p = project(pt3);
      if (!p) return;
      const r = radPx * (9.0 / p[2]);
      const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      g.addColorStop(0, `rgba(255,255,255,${opacity.toFixed(3)})`);
      g.addColorStop(0.22, `rgba(225,235,255,${(opacity * 0.85).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(133,178,249,${(opacity * 0.35).toFixed(3)})`);
      g.addColorStop(1, 'rgba(133,178,249,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fill();
    };

    // Single falling orb + single impact flash
    const massY = lerp(4.2, -DEPTH, uf * uf) + 0.05;
    drawGlow([0, massY, 0], 34 + 14 * uf, t <= T_IMP ? smooth(0.08 * s, 0.32 * s, t) : 0);

    if (t > T_IMP) {
      const ufl = seg(t, T_IMP, T_IMP + 0.55 * s);
      drawGlow([0, -DEPTH, 0], 38 + 185 * easeOut(ufl), Math.pow(1 - ufl, 2));
    }

    // Rising 3D G tube along centerline
    const drawP = easeInOut(seg(t, 1.25 * s, 2.3 * s));
    const gRiseY = lerp(-DEPTH, G_Y, easeOut(seg(t, 1.2 * s, 2.45 * s)));
    const sw = seg(t, T_SWAP, T_SWAP + 0.15 * s);
    const coreAlpha = 1 - sw;
    const haloAlpha = 0.42 * (1 - smooth(2.3 * s, 2.75 * s, t));

    const maxIdx = Math.floor(drawP * (this.gPts2D.length - 1));
    if (maxIdx > 1 && (coreAlpha > 0.01 || haloAlpha > 0.01)) {
      const pts3: ScreenPt[] = [];
      for (let i = 0; i <= maxIdx; i++) {
        const pt2 = this.gPts2D[i];
        if (!pt2) continue;
        const w3: Vec3Tuple = [((pt2[0] - GX) / GR) * GS, (-(pt2[1] - GY) / GR) * GS + gRiseY, 0];
        const sp = project(w3);
        if (sp) pts3.push(sp);
      }
      const firstPt = pts3[0];
      if (pts3.length > 1 && firstPt) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (haloAlpha > 0.01) {
          ctx.strokeStyle = `rgba(133, 178, 249, ${haloAlpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(6, targetGPx * 0.24);
          ctx.beginPath();
          ctx.moveTo(firstPt[0], firstPt[1]);
          for (let i = 1; i < pts3.length; i++) {
            const pt = pts3[i];
            if (pt) ctx.lineTo(pt[0], pt[1]);
          }
          ctx.stroke();
        }
        if (coreAlpha > 0.01) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${coreAlpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(2.5, (3.05 / GR) * targetGPx);
          ctx.beginPath();
          ctx.moveTo(firstPt[0], firstPt[1]);
          for (let i = 1; i < pts3.length; i++) {
            const pt = pts3[i];
            if (pt) ctx.lineTo(pt[0], pt[1]);
          }
          ctx.stroke();
        }
        const headPt2 = this.gPts2D[maxIdx];
        if (headPt2) {
          const headW: Vec3Tuple = [
            ((headPt2[0] - GX) / GR) * GS,
            (-(headPt2[1] - GY) / GR) * GS + gRiseY,
            0,
          ];
          const headAlpha =
            drawP > 0 && drawP < 1 ? 1 : drawP >= 1 ? 1 - seg(t, 2.3 * s, 2.5 * s) : 0;
          drawGlow(headW, 24, headAlpha);
        }
      }
    }

    // Update SVG lockup position & opacities cleanly (exact 103x80 proportions)
    lockup.style.width = `${gvW}px`;
    lockup.style.height = `${(gvW * 80) / 103}px`;
    lockup.style.left = `${W * 0.5 - gvW * (GX / 103)}px`;
    lockup.style.top = `${H * 0.44 - gvW * (GY / 103)}px`;
    spG.style.opacity = String(sw);

    this.letters.forEach((l, i) => {
      const u = easeOut(seg(t, (2.6 + i * 0.05) * s, (3.0 + i * 0.05) * s));
      l.style.opacity = String(u);
      l.setAttribute('transform', `translate(0 ${((1 - u) * 5).toFixed(2)})`);
    });
  }
}
