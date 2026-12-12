import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type {
  CommandRequest,
  CommandResponse,
  EmailDeliveryLog,
  JobLead,
  MissionControlEvent,
  ReportVaultItem,
  ResearchJob,
  StackAlert,
  StackDependency,
  UserProfile,
} from '@vantage/shared';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class VantageApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = 'http://localhost:4000';
  private readonly wsBase = 'ws://localhost:4000';

  public readonly userId = signal<string>('local-dev-user');
  public readonly wsConnected = signal<boolean>(false);
  public readonly wsEvents = signal<MissionControlEvent[]>([]);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  public connectMissionControlWs(): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      return;
    }

    const url = `${this.wsBase}/ws/mission-control?userId=${encodeURIComponent(this.userId())}`;
    this.socket = new WebSocket(url);

    this.socket.onopen = () => {
      this.wsConnected.set(true);
    };

    this.socket.onmessage = (msg) => {
      try {
        const event = JSON.parse(String(msg.data)) as MissionControlEvent;
        this.wsEvents.update((prev) => [event, ...prev].slice(0, 60));
      } catch {
        // Ignore malformed frame
      }
    };

    this.socket.onclose = () => {
      this.wsConnected.set(false);
      this.scheduleReconnect();
    };

    this.socket.onerror = () => {
      this.wsConnected.set(false);
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectMissionControlWs();
    }, 3000);
  }

  public getProfile(): Observable<{ profile: UserProfile }> {
    return this.http.get<{ profile: UserProfile }>(`${this.apiBase}/api/profile/${this.userId()}`);
  }

  public saveOnboarding(payload: {
    email: string;
    fullName?: string;
    skillLevel: UserProfile['skillLevel'];
    rolePack: UserProfile['rolePack'];
    techStack: string[];
    digestSchedule: UserProfile['digestSchedule'];
  }): Observable<{ profile: UserProfile }> {
    return this.http.post<{ profile: UserProfile }>(
      `${this.apiBase}/api/profile/${this.userId()}/onboarding`,
      payload,
    );
  }

  public getStack(): Observable<{ dependencies: StackDependency[] }> {
    return this.http.get<{ dependencies: StackDependency[] }>(
      `${this.apiBase}/api/stack/${this.userId()}`,
    );
  }

  public syncPackageJson(packageJsonRaw: string): Observable<{
    dependencies: StackDependency[];
    techStack: string[];
  }> {
    return this.http.post<{ dependencies: StackDependency[]; techStack: string[] }>(
      `${this.apiBase}/api/stack/${this.userId()}/sync`,
      { packageJsonRaw },
    );
  }

  public sendCommand(payload: Omit<CommandRequest, 'userId'>): Observable<CommandResponse> {
    return this.http.post<CommandResponse>(`${this.apiBase}/api/commands`, {
      ...payload,
      userId: this.userId(),
    });
  }

  public listJobs(): Observable<{ jobs: ResearchJob[] }> {
    return this.http.get<{ jobs: ResearchJob[] }>(`${this.apiBase}/api/jobs/${this.userId()}`);
  }

  public cancelJob(jobId: string): Observable<{ job: ResearchJob }> {
    return this.http.post<{ job: ResearchJob }>(`${this.apiBase}/api/jobs/${jobId}/cancel`, {});
  }

  public retryJob(jobId: string): Observable<{ job: ResearchJob }> {
    return this.http.post<{ job: ResearchJob }>(`${this.apiBase}/api/jobs/${jobId}/retry`, {});
  }

  public listVault(): Observable<{ reports: ReportVaultItem[] }> {
    return this.http.get<{ reports: ReportVaultItem[] }>(
      `${this.apiBase}/api/vault/${this.userId()}`,
    );
  }

  public toggleShare(reportId: string, isPublic: boolean): Observable<{ report: ReportVaultItem }> {
    return this.http.post<{ report: ReportVaultItem }>(
      `${this.apiBase}/api/vault/report/${reportId}/share`,
      { isPublic },
    );
  }

  public getSharedReport(shareToken: string): Observable<{ report: ReportVaultItem }> {
    return this.http.get<{ report: ReportVaultItem }>(`${this.apiBase}/api/share/${shareToken}`);
  }

  public listLeads(): Observable<{ leads: JobLead[] }> {
    return this.http.get<{ leads: JobLead[] }>(`${this.apiBase}/api/leads/${this.userId()}`);
  }

  public updateLeadStatus(leadId: string, status: JobLead['status']): Observable<{ lead: JobLead }> {
    return this.http.patch<{ lead: JobLead }>(
      `${this.apiBase}/api/leads/${this.userId()}/${leadId}`,
      { status },
    );
  }

  public listAlerts(): Observable<{ alerts: StackAlert[] }> {
    return this.http.get<{ alerts: StackAlert[] }>(`${this.apiBase}/api/alerts/${this.userId()}`);
  }

  public acknowledgeAlert(alertId: string): Observable<{ alert: StackAlert }> {
    return this.http.post<{ alert: StackAlert }>(
      `${this.apiBase}/api/alerts/${this.userId()}/${alertId}/ack`,
      {},
    );
  }

  public sendEmail(payload: {
    reportId?: string;
    recipientEmail: string;
    subject: string;
    tldr?: string;
  }): Observable<{ log: EmailDeliveryLog }> {
    return this.http.post<{ log: EmailDeliveryLog }>(`${this.apiBase}/api/email/send`, {
      ...payload,
      userId: this.userId(),
    });
  }
}
