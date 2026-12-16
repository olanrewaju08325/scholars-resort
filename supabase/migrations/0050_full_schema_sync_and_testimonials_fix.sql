-- ============================================================================
-- Scholars Resort — Full Database Sync & Testimonials Fix (Migration 0050)
-- Safe & Idempotent: Run in Supabase SQL Editor without losing existing data.
-- ============================================================================

-- 1. BACKFILL MISSING PROFILES & ADD DEVICE LOCK COLUMNS
-- Fixes foreign-key errors when newly created or older accounts save
-- Testimonials, Manual Payments, Bookmarks, or Study Goals.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_device_mode text DEFAULT 'desktop',
  ADD COLUMN IF NOT EXISTS device_mode text DEFAULT 'desktop',
  ADD COLUMN IF NOT EXISTS study_streak integer DEFAULT 0;

INSERT INTO public.profiles (id, full_name, email, phone_number, role, has_paid, preferred_device_mode)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1), 'Student'),
  COALESCE(u.email, u.id::text || '@scholarsresort.com'),
  u.raw_user_meta_data->>'phone_number',
  CASE
    WHEN lower(COALESCE(u.email, '')) IN ('admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com') THEN 'admin'
    ELSE 'student'
  END,
  CASE
    WHEN lower(COALESCE(u.email, '')) IN ('admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com') THEN true
    ELSE false
  END,
  COALESCE(u.raw_user_meta_data->>'preferred_device_mode', 'desktop')
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  final_role text := 'student';
  final_has_paid boolean := false;
BEGIN
  IF lower(COALESCE(new.email, '')) IN ('admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com') THEN
    final_role := 'admin';
    final_has_paid := true;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone_number, role, has_paid, preferred_device_mode)
  VALUES (
    new.id,
    COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1), 'Student'),
    COALESCE(new.email, new.id::text || '@scholarsresort.com'),
    new.raw_user_meta_data->>'phone_number',
    final_role,
    final_has_paid,
    COALESCE(new.raw_user_meta_data->>'preferred_device_mode', 'desktop')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

-- 2. TESTIMONIALS & CONSTRUCTIVE REVIEWS TABLE + RLS
CREATE TABLE IF NOT EXISTS public.testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  author_role text NOT NULL DEFAULT 'UTME Candidate',
  target_course text,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  headline text NOT NULL,
  experience text NOT NULL,
  suggestions text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  featured boolean NOT NULL DEFAULT false,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_testimonials_user_id ON public.testimonials(user_id);
CREATE INDEX IF NOT EXISTS idx_testimonials_status_created ON public.testimonials(status, featured DESC, created_at DESC);

ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS testimonials_select_policy ON public.testimonials;
CREATE POLICY testimonials_select_policy ON public.testimonials
  FOR SELECT USING (
    status = 'approved'
    OR user_id = auth.uid()
    OR auth.role() = 'service_role'
    OR public.is_admin()
  );

