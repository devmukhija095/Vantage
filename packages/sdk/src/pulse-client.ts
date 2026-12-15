import type {
  BreadcrumbStep,
  EnvironmentName,
  NetworkTraceEntry,
  TelemetryIngestPayload,
} from '@vantage/shared';
import {
  extractSchemaShape,
  maskPiiString,
  normalizeEndpointPath,
  sanitizeElementLabel,
} from './scrubber.js';

export interface GravitonPulseOptions {
  endpoint: string;
  projectKey: string;
  environment?: EnvironmentName;
  releaseVersion?: string;
  commitHash?: string;
  captureConsoleErrors?: boolean;
  captureLongTasks?: boolean;
}

const MAX_BREADCRUMBS = 15;
const MAX_WATERFALL = 15;

export class GravitonPulseClient {
  private readonly breadcrumbs: BreadcrumbStep[] = [];
  private readonly waterfall: NetworkTraceEntry[] = [];
  private readonly sessionId = createSessionId();
  private currentRoute = '/';
  private started = false;
  private lastClickTarget = '';
  private recentClickTimestamps: number[] = [];
  private routeRequestCount = 0;
  private cleanups: Array<() => void> = [];

  constructor(private readonly options: GravitonPulseOptions) {}

  public start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.currentRoute = window.location.pathname || '/';
    this.pushBreadcrumb({
      ts: new Date().toISOString(),
      kind: 'route',
      label: `Opened ${this.currentRoute}`,
      route: this.currentRoute,
      masked: true,
    });

