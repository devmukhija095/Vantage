import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractSchemaShape, maskPiiString, normalizeEndpointPath } from '@graviton/pulse-sdk';
import { buildApp } from '../app.js';
import { runReadOnlyRepoScan } from '../services/ast-scanner.service.js';
import { detectSchemaDrift } from '../services/schema-drift.service.js';

describe('Graviton Pulse SDK PII & Schema Helpers', () => {
  it('masks fintech PII (PAN, Aadhaar, Phone, JWT) inside browser strings', () => {
    const input = 'Token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb failed for ABCDE1234F phone 9876543210';
    const masked = maskPiiString(input);
    expect(masked).not.toContain('ABCDE1234F');
    expect(masked).not.toContain('9876543210');
    expect(masked).not.toContain('eyJhbGci');
    expect(masked).toContain('[MASKED_PAN]');
    expect(masked).toContain('[MASKED_PHONE]');
  });

  it('normalizes dynamic endpoint URLs and extracts value-free JSON schema shapes', () => {
    expect(normalizeEndpointPath('/api/v2/loans/48219/settlement?branch=1')).toBe(
      '/api/v2/loans/:id/settlement',
    );

    const shape = extractSchemaShape({
      loanId: 'LN-8821',
      dueAmount: 42500,
      status: 'PENDING',
    });

    expect(shape?.['loanId']?.type).toBe('string');
    expect(shape?.['dueAmount']?.type).toBe('number');
    expect(shape?.['status']?.enumValues).toEqual(['PENDING']);
    expect(JSON.stringify(shape)).not.toContain('42500');
    expect(JSON.stringify(shape)).not.toContain('LN-8821');
  });

  it('detects silent HTTP 200 nullable/type/enum drift against baseline', () => {
    const baseline = extractSchemaShape({
      dueAmount: 42500,
      status: 'PENDING',
    })!;
    const drifted = extractSchemaShape({
      dueAmount: null,
      status: 'PARTIAL_HOLD',
    })!;

    const diffs = detectSchemaDrift(baseline, drifted);
    expect(diffs.some((d) => d.path === 'dueAmount' && d.kind === 'now_nullable')).toBe(true);
    expect(diffs.some((d) => d.path === 'status' && d.kind === 'unexpected_enum')).toBe(true);
  });
});

describe('Graviton Pulse AST Scanner & API Integration', () => {
  let tmpRepo = '';

  beforeAll(async () => {
    tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'graviton-pulse-test-'));
    await fs.mkdir(path.join(tmpRepo, 'src', 'app', 'settlement'), { recursive: true });
    await fs.writeFile(
      path.join(tmpRepo, 'package.json'),
      JSON.stringify({
        name: 'sample-angular',
        dependencies: {
          'chart.js': '^4.4.0',
          echarts: '^5.5.0',
          rxjs: '^7.8.0',
        },
      }),
    );
    await fs.writeFile(
      path.join(tmpRepo, 'src', 'app', 'app.routes.ts'),
      `
      export const routes = [
        { path: 'login', loadComponent: () => import('./login') },
        { path: 'settlement', canActivate: [authGuard], component: SettlementComponent },
        { path: 'admin-leak', component: AdminPanelComponent }
      ];
      `,
    );
    await fs.writeFile(
      path.join(tmpRepo, 'src', 'app', 'settlement', 'settlement.component.ts'),
      `
      import { Component } from '@angular/core';
      @Component({ selector: 'app-settlement', template: '' })
      export class SettlementComponent {
        load(http: any) {
          http.get('/api/v2/settlement/summary').subscribe((res: any) => console.log(res));
        }
      }
      `,
    );
  });

  afterAll(async () => {
    if (tmpRepo) {
      await fs.rm(tmpRepo, { recursive: true, force: true });
    }
  });

  it('detects unprotected routes, uncleaned RxJS subscribe leaks, and duplicate libraries', async () => {
    const scan = await runReadOnlyRepoScan({
      projectId: 'proj_test',
      repoPath: tmpRepo,
    });

    expect(scan.summary.totalRoutes).toBe(3);
    expect(scan.summary.guardedRoutes).toBe(1);
    expect(scan.summary.unprotectedRoutes).toBe(1);
    expect(scan.summary.rxjsLeakCount).toBe(1);
    expect(scan.summary.duplicateLibCount).toBe(1);
    expect(scan.summary.apiEndpointsCount).toBe(1);
  });

  it('ingests telemetry, catches silent 200 drift, supports simulate & deploy webhook', async () => {
    const app = await buildApp({ logger: false });
    await app.ready();

    try {
      const simRes = await app.inject({
        method: 'POST',
        url: '/api/pulse/simulate',
      });
      expect(simRes.statusCode).toBe(200);
      const simBody = simRes.json() as {
        eventsProcessed: number;
        overview: {
          incidents: Array<{ shareToken?: string; id: string }>;
          contracts: Array<{ status: string; id: string }>;
        };
      };
      expect(simBody.eventsProcessed).toBe(4);
      expect(simBody.overview.incidents.length).toBeGreaterThanOrEqual(2);
      expect(simBody.overview.contracts.some((c) => c.status === 'drifted')).toBe(true);

      const firstContract = simBody.overview.contracts.find((c) => c.status === 'drifted')!;
      const approveRes = await app.inject({
        method: 'POST',
        url: `/api/pulse/contracts/${firstContract.id}/approve-baseline`,
      });
      expect(approveRes.statusCode).toBe(200);

      const firstIncident = simBody.overview.incidents[0]!;
      const shareRes = await app.inject({
        method: 'GET',
        url: `/api/pulse/share/${firstIncident.shareToken}`,
      });
      expect(shareRes.statusCode).toBe(200);

      const deployRes = await app.inject({
        method: 'POST',
        url: '/api/pulse/webhooks/deploy',
        payload: {
          environment: 'uat',
          version: '2026.12.13-rc2',
          commitHash: 'abc1234',
          runScan: false,
        },
      });
      expect(deployRes.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  }, 15_000);
});
