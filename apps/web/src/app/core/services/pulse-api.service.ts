import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type {
  ApiContractRecord,
  EnvironmentName,
  PulseIncident,
  PulseOverviewResponse,
  PulseProject,
  PulseRealtimeEvent,
  PulseReportRecord,
  RepoScanSnapshot,
} from '@vantage/shared';
import { Observable, firstValueFrom, tap } from 'rxjs';
import { getApiBaseUrl, getWsBaseUrl } from '../utils/api-urls';

@Injectable({ providedIn: 'root' })
export class PulseApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = getApiBaseUrl();
  private readonly wsBase = getWsBaseUrl();

  private activeUserId = '00000000-0000-4000-8000-000000000001';
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  public readonly overview = signal<PulseOverviewResponse | null>(null);
  public readonly selectedEnvironment = signal<EnvironmentName | 'all'>('all');
  public readonly loading = signal<boolean>(true);
  public readonly apiError = signal<string>('');
  public readonly wsConnected = signal<boolean>(false);
  public readonly liveEvents = signal<PulseRealtimeEvent[]>([]);
  public readonly sdkModalOpen = signal<boolean>(false);

  public setActiveUserId(userId: string): void {
    if (!userId || userId === this.activeUserId) return;
    this.activeUserId = userId;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
      this.connectWebSocket();
    }
  }

  public async refreshOverview(): Promise<PulseOverviewResponse | null> {
    this.loading.set(true);
    this.apiError.set('');
    try {
      const env = this.selectedEnvironment();
      const query = env === 'all' ? '' : `?environment=${encodeURIComponent(env)}`;
      const data = await firstValueFrom(
        this.http.get<PulseOverviewResponse>(`${this.apiBase}/api/pulse/overview${query}`),
      );
      this.overview.set(data);
      return data;
    } catch {
      this.apiError.set('Unable to reach Graviton Pulse API right now — retrying or awaiting server.');
      return null;
    } finally {
      this.loading.set(false);
    }
  }

  public setEnvironmentFilter(env: EnvironmentName | 'all'): void {
    this.selectedEnvironment.set(env);
    void this.refreshOverview();
  }

  public connectWebSocket(): void {
    if (typeof window === 'undefined') return;
    if (this.socket && this.socket.readyState <= 1) return;

    const ws = new WebSocket(`${this.wsBase}/ws/pulse?userId=${encodeURIComponent(this.activeUserId)}`);
    ws.onopen = () => {
      this.wsConnected.set(true);
    };
    ws.onmessage = (msg) => {
      try {
        const event = JSON.parse(msg.data as string) as PulseRealtimeEvent;
        this.liveEvents.update((prev) => [event, ...prev].slice(0, 20));
        if (event.projectId !== 'system') {
          void this.refreshOverview();
        }
      } catch {
        // Ignore malformed frame
      }
    };
    ws.onclose = () => {
      this.wsConnected.set(false);
      this.socket = null;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connectWebSocket(), 3500);
    };
    ws.onerror = () => {
      this.wsConnected.set(false);
    };
    this.socket = ws;
  }

  public getApiOrigin(): string {
    return this.apiBase;
  }

  public runSimulation(): Observable<{ overview: PulseOverviewResponse; eventsProcessed: number }> {
    return this.http
      .post<{ overview: PulseOverviewResponse; eventsProcessed: number }>(
        `${this.apiBase}/api/pulse/simulate`,
        {},
      )
      .pipe(tap((res) => this.overview.set(res.overview)));
  }

  public triggerRepoScan(repoPath?: string): Observable<{ scan: RepoScanSnapshot }> {
    return this.http
      .post<{ scan: RepoScanSnapshot }>(`${this.apiBase}/api/pulse/scans`, {
        ...(repoPath ? { repoPath } : {}),
      })
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public updateProject(patch: Partial<Pick<PulseProject, 'name' | 'repoPath' | 'defaultBranch'>>): Observable<{ project: PulseProject }> {
    return this.http
      .patch<{ project: PulseProject }>(`${this.apiBase}/api/pulse/project`, patch)
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public refreshRca(incidentId: string): Observable<{ incident: PulseIncident }> {
    return this.http
      .post<{ incident: PulseIncident }>(`${this.apiBase}/api/pulse/incidents/${incidentId}/rca`, {})
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public updateIncidentStatus(
    incidentId: string,
    status: 'open' | 'resolved' | 'ignored',
  ): Observable<{ incident: PulseIncident }> {
    return this.http
      .patch<{ incident: PulseIncident }>(
        `${this.apiBase}/api/pulse/incidents/${incidentId}/status`,
        { status },
      )
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public approveContractBaseline(contractId: string): Observable<{ contract: ApiContractRecord }> {
    return this.http
      .post<{ contract: ApiContractRecord }>(
        `${this.apiBase}/api/pulse/contracts/${contractId}/approve-baseline`,
        {},
      )
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public generateReleaseBrief(): Observable<{ report: PulseReportRecord }> {
    return this.http
      .post<{ report: PulseReportRecord }>(`${this.apiBase}/api/pulse/reports/generate`, {})
      .pipe(
        tap(() => {
          void this.refreshOverview();
        }),
      );
  }

  public getSharedItem(
    token: string,
  ): Observable<
    | { kind: 'report'; report: PulseReportRecord }
    | { kind: 'incident'; incident: PulseIncident }
  > {
    return this.http.get<
      | { kind: 'report'; report: PulseReportRecord }
      | { kind: 'incident'; incident: PulseIncident }
    >(`${this.apiBase}/api/pulse/share/${encodeURIComponent(token)}`);
  }
}