DROP POLICY IF EXISTS testimonials_insert_policy ON public.testimonials;
CREATE POLICY testimonials_insert_policy ON public.testimonials
  FOR INSERT WITH CHECK (
    auth.role() = 'service_role'
    OR (user_id = auth.uid() AND status = 'pending' AND featured = false)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS testimonials_update_policy ON public.testimonials;
CREATE POLICY testimonials_update_policy ON public.testimonials
  FOR UPDATE USING (
    auth.role() = 'service_role'
    OR user_id = auth.uid()
    OR public.is_admin()
  )
  WITH CHECK (
    auth.role() = 'service_role'
    OR (user_id = auth.uid() AND status = 'pending' AND featured = false)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS testimonials_delete_policy ON public.testimonials;
CREATE POLICY testimonials_delete_policy ON public.testimonials
  FOR DELETE USING (
    auth.role() = 'service_role'
    OR user_id = auth.uid()
    OR public.is_admin()
  );

-- 3. MISSING TABLES USED ACROSS STUDENT & ADMIN PANELS

-- 3a. Daily Motivation Quotes (Student Dashboard)
CREATE TABLE IF NOT EXISTS public.daily_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote text NOT NULL,
  author text DEFAULT 'Scholars Resort',
  category text DEFAULT 'motivation',
  is_active boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.daily_quotes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS daily_quotes_select_all ON public.daily_quotes;
CREATE POLICY daily_quotes_select_all ON public.daily_quotes FOR SELECT USING (true);
DROP POLICY IF EXISTS daily_quotes_admin_write ON public.daily_quotes;
CREATE POLICY daily_quotes_admin_write ON public.daily_quotes FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

-- 3b. XP Transactions Ledger (Dashboard XP Panel & Rewards)
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL DEFAULT 0,
  source text DEFAULT 'study',
  description text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_xp_transactions_user_created ON public.xp_transactions(user_id, created_at DESC);
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS xp_transactions_select ON public.xp_transactions;
CREATE POLICY xp_transactions_select ON public.xp_transactions FOR SELECT USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());
DROP POLICY IF EXISTS xp_transactions_insert ON public.xp_transactions;
CREATE POLICY xp_transactions_insert ON public.xp_transactions FOR INSERT WITH CHECK (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());

-- 3c. Question Error Reports & Admin Correction Queue
CREATE TABLE IF NOT EXISTS public.reported_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  question_id text,
  subject text,
  reason text DEFAULT 'Reported Error',
  details text,
  status text NOT NULL DEFAULT 'pending',
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reported_errors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reported_errors_insert ON public.reported_errors;
CREATE POLICY reported_errors_insert ON public.reported_errors FOR INSERT WITH CHECK (auth.role() IN ('authenticated', 'service_role') OR public.is_admin());
DROP POLICY IF EXISTS reported_errors_select ON public.reported_errors;
CREATE POLICY reported_errors_select ON public.reported_errors FOR SELECT USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());
DROP POLICY IF EXISTS reported_errors_admin_update ON public.reported_errors;
CREATE POLICY reported_errors_admin_update ON public.reported_errors FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

-- 3d. Mastery Stage Gate Progress (Student Learning Path)
CREATE TABLE IF NOT EXISTS public.user_stage_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id text NOT NULL,
  topic_id text,
  stage integer NOT NULL DEFAULT 1,
  mastery_score numeric DEFAULT 0,
  is_completed boolean DEFAULT false,
  metadata jsonb DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, subject_id, topic_id)
);
ALTER TABLE public.user_stage_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_stage_progress_owner ON public.user_stage_progress;
CREATE POLICY user_stage_progress_owner ON public.user_stage_progress FOR ALL USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin()) WITH CHECK (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());

-- 3e. Subtopics Taxonomy (Question Classification & Syllabus)
CREATE TABLE IF NOT EXISTS public.subtopics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid REFERENCES public.topics(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE CASCADE,
  name text NOT NULL,
  learning_objectives jsonb DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, name)
);
ALTER TABLE public.subtopics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subtopics_read ON public.subtopics;
CREATE POLICY subtopics_read ON public.subtopics FOR SELECT USING (true);
DROP POLICY IF EXISTS subtopics_admin_write ON public.subtopics;
CREATE POLICY subtopics_admin_write ON public.subtopics FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

-- 3f. System Settings (Topic Progress Sync)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key text PRIMARY KEY,
  value jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS system_settings_read ON public.system_settings;
CREATE POLICY system_settings_read ON public.system_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS system_settings_write ON public.system_settings;
CREATE POLICY system_settings_write ON public.system_settings FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

-- 3g. Textbooks / Library / Legacy Compatibility Tables
CREATE TABLE IF NOT EXISTS public.textbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  author text,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  description text,
  file_url text,
  cover_url text,
  is_active boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.textbooks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS textbooks_read ON public.textbooks;
