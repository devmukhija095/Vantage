import { describe, expect, it } from 'vitest';
import { DeployWebhookSchema, TelemetryIngestSchema } from '../schemas.js';

describe('Graviton Pulse shared schemas', () => {
  it('validates PII-masked telemetry ingest payloads', () => {
    const parsed = TelemetryIngestSchema.parse({
      projectKey: 'gp_live_demo_key',
      environment: 'uat',
      releaseVersion: '2026.12.13-rc1',
      sessionId: 'sess_abc123',
      route: '/v2/settlement',
      viewport: '1366x768',
      eventType: 'api_error',
      title: 'POST /api/v2/settlement/send-link failed (500)',
      message: 'Gateway timeout on bulk repayment batch',
      apiEndpoint: '/api/v2/settlement/send-link',
      apiMethod: 'POST',
      httpStatus: 500,
      latencyMs: 2480,
      breadcrumbs: [
        {
          ts: '2026-12-13T00:00:00.000Z',
          kind: 'click',
          label: 'Button: Send Repayment Link',
          route: '/v2/settlement',
          masked: true,
        },
      ],
    });

    expect(parsed.environment).toBe('uat');
    expect(parsed.breadcrumbs).toHaveLength(1);
  });

  it('validates deploy webhook payloads with defaults', () => {
    const webhook = DeployWebhookSchema.parse({
      version: 'release/2026-12-13',
      commitHash: 'b194e7788',
    });
    expect(webhook.environment).toBe('uat');
    expect(webhook.runScan).toBe(true);
  });
});
