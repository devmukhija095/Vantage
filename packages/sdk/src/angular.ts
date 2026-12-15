import { getGravitonPulseClient } from './pulse-client.js';

/**
 * Drop-in ErrorHandler class compatible with Angular's ErrorHandler token (no compile-time Angular import required).
 */
export class GravitonPulseErrorHandler {
  public handleError(error: unknown): void {
    const client = getGravitonPulseClient();
    client?.reportError(error, 'Angular ErrorHandler');
    if (typeof console !== 'undefined') {
      console.error(error);
    }
  }
}

export function getAngularIntegrationSnippet(params: {
  apiEndpoint: string;
  projectKey: string;
  environment?: string;
}): string {
  const envName = params.environment || 'uat';
  return `// 1. Initialize once in main.ts (before bootstrapApplication)
import { initGravitonPulse, GravitonPulseErrorHandler } from '@graviton/pulse-sdk';

export const pulse = initGravitonPulse({
  endpoint: '${params.apiEndpoint}',
  projectKey: '${params.projectKey}',
  environment: '${envName}',
  releaseVersion: '2026.12.13',
});

// 2. Register in app.config.ts (or AppModule providers)
// { provide: ErrorHandler, useClass: GravitonPulseErrorHandler }

// 3. Wrap HTTP traffic in HttpInterceptor (Angular 17-19)
import { tap } from 'rxjs/operators';
import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';

export const gravitonPulseInterceptor: HttpInterceptorFn = (req, next) => {
  const started = performance.now();
  return next(req).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) {
          pulse.reportApiCall({
            method: req.method,
            url: req.urlWithParams,
            status: event.status,
            durationMs: performance.now() - started,
            responseBody: event.body,
            correlationId: event.headers.get('x-request-id') ?? undefined,
          });
        }
      },
      error: (err) => {
        pulse.reportApiCall({
          method: req.method,
          url: req.urlWithParams,
          status: err?.status ?? 0,
          durationMs: performance.now() - started,
          correlationId: err?.headers?.get?.('x-request-id') ?? undefined,
          errorHint: err?.error?.message || err?.message,
        });
      },
    }),
  );
};`;
}