CREATE POLICY textbooks_read ON public.textbooks FOR SELECT USING (true);
DROP POLICY IF EXISTS textbooks_admin ON public.textbooks;
CREATE POLICY textbooks_admin ON public.textbooks FOR ALL USING (auth.role() = 'service_role' OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.exam_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_session_id uuid REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  question_id uuid REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_answer text,
  is_correct boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.exam_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exam_answers_owner ON public.exam_answers;
CREATE POLICY exam_answers_owner ON public.exam_answers FOR ALL USING (user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin());

-- 4. FIX MISSING COLUMNS ON EXISTING TABLES (STUDENT & ADMIN PANELS)

-- 4a. exam_sessions: Fixes Badges, Student Stats, & Achievements (478+ logged errors!)
ALTER TABLE public.exam_sessions
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS mode text DEFAULT 'cbt',
  ADD COLUMN IF NOT EXISTS is_ai_tutor_locked boolean DEFAULT false;

UPDATE public.exam_sessions
SET created_at = COALESCE(started_at AT TIME ZONE 'UTC', now())
WHERE created_at IS NULL;

-- 4b. user_badges: Fixes Badges & Gamification Engine (279+ logged errors!)
ALTER TABLE public.user_badges
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS badge_key text,
  ADD COLUMN IF NOT EXISTS unlocked_at timestamptz DEFAULT now();

UPDATE public.user_badges
SET user_id = COALESCE(user_id, student_id),
    unlocked_at = COALESCE(unlocked_at, earned_at AT TIME ZONE 'UTC', now())
WHERE user_id IS NULL OR unlocked_at IS NULL;

DROP POLICY IF EXISTS user_badges_select_policy ON public.user_badges;
CREATE POLICY user_badges_select_policy ON public.user_badges
  FOR SELECT USING (
    student_id = auth.uid()
    OR user_id = auth.uid()
    OR auth.role() = 'service_role'
    OR public.is_admin()
  );

DROP POLICY IF EXISTS user_badges_insert_policy ON public.user_badges;
CREATE POLICY user_badges_insert_policy ON public.user_badges
  FOR INSERT WITH CHECK (
    student_id = auth.uid()
    OR user_id = auth.uid()
    OR auth.role() = 'service_role'
    OR public.is_admin()
  );

-- 4c. manual_payments: Device Mode tracking & receipt details
ALTER TABLE public.manual_payments
  ADD COLUMN IF NOT EXISTS device_mode text DEFAULT 'desktop',
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS user_email text,
  ADD COLUMN IF NOT EXISTS user_name text,
  ADD COLUMN IF NOT EXISTS submitted_by uuid;

-- 4d. subscriptions: Fixes Payments Approval, Scholarship Claim, & Student Insights
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS plan text,
  ADD COLUMN IF NOT EXISTS plan_id text,
  ADD COLUMN IF NOT EXISTS start_date timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS started_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS end_date timestamptz;

ALTER TABLE public.subscriptions
  ALTER COLUMN plan_name SET DEFAULT 'UTME Premium';

-- 4e. discount_codes: Fixes Promo/Scholarship redemption counters
ALTER TABLE public.discount_codes
  ADD COLUMN IF NOT EXISTS current_uses integer DEFAULT 0;

UPDATE public.discount_codes
SET current_uses = COALESCE(current_uses, times_used, 0)
WHERE current_uses IS NULL;

-- 4f. subjects & topics: Fixes Subjects Tab, Materials Tab, & Syllabus classification
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS is_official boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS study_material_url text,
  ADD COLUMN IF NOT EXISTS study_materials_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS study_material_url text,
  ADD COLUMN IF NOT EXISTS learning_objectives jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS subtopics jsonb DEFAULT '[]'::jsonb;

-- 4g. questions: Fixes Image Question Manager Tab & subtopic tagging
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS diagram_url text,
  ADD COLUMN IF NOT EXISTS subtopic_id uuid,
  ADD COLUMN IF NOT EXISTS subtopic text,
  ADD COLUMN IF NOT EXISTS learning_objective text;

-- 4h. library_materials & materials: Fixes Admin Materials upload & Library access
ALTER TABLE public.library_materials
  ADD COLUMN IF NOT EXISTS file_path text;

DROP POLICY IF EXISTS materials_admin_all ON public.materials;
CREATE POLICY materials_admin_all ON public.materials
  FOR ALL USING (auth.role() = 'service_role' OR public.is_admin())
  WITH CHECK (auth.role() = 'service_role' OR public.is_admin());

-- 4i. announcements, activity_logs, communication_logs, platform_error_logs, tournament_participants
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS publish_at timestamptz DEFAULT now();

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS plan_type text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE public.communication_logs
  ADD COLUMN IF NOT EXISTS body text,
  ADD COLUMN IF NOT EXISTS content text,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS message_type text,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reset_url text,
  ADD COLUMN IF NOT EXISTS used boolean DEFAULT false;

ALTER TABLE public.platform_error_logs
  ADD COLUMN IF NOT EXISTS component text,
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS status_code integer;

ALTER TABLE public.tournament_participants
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

-- Ensure PostgREST refreshes schema cache immediately
NOTIFY pgrst, 'reload schema';
