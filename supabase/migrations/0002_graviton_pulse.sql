-- ============================================================================
-- Graviton Pulse: Frontend Telemetry, HTTP 200 Drift, Architecture & Patrol Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.pulse_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  name TEXT NOT NULL DEFAULT 'Graviton Enterprise Frontend',
  project_key TEXT NOT NULL UNIQUE,
  repo_path TEXT NOT NULL,
  default_branch TEXT NOT NULL DEFAULT 'main',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pulse_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  environment TEXT NOT NULL,
  kind TEXT NOT NULL,
  owner TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT,
  route TEXT NOT NULL,
  viewport TEXT NOT NULL,
  latest_release TEXT NOT NULL,
  api_endpoint TEXT,
  api_method TEXT,
  http_status INTEGER,
  latency_ms INTEGER,
  correlation_id TEXT,
  occurrences INTEGER NOT NULL DEFAULT 1,
  affected_sessions INTEGER NOT NULL DEFAULT 1,
  session_ids TEXT[] NOT NULL DEFAULT '{}',
  breadcrumbs JSONB NOT NULL DEFAULT '[]'::jsonb,
  network_waterfall JSONB NOT NULL DEFAULT '[]'::jsonb,
  matched_commits JSONB NOT NULL DEFAULT '[]'::jsonb,
  rca_summary TEXT,
  fix_hint TEXT,
  share_token TEXT UNIQUE,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, environment, fingerprint)
);

CREATE TABLE IF NOT EXISTS public.pulse_api_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  environment TEXT NOT NULL,
  method TEXT NOT NULL,
  path_pattern TEXT NOT NULL,
  consumer_routes TEXT[] NOT NULL DEFAULT '{}',
  call_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  p95_latency_ms INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms INTEGER NOT NULL DEFAULT 0,
  latency_samples JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'healthy',
  baseline_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  latest_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  drift_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, environment, method, path_pattern)
);

CREATE TABLE IF NOT EXISTS public.pulse_screen_perf (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  route TEXT NOT NULL,
  sample_count INTEGER NOT NULL DEFAULT 0,
  avg_inp_ms INTEGER NOT NULL DEFAULT 0,
  max_inp_ms INTEGER NOT NULL DEFAULT 0,
  long_task_count INTEGER NOT NULL DEFAULT 0,
  rage_click_count INTEGER NOT NULL DEFAULT 0,
  waterfall_max_depth INTEGER NOT NULL DEFAULT 0,
  avg_js_heap_mb REAL NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, route)
);

CREATE TABLE IF NOT EXISTS public.pulse_repo_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  repo_path TEXT NOT NULL,
  branch TEXT NOT NULL,
  commit_hash TEXT NOT NULL,
  commit_message TEXT NOT NULL,
  summary JSONB NOT NULL,
  deploy_diff JSONB,
  architecture JSONB NOT NULL,
  patrol JSONB NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pulse_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  environment TEXT NOT NULL,
  version TEXT NOT NULL,
  commit_hash TEXT,
  deployed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sessions_count INTEGER NOT NULL DEFAULT 0,
  crash_count INTEGER NOT NULL DEFAULT 0,
  drift_count INTEGER NOT NULL DEFAULT 0,
  chunk_error_count INTEGER NOT NULL DEFAULT 0,
  freeze_count INTEGER NOT NULL DEFAULT 0,
  p95_latency_ms INTEGER NOT NULL DEFAULT 0,
  stability_score INTEGER NOT NULL DEFAULT 100,
  UNIQUE (project_id, environment, version)
);

CREATE TABLE IF NOT EXISTS public.pulse_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.pulse_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  tldr TEXT NOT NULL,
  markdown_body TEXT NOT NULL,
  html_body TEXT NOT NULL,
  share_token TEXT UNIQUE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
