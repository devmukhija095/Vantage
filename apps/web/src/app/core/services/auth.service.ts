import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { SupabaseClient } from '@supabase/supabase-js';
import { firstValueFrom } from 'rxjs';
import { getApiBaseUrl } from '../utils/api-urls';

export interface SessionUser {
  id: string;
  email: string;
  fullName?: string;
  mode: 'supabase' | 'demo';
}

export interface PublicAppConfig {
  productName?: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  authEnabled: boolean;
  googleOAuthEnabled: boolean;
}

const DEMO_STORAGE_KEY = 'graviton_pulse_session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBase = getApiBaseUrl();

  public readonly user = signal<SessionUser | null>(null);
  public readonly accessToken = signal<string | null>(null);
  public readonly initialized = signal<boolean>(false);
  public readonly publicConfig = signal<PublicAppConfig>({
    productName: 'Graviton Pulse',
    supabaseUrl: '',
    supabaseAnonKey: '',
    authEnabled: false,
    googleOAuthEnabled: false,
  });

  private supabase: SupabaseClient | null = null;
  private initPromise: Promise<void> | null = null;
  private suppressNextLoginSplash = false;

  public consumeSuppressLoginSplash(): boolean {
    const v = this.suppressNextLoginSplash;
    this.suppressNextLoginSplash = false;
    return v;
  }

  public hasStoredSessionHint(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      if (localStorage.getItem(DEMO_STORAGE_KEY)) return true;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('sb-') && key.endsWith('-auth-token') && localStorage.getItem(key)) {
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  }

  public async init(): Promise<void> {
    if (this.initialized()) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const cfg = await firstValueFrom(
          this.http.get<PublicAppConfig>(`${this.apiBase}/api/config/public`),
        );
        this.publicConfig.set(cfg);

        if (cfg.authEnabled && cfg.supabaseUrl && cfg.supabaseAnonKey) {
          const { createClient } = await import('@supabase/supabase-js');
          this.supabase = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
          const { data } = await this.supabase.auth.getSession();
          if (data.session?.user) {
            this.applySupabaseUser(data.session.user.id, data.session.user.email, data.session.access_token);
          }

          this.supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
              this.applySupabaseUser(session.user.id, session.user.email, session.access_token);
            } else if (this.user()?.mode === 'supabase') {
              this.user.set(null);
              this.accessToken.set(null);
            }
          });
        }
      } catch {
        // Offline / API unreachable during bootstrap
      }

      if (!this.user() && typeof localStorage !== 'undefined') {
        const demoRaw = localStorage.getItem(DEMO_STORAGE_KEY);
        if (demoRaw) {
          try {
            const parsed = JSON.parse(demoRaw) as SessionUser;
            this.user.set(parsed);
            this.accessToken.set('demo-local-token');
          } catch {
            localStorage.removeItem(DEMO_STORAGE_KEY);
          }
        }
      }

      this.initialized.set(true);
    })();

    return this.initPromise;
  }

  private applySupabaseUser(id: string, email: string | undefined, token: string): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    }
    this.user.set({
      id,
      email: email ?? '',
      mode: 'supabase',
    });
    this.accessToken.set(token);
  }

  public async signInWithGoogle(): Promise<{ error?: string }> {
    await this.init();
    if (!this.supabase) {
      return {
        error:
          'Google OAuth needs SUPABASE_URL and SUPABASE_ANON_KEY in .env. Use Local Workspace Mode to continue immediately.',
      };
    }

    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/login` },
    });
    return error ? { error: error.message } : {};
  }

  public async signInWithMagicLink(email: string): Promise<{ sent?: boolean; error?: string }> {
    await this.init();
    if (!this.supabase) {
      return {
        error:
          'Magic Link requires SUPABASE_URL and SUPABASE_ANON_KEY in .env. Use Local Workspace Mode to continue offline.',
      };
    }

    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    return error ? { error: error.message } : { sent: true };
  }

  public enterDemoMode(email = 'team@graviton.local'): void {
    const demoUser: SessionUser = {
      id: '00000000-0000-4000-8000-000000000001',
      email,
      fullName: 'Engineering Team',
      mode: 'demo',
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoUser));
    }
    this.user.set(demoUser);
    this.accessToken.set('demo-local-token');
  }

  public async signOut(): Promise<void> {
    this.suppressNextLoginSplash = true;
    if (this.supabase) {
      await this.supabase.auth.signOut();
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    }
    this.user.set(null);
    this.accessToken.set(null);
    await this.router.navigate(['/login']);
  }
}
