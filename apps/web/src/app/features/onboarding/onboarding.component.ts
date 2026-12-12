import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { DigestSchedule, RolePack, SkillLevel, StackDependency } from '@vantage/shared';
import { VantageApiService } from '../../core/services/vantage-api.service';

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-3xl mx-auto p-6 space-y-6">
      <div class="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <h1 class="text-xl font-semibold text-slate-100">Profile & 20-Second Onboarding</h1>
        <p class="text-xs text-slate-400">
          Tailors Scout, Mentor, Job Hunter (#1), and Stack Monitor (#10) to your stack and verified email.
        </p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="space-y-1 text-xs">
            <span class="text-slate-300">Email for Reports & Alerts</span>
            <input
              type="email"
              [(ngModel)]="email"
              class="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-slate-100"
            />
          </label>

          <label class="space-y-1 text-xs">
            <span class="text-slate-300">Skill Level</span>
            <select
              [(ngModel)]="skillLevel"
              class="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-slate-100"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="senior">Senior</option>
            </select>
          </label>

          <label class="space-y-1 text-xs">
            <span class="text-slate-300">Goal Pack</span>
            <select
              [(ngModel)]="rolePack"
              class="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-slate-100"
            >
              <option value="developer">Developer Pack</option>
              <option value="founder">Founder / Business Pack</option>
              <option value="student">Student / Job-Seeker Pack</option>
            </select>
          </label>

          <label class="space-y-1 text-xs">
            <span class="text-slate-300">Auto-Pilot Digest Schedule</span>
            <select
              [(ngModel)]="digestSchedule"
              class="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-slate-100"
            >
              <option value="daily">Daily Morning Digest</option>
              <option value="weekly">Weekly Summary</option>
              <option value="off">Manual Only</option>
            </select>
          </label>
        </div>

        <label class="block space-y-1 text-xs">
          <span class="text-slate-300">Tech Stack (comma-separated)</span>
          <input
            type="text"
            [(ngModel)]="techStackText"
            class="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-slate-100"
          />
        </label>

        <div class="flex items-center gap-3">
          <button
            type="button"
            (click)="saveProfile()"
            class="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
          >
            Save Profile
          </button>
          @if (profileStatus()) {
            <span class="text-xs text-emerald-400">{{ profileStatus() }}</span>
          }
        </div>
      </div>

      <!-- 1-Paste package.json Stack Sync -->
      <div class="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <h2 class="text-lg font-semibold text-slate-100">1-Paste Stack Sync (package.json)</h2>
        <p class="text-xs text-slate-400">
          Paste your project's package.json so Scout (#10) monitors real CVEs and breaking major versions.
        </p>

        <textarea
          rows="7"
          [(ngModel)]="packageJsonRaw"
          placeholder='{"dependencies": {"@angular/core": "^19.2.0", "rxjs": "~7.8.1"}}'
          class="w-full rounded-xl border border-slate-700 bg-[#090d16] p-3 font-mono text-xs text-slate-200"
        ></textarea>

        <div class="flex items-center gap-3">
          <button
            type="button"
            (click)="syncStack()"
            class="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
          >
            Sync Dependencies
          </button>
          @if (syncStatus()) {
            <span class="text-xs text-sky-300">{{ syncStatus() }}</span>
          }
        </div>

        @if (dependencies().length > 0) {
          <div class="flex flex-wrap gap-1.5 pt-2">
            @for (dep of dependencies(); track dep.packageName) {
              <span class="px-2.5 py-1 rounded-lg border border-slate-700 bg-[#090d16] text-[11px] text-slate-300">
                {{ dep.packageName }}&#64;{{ dep.currentVersion }}
              </span>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class OnboardingComponent implements OnInit {
  private readonly api = inject(VantageApiService);

  protected email = 'devmukhija999@gmail.com';
  protected skillLevel: SkillLevel = 'intermediate';
  protected rolePack: RolePack = 'developer';
  protected digestSchedule: DigestSchedule = 'daily';
  protected techStackText = 'Angular, TypeScript, Node.js, GenAI';
  protected packageJsonRaw = '';

  protected readonly dependencies = signal<StackDependency[]>([]);
  protected readonly profileStatus = signal<string>('');
  protected readonly syncStatus = signal<string>('');

  public ngOnInit(): void {
    this.api.getProfile().subscribe(({ profile }) => {
      this.email = profile.email;
      this.skillLevel = profile.skillLevel;
      this.rolePack = profile.rolePack;
      this.digestSchedule = profile.digestSchedule;
      this.techStackText = profile.techStack.join(', ');
    });
    this.api.getStack().subscribe(({ dependencies }) => this.dependencies.set(dependencies));
  }

  protected saveProfile(): void {
    const techStack = this.techStackText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    this.api
      .saveOnboarding({
        email: this.email,
        skillLevel: this.skillLevel,
        rolePack: this.rolePack,
        techStack,
        digestSchedule: this.digestSchedule,
      })
      .subscribe(() => {
        this.profileStatus.set('Saved ✓');
      });
  }

  protected syncStack(): void {
    if (!this.packageJsonRaw.trim()) return;
    this.api.syncPackageJson(this.packageJsonRaw).subscribe({
      next: (res) => {
        this.dependencies.set(res.dependencies);
        this.techStackText = res.techStack.join(', ');
        this.syncStatus.set(`Synced ${res.dependencies.length} dependencies ✓`);
      },
      error: (err) => {
        this.syncStatus.set(err?.error?.error ?? 'Invalid package.json');
      },
    });
  }
}
