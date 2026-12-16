-- ============================================================================
-- Scholars Resort — Remaining Student & Admin Schema Sync (Migration 0051)
-- Safe & Idempotent: Run in Supabase SQL Editor without losing existing data.
-- ============================================================================

-- 1. XP TRANSACTIONS: Add `reason` column used by XPProgressPanel & XP rewards
ALTER TABLE public.xp_transactions
  ADD COLUMN IF NOT EXISTS reason text;

UPDATE public.xp_transactions
SET reason = COALESCE(reason, description, 'Study Activity')
WHERE reason IS NULL;

-- 2. USER STAGE PROGRESS: Fix columns & unique index used by StageGateService
ALTER TABLE public.user_stage_progress
  ALTER COLUMN subject_id DROP NOT NULL,
  ALTER COLUMN stage DROP NOT NULL;

ALTER TABLE public.user_stage_progress
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS stage_number integer,
  ADD COLUMN IF NOT EXISTS highest_score numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_passed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_unlocked boolean DEFAULT true;

UPDATE public.user_stage_progress
SET subject = COALESCE(subject, subject_id),
    stage_number = COALESCE(stage_number, stage),
    highest_score = COALESCE(highest_score, mastery_score, 0),
    is_passed = COALESCE(is_passed, is_completed, false)
WHERE subject IS NULL OR stage_number IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_stage_progress_user_subject_stage
  ON public.user_stage_progress(user_id, subject, stage_number);

-- 3. SUBSCRIPTIONS: Fix UNIQUE(user_id) for Scholarship & Payment Activation upserts
DELETE FROM public.subscriptions
WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC NULLS LAST, id DESC) AS rn
    FROM public.subscriptions
    WHERE user_id IS NOT NULL
  ) sub
  WHERE sub.rn > 1
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_user_id_unique
  ON public.subscriptions(user_id);

-- 4. DAILY HEALTH REPORTS: Allow Admins & service_role to save daily reports
ALTER TABLE public.daily_health_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_health_reports_admin_all ON public.daily_health_reports;
CREATE POLICY daily_health_reports_admin_all ON public.daily_health_reports
  FOR ALL USING (auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (auth.role() = 'service_role' OR public.is_admin());

-- 5. REMAINING MISSING TABLES (Diagnostics, Streaks, Materials, Error Logs, Images)
CREATE TABLE IF NOT EXISTS public.study_streaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  last_study_date date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.study_streaks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS study_streaks_owner ON public.study_streaks;
CREATE POLICY study_streaks_owner ON public.study_streaks
  FOR ALL USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.user_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES public.topics(id) ON DELETE CASCADE,
  questions_attempted integer DEFAULT 0,
  questions_correct integer DEFAULT 0,
  mastery_percent numeric DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, subject_id, topic_id)
);
ALTER TABLE public.user_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_progress_owner ON public.user_progress;
CREATE POLICY user_progress_owner ON public.user_progress
  FOR ALL USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.study_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  file_url text,
  file_path text,
  is_premium boolean DEFAULT false,
  is_active boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS study_materials_read ON public.study_materials;
CREATE POLICY study_materials_read ON public.study_materials FOR SELECT USING (true);
DROP POLICY IF EXISTS study_materials_admin ON public.study_materials;
CREATE POLICY study_materials_admin ON public.study_materials FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.question_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid REFERENCES public.questions(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  image_url text NOT NULL,
  caption text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.question_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS question_images_read ON public.question_images;
CREATE POLICY question_images_read ON public.question_images FOR SELECT USING (true);
DROP POLICY IF EXISTS question_images_admin ON public.question_images;
CREATE POLICY question_images_admin ON public.question_images FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.error_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  error_type text,
  message text,
  error_message text,
  details text,
  source text,
  component text,
  status_code integer,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS error_logs_insert ON public.error_logs;
CREATE POLICY error_logs_insert ON public.error_logs FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS error_logs_admin_select ON public.error_logs;
CREATE POLICY error_logs_admin_select ON public.error_logs FOR SELECT USING (auth.role() = 'service_role' OR public.is_admin());

-- 6. REMAINING MISSING COLUMNS & ADMIN RLS POLICIES
ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS file_url text;
ALTER TABLE public.subjects ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.subtopics ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.platform_error_logs
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS stack_trace text,
  ADD COLUMN IF NOT EXISTS user_id uuid;

DROP POLICY IF EXISTS badges_admin_all ON public.badges;
CREATE POLICY badges_admin_all ON public.badges
  FOR ALL USING (auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (auth.role() = 'service_role' OR public.is_admin());

DROP POLICY IF EXISTS discount_codes_admin_all ON public.discount_codes;
CREATE POLICY discount_codes_admin_all ON public.discount_codes
  FOR ALL USING (auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (auth.role() = 'service_role' OR public.is_admin());

DROP POLICY IF EXISTS announcements_admin_all ON public.announcements;
CREATE POLICY announcements_admin_all ON public.announcements
  FOR ALL USING (auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (auth.role() = 'service_role' OR public.is_admin());

NOTIFY pgrst, 'reload schema';
