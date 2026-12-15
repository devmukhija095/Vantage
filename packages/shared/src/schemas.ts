import { z } from 'zod';
import type { SchemaShapeMap } from './types.js';

export const EnvironmentSchema = z.enum(['local', 'dev', 'uat', 'prod']);

export const IncidentKindSchema = z.enum([
  'runtime_error',
  'api_error',
  'schema_drift',
  'chunk_error',
  'ui_freeze',
  'rage_click',
]);

export const BreadcrumbStepSchema = z.object({
  ts: z.string().min(1),
  kind: z.enum(['route', 'click', 'form', 'longtask', 'api', 'error', 'rage_click']),
  label: z.string().max(240),
  route: z.string().max(240),
  durationMs: z.number().nonnegative().optional(),
  status: z.number().int().optional(),
  masked: z.boolean().optional(),
  detail: z.string().max(400).optional(),
});

export const NetworkTraceEntrySchema = z.object({
  ts: z.string().min(1),
  method: z.string().min(1).max(16),
  url: z.string().max(500),
  pathPattern: z.string().max(300),
  status: z.number().int(),
  durationMs: z.number().nonnegative(),
  correlationId: z.string().max(120).optional(),
  schemaChanged: z.boolean().optional(),
  errorHint: z.string().max(300).optional(),
});

export const SchemaFieldDescriptorSchema: z.ZodType<SchemaShapeMap> = z.lazy(() =>
  z.record(
    z.string(),
    z.object({
      type: z.string(),
      nullable: z.boolean(),
      sampleCount: z.number().int().nonnegative(),
      nullCount: z.number().int().nonnegative(),
      enumValues: z.array(z.string()).max(20).optional(),
      nested: SchemaFieldDescriptorSchema.optional(),
    }),
  ),
);

export const TelemetryIngestSchema = z.object({
  projectKey: z.string().trim().min(4).max(120),
  environment: EnvironmentSchema.default('uat'),
  releaseVersion: z.string().trim().min(1).max(80).default('0.0.0-local'),
  commitHash: z.string().trim().max(64).optional(),
  sessionId: z.string().trim().min(1).max(120),
  route: z.string().trim().max(240).default('/'),
  viewport: z.string().trim().max(40).default('1366x768'),
  eventType: z.union([IncidentKindSchema, z.enum(['api_observation', 'ping'])]),
  title: z.string().trim().min(1).max(240),
  message: z.string().trim().max(2000),
  stack: z.string().max(8000).optional(),
  apiEndpoint: z.string().max(400).optional(),
  apiMethod: z.string().max(16).optional(),
  httpStatus: z.number().int().optional(),
  latencyMs: z.number().nonnegative().optional(),
  correlationId: z.string().max(120).optional(),
  schemaShape: SchemaFieldDescriptorSchema.optional(),
  errorKeys: z.array(z.string().max(80)).max(20).optional(),
  breadcrumbs: z.array(BreadcrumbStepSchema).max(30).default([]),
  networkWaterfall: z.array(NetworkTraceEntrySchema).max(30).optional(),
  inpMs: z.number().nonnegative().optional(),
  jsHeapMb: z.number().nonnegative().optional(),
  waterfallCount: z.number().int().nonnegative().optional(),
});

export const TriggerRepoScanSchema = z.object({
  repoPath: z.string().trim().min(2).max(500).optional(),
  branch: z.string().trim().max(120).optional(),
});

export const DeployWebhookSchema = z.object({
  projectKey: z.string().trim().min(4).max(120).optional(),
  environment: EnvironmentSchema.default('uat'),
  version: z.string().trim().min(1).max(80),
  commitHash: z.string().trim().max(64).optional(),
  repoPath: z.string().trim().max(500).optional(),
  runScan: z.boolean().default(true),
});

export const UpdateIncidentStatusSchema = z.object({
  status: z.enum(['open', 'resolved', 'ignored']),
});

export const GenerateReportSchema = z.object({
  environment: EnvironmentSchema.optional(),
});

export const UpdateProjectSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  repoPath: z.string().trim().min(2).max(500).optional(),
  defaultBranch: z.string().trim().min(1).max(100).optional(),
});