    if (this.options.captureConsoleErrors !== false) {
      const onError = (event: ErrorEvent) => {
        const message = maskPiiString(event.message || 'Unhandled runtime error');
        const isChunk = /ChunkLoadError|Loading chunk .* failed/i.test(message);
        void this.sendPayload({
          eventType: isChunk ? 'chunk_error' : 'runtime_error',
          title: message.slice(0, 140),
          message,
          stack: event.error instanceof Error ? maskPiiString(event.error.stack || '') : undefined,
        });
      };

      const onRejection = (event: PromiseRejectionEvent) => {
        const reason =
          event.reason instanceof Error
            ? event.reason.message
            : typeof event.reason === 'string'
              ? event.reason
              : 'Unhandled promise rejection';
        const message = maskPiiString(reason);
        const isChunk = /ChunkLoadError|Loading chunk .* failed/i.test(message);
        void this.sendPayload({
          eventType: isChunk ? 'chunk_error' : 'runtime_error',
          title: message.slice(0, 140),
          message,
          stack: event.reason instanceof Error ? maskPiiString(event.reason.stack || '') : undefined,
        });
      };

      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
      this.cleanups.push(() => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
      });
    }

    const onClick = (ev: MouseEvent) => {
      const info = sanitizeElementLabel(ev.target);
      const now = Date.now();
      this.pushBreadcrumb({
        ts: new Date(now).toISOString(),
        kind: 'click',
        label: info.label,
        route: this.currentRoute,
        masked: info.masked,
      });

      if (info.label === this.lastClickTarget) {
        this.recentClickTimestamps = this.recentClickTimestamps.filter((t) => now - t <= 1200);
        this.recentClickTimestamps.push(now);
        if (this.recentClickTimestamps.length >= 3) {
          this.recentClickTimestamps = [];
          this.pushBreadcrumb({
            ts: new Date(now).toISOString(),
            kind: 'rage_click',
            label: `Rage-click on ${info.label}`,
            route: this.currentRoute,
            masked: true,
          });
          void this.sendPayload({
            eventType: 'rage_click',
            title: `Rage-click freeze detected on ${this.currentRoute}`,
            message: `User rapidly clicked "${info.label}" 3+ times inside 1.2s — check stuck loader or disabled handler.`,
          });
        }
      } else {
        this.lastClickTarget = info.label;
        this.recentClickTimestamps = [now];
      }
    };

    document.addEventListener('click', onClick, true);
    this.cleanups.push(() => document.removeEventListener('click', onClick, true));

    if (this.options.captureLongTasks !== false && typeof PerformanceObserver !== 'undefined') {
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.duration >= 220) {
              this.pushBreadcrumb({
                ts: new Date().toISOString(),
                kind: 'longtask',
                label: `Main-thread stall (${Math.round(entry.duration)}ms)`,
                route: this.currentRoute,
                durationMs: Math.round(entry.duration),
              });
              if (entry.duration >= 450) {
                void this.sendPayload({
                  eventType: 'ui_freeze',
                  title: `UI thread blocked ${Math.round(entry.duration)}ms on ${this.currentRoute}`,
                  message: `Browser long task exceeded freeze threshold (${Math.round(entry.duration)}ms).`,
                  inpMs: Math.round(entry.duration),
                  jsHeapMb: readJsHeapMb(),
                });
              }
            }
          }
        });
        observer.observe({ entryTypes: ['longtask'] });
        this.cleanups.push(() => observer.disconnect());
      } catch {
        // Longtask observer unsupported in some contexts
      }
    }
  }

  public stop(): void {
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
    this.started = false;
  }

  public trackRoute(nextRoute: string): void {
    this.currentRoute = nextRoute || '/';
    this.routeRequestCount = 0;
    this.pushBreadcrumb({
      ts: new Date().toISOString(),
      kind: 'route',
      label: `Navigated to ${this.currentRoute}`,
      route: this.currentRoute,
      masked: true,
    });
  }

  public reportError(err: unknown, contextLabel?: string): void {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const message = maskPiiString(rawMsg);
    const isChunk = /ChunkLoadError|Loading chunk .* failed/i.test(message);
    const stack = err instanceof Error ? maskPiiString(err.stack || '') : undefined;

    this.pushBreadcrumb({
      ts: new Date().toISOString(),
      kind: 'error',
      label: contextLabel ? maskPiiString(contextLabel) : message.slice(0, 90),
      route: this.currentRoute,
      masked: true,
    });

    void this.sendPayload({
      eventType: isChunk ? 'chunk_error' : 'runtime_error',
      title: maskPiiString(contextLabel || message).slice(0, 140),
      message,
      stack,
      jsHeapMb: readJsHeapMb(),
    });
  }

  public reportApiCall(params: {
    method: string;
    url: string;
    status: number;
    durationMs: number;
    responseBody?: unknown;
    correlationId?: string;
    errorHint?: string;
  }): void {
    if (params.url.includes('/api/pulse/ingest')) {
      return;
    }

    const pathPattern = normalizeEndpointPath(params.url);
    const cleanMethod = params.method.toUpperCase();
    const trace: NetworkTraceEntry = {
      ts: new Date().toISOString(),
      method: cleanMethod,
      url: pathPattern,
      pathPattern,
      status: params.status,
      durationMs: Math.round(params.durationMs),
      correlationId: params.correlationId,
      errorHint: params.errorHint ? maskPiiString(params.errorHint) : undefined,
    };

    this.waterfall.push(trace);
    if (this.waterfall.length > MAX_WATERFALL) {
      this.waterfall.shift();
    }

    this.routeRequestCount += 1;
    this.pushBreadcrumb({
      ts: trace.ts,
      kind: 'api',
      label: `${cleanMethod} ${pathPattern}`,
      route: this.currentRoute,
      durationMs: trace.durationMs,
      status: params.status,
    });

    const schemaShape = extractSchemaShape(params.responseBody);
    const hasLogicalFailure =
      params.responseBody &&
      typeof params.responseBody === 'object' &&
      !Array.isArray(params.responseBody) &&
      (('success' in params.responseBody && (params.responseBody as { success?: unknown }).success === false) ||
        ('ok' in params.responseBody && (params.responseBody as { ok?: unknown }).ok === false));

    const isError = params.status >= 400 || params.status === 0 || hasLogicalFailure;

    void this.sendPayload({
      eventType: isError ? 'api_error' : 'api_observation',
      title: isError
        ? `${cleanMethod} ${pathPattern} failed (${params.status})`
        : `${cleanMethod} ${pathPattern} (${params.status})`,
      message: isError
        ? maskPiiString(params.errorHint || `API failed with status ${params.status}`)
        : `Observed response shape in ${trace.durationMs}ms`,
      apiEndpoint: pathPattern,
      apiMethod: cleanMethod,
      httpStatus: params.status,
      latencyMs: trace.durationMs,
      correlationId: params.correlationId,
      schemaShape,
      waterfallCount: this.routeRequestCount,
      jsHeapMb: readJsHeapMb(),
    });
  }

  public async sendTestPing(): Promise<boolean> {
    return this.sendPayload({
      eventType: 'ping',
      title: 'SDK Live Verification Ping',
      message: `Connected from ${this.currentRoute}`,
      jsHeapMb: readJsHeapMb(),
    });
  }

  private pushBreadcrumb(step: BreadcrumbStep): void {
    this.breadcrumbs.push(step);
    if (this.breadcrumbs.length > MAX_BREADCRUMBS) {
      this.breadcrumbs.shift();
    }
  }

  private async sendPayload(
    partial: Omit<
      TelemetryIngestPayload,
      'projectKey' | 'environment' | 'releaseVersion' | 'commitHash' | 'sessionId' | 'route' | 'viewport' | 'breadcrumbs' | 'networkWaterfall'
    >,
  ): Promise<boolean> {
    const payload: TelemetryIngestPayload = {
      projectKey: this.options.projectKey,
      environment: this.options.environment ?? 'uat',
      releaseVersion: this.options.releaseVersion ?? '1.0.0',
      commitHash: this.options.commitHash,
      sessionId: this.sessionId,
      route: this.currentRoute,
      viewport:
        typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '1366x768',
      breadcrumbs: [...this.breadcrumbs],
      networkWaterfall: [...this.waterfall],
      ...partial,
    };

    const url = `${this.options.endpoint.replace(/\/$/, '')}/api/pulse/ingest`;
    const body = JSON.stringify(payload);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      });
      return res.ok;
    } catch {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          return navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
        } catch {
          return false;
        }
      }
      return false;
    }
  }
}

let sharedClient: GravitonPulseClient | null = null;

export function initGravitonPulse(options: GravitonPulseOptions): GravitonPulseClient {
  if (sharedClient) {
    sharedClient.stop();
  }
  sharedClient = new GravitonPulseClient(options);
  sharedClient.start();
  return sharedClient;
}

export function getGravitonPulseClient(): GravitonPulseClient | null {
  return sharedClient;
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gp_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `gp_${Math.random().toString(36).slice(2, 12)}`;
}

function readJsHeapMb(): number | undefined {
  if (typeof performance === 'undefined') return undefined;
  const perfWithMemory = performance as Performance & {
    memory?: { usedJSHeapSize?: number };
  };
  const bytes = perfWithMemory.memory?.usedJSHeapSize;
  return typeof bytes === 'number' ? Math.round((bytes / (1024 * 1024)) * 10) / 10 : undefined;
}
