-- ============================================================================
-- Vantage: Initial PostgreSQL + pgvector Schema
-- Covers: Profiles, Stack Sync, Skill Memory, Conversations, Background Jobs,
--         Reports Vault, Job Leads (#1), Stack Alerts (#10), Email Logs, Cache
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- Keep updated_at current on mutable tables
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. User Profiles & Personalization
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  full_name TEXT,
  skill_level TEXT NOT NULL DEFAULT 'intermediate'
    CHECK (skill_level IN ('beginner', 'intermediate', 'senior')),
  role_pack TEXT NOT NULL DEFAULT 'developer'
    CHECK (role_pack IN ('developer', 'founder', 'student')),
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  digest_schedule TEXT NOT NULL DEFAULT 'daily'
    CHECK (digest_schedule IN ('daily', 'weekly', 'off')),
  digest_hour_utc SMALLINT NOT NULL DEFAULT 3 CHECK (digest_hour_utc BETWEEN 0 AND 23),
  daily_job_quota INTEGER NOT NULL DEFAULT 10 CHECK (daily_job_quota > 0),
  daily_email_quota INTEGER NOT NULL DEFAULT 10 CHECK (daily_email_quota > 0),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Synced Tech Stack Dependencies (package.json / requirements.txt / manual)
CREATE TABLE IF NOT EXISTS public.user_stack_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL,
  current_version TEXT NOT NULL,
  ecosystem TEXT NOT NULL DEFAULT 'npm'
    CHECK (ecosystem IN ('npm', 'pypi', 'github', 'custom')),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('package_json', 'requirements_txt', 'github_repo', 'manual')),
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, package_name, ecosystem)
);

CREATE INDEX IF NOT EXISTS idx_user_stack_user
  ON public.user_stack_dependencies(user_id);

-- 3. Persistent Skill Memory (Vector RAG per user)
CREATE TABLE IF NOT EXISTS public.skill_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  summary TEXT NOT NULL,
  mastery_level TEXT NOT NULL DEFAULT 'learning'
    CHECK (mastery_level IN ('new', 'learning', 'proficient')),
  embedding VECTOR(768),
  last_practiced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_skill_memory_user
  ON public.skill_memory(user_id);

-- 4. Persisted Conversations & Voice/Text Turns
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Mission Control Session',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.conversation_turns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  input_mode TEXT NOT NULL DEFAULT 'voice' CHECK (input_mode IN ('voice', 'text')),
  raw_transcript TEXT NOT NULL,
  edited_transcript TEXT,
  spoken_summary TEXT,
  action_cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  agents_used TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversation_turns_conv
  ON public.conversation_turns(conversation_id, created_at);

-- 5. Reports Vault (Saved Research, Radar, Job Digests & Shareable Links)
CREATE TABLE IF NOT EXISTS public.reports_vault (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('research', 'tech_radar', 'job_digest', 'stack_alert')),
  tldr TEXT NOT NULL,
  markdown_body TEXT NOT NULL,
  html_body TEXT NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  agents_used TEXT[] NOT NULL DEFAULT '{}',
  share_token TEXT UNIQUE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  embedding VECTOR(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_vault_user
  ON public.reports_vault(user_id, created_at DESC);

-- 6. Async Background Research Jobs (Tracked by UI Mission Control + pg-boss)
CREATE TABLE IF NOT EXISTS public.research_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('bg_research', 'tech_radar', 'job_hunter', 'stack_alert')),
  query TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  active_agent TEXT,
  current_step TEXT,
  progress_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  result_report_id UUID REFERENCES public.reports_vault(id) ON DELETE SET NULL,
  error_message TEXT,
  pgboss_job_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_research_jobs_user_status
  ON public.research_jobs(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_jobs_dedupe
  ON public.research_jobs(user_id, dedupe_hash, created_at DESC);

-- 7. Feature #1: Auto Job / Freelance Leads & Drafted Answers
CREATE TABLE IF NOT EXISTS public.job_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  source TEXT NOT NULL,
  apply_url TEXT NOT NULL,
  location TEXT,
  compensation TEXT,
  match_score SMALLINT NOT NULL CHECK (match_score BETWEEN 0 AND 100),
  match_reason TEXT NOT NULL,
  drafted_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'saved', 'applied', 'dismissed')),
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, apply_url)
);

CREATE INDEX IF NOT EXISTS idx_job_leads_user_score
  ON public.job_leads(user_id, match_score DESC, created_at DESC);

-- 8. Feature #10: Zero-Noise Breaking Changes & CVE Alerts
CREATE TABLE IF NOT EXISTS public.stack_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL,
  current_version TEXT NOT NULL,
  latest_version TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'info')),
  is_breaking BOOLEAN NOT NULL DEFAULT FALSE,
  is_cve BOOLEAN NOT NULL DEFAULT FALSE,
  cve_id TEXT,
  summary TEXT NOT NULL,
  impact_reason TEXT NOT NULL,
  migration_snippet TEXT,
  source_url TEXT NOT NULL,
  published_at TIMESTAMPTZ,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stack_alerts_user
  ON public.stack_alerts(user_id, acknowledged, created_at DESC);

-- 9. Email Delivery Logs & Daily Quota Enforcement
CREATE TABLE IF NOT EXISTS public.email_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  report_id UUID REFERENCES public.reports_vault(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed', 'bounced')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_email_logs_user_date
  ON public.email_delivery_logs(user_id, created_at DESC);

-- 10. Shared Tech Digest Cache (avoids duplicate searches across users)
CREATE TABLE IF NOT EXISTS public.cached_tech_digests (
  topic_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- ============================================================================
-- Row Level Security (Supabase Auth Isolation)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stack_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stack_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_delivery_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_owner" ON public.profiles
  FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "stack_owner" ON public.user_stack_dependencies
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "memory_owner" ON public.skill_memory
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "conversations_owner" ON public.conversations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "turns_owner" ON public.conversation_turns
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reports_owner" ON public.reports_vault
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reports_public_share" ON public.reports_vault
  FOR SELECT USING (is_public = TRUE AND share_token IS NOT NULL);
CREATE POLICY "jobs_owner" ON public.research_jobs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "leads_owner" ON public.job_leads
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "alerts_owner" ON public.stack_alerts
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "email_logs_owner" ON public.email_delivery_logs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
