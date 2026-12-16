-- Migration 0052: Recommended Textbooks, AI Chapter Analysis, & JAMB Exam Question Pipeline
-- Also removes default "The Life Changer" auto-seeding for Use of English until a new book is uploaded.

-- 1. Upgrade public.textbooks with structured metadata & AI analysis fields
ALTER TABLE public.textbooks
  ADD COLUMN IF NOT EXISTS book_slug TEXT,
  ADD COLUMN IF NOT EXISTS subject_name TEXT NOT NULL DEFAULT 'Use of English',
  ADD COLUMN IF NOT EXISTS genre TEXT NOT NULL DEFAULT 'Compulsory UTME Novel',
  ADD COLUMN IF NOT EXISTS raw_text_excerpt TEXT,
  ADD COLUMN IF NOT EXISTS ai_analysis JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS analysis_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS is_compulsory_english BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_textbooks_book_slug_unique
  ON public.textbooks (book_slug)
  WHERE book_slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_textbooks_subject_active
  ON public.textbooks (subject_name, is_active, is_compulsory_english);

-- 2. Structured Chapter / Section Analysis Table
CREATE TABLE IF NOT EXISTS public.textbook_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  textbook_id UUID NOT NULL REFERENCES public.textbooks(id) ON DELETE CASCADE,
  chapter_number INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  summary TEXT,
  key_themes JSONB NOT NULL DEFAULT '[]'::jsonb,
  characters_involved JSONB NOT NULL DEFAULT '[]'::jsonb,
  literary_devices JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_quotes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_textbook_chapters_textbook_id
  ON public.textbook_chapters (textbook_id, chapter_number);

-- 3. Standalone JAMB-Standard Exam Questions Generated from Recommended Texts
CREATE TABLE IF NOT EXISTS public.textbook_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  textbook_id UUID NOT NULL REFERENCES public.textbooks(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.textbook_chapters(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL DEFAULT 'Use of English',
  question_text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D')),
  explanation TEXT,
  question_type TEXT NOT NULL DEFAULT 'jamb_objective',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  is_published BOOLEAN NOT NULL DEFAULT false,
  synced_question_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_textbook_questions_lookup
  ON public.textbook_questions (textbook_id, is_published, subject_name);

-- 4. Enable Row-Level Security & Safe Access Policies
ALTER TABLE public.textbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbook_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbook_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active textbooks" ON public.textbooks;
CREATE POLICY "Public read active textbooks"
  ON public.textbooks FOR SELECT
  USING (is_active = true OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ));

DROP POLICY IF EXISTS "Admin manage textbooks" ON public.textbooks;
CREATE POLICY "Admin manage textbooks"
  ON public.textbooks FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ));

DROP POLICY IF EXISTS "Public read textbook chapters" ON public.textbook_chapters;
CREATE POLICY "Public read textbook chapters"
  ON public.textbook_chapters FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND t.is_active = true
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "Admin manage textbook chapters" ON public.textbook_chapters;
CREATE POLICY "Admin manage textbook chapters"
  ON public.textbook_chapters FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ));

DROP POLICY IF EXISTS "Public read published textbook questions" ON public.textbook_questions;
CREATE POLICY "Public read published textbook questions"
  ON public.textbook_questions FOR SELECT
  USING (
    is_published = true
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "Admin manage textbook questions" ON public.textbook_questions;
CREATE POLICY "Admin manage textbook questions"
  ON public.textbook_questions FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND lower(coalesce(p.role, '')) IN ('admin', 'super_admin', 'superadmin')
  ));

-- 5. Remove "The Life Changer" from active Use of English config until the new book is uploaded
INSERT INTO public.admin_settings (setting_key, setting_value, updated_at)
VALUES (
  'recommended_texts_config',
  '{
    "includeNovelInEnglishMock": false,
    "novelQuestionCountInEnglish": 10,
    "activeEnglishNovelId": "",
    "includePrescribedTextsInLitMock": true,
    "litPrescribedQuestionCount": 15,
    "activeLiteratureBookIds": ["second-class-citizen", "the-lion-and-the-jewel", "look-back-in-anger", "wuthering-heights"]
  }'::jsonb,
  NOW()
)
ON CONFLICT (setting_key) DO UPDATE
SET setting_value = CASE
  WHEN (admin_settings.setting_value->>'activeEnglishNovelId') = 'the-life-changer'
    OR admin_settings.setting_value->>'activeEnglishNovelId' IS NULL
  THEN jsonb_set(
    jsonb_set(admin_settings.setting_value, '{activeEnglishNovelId}', '""'::jsonb),
    '{includeNovelInEnglishMock}',
    'false'::jsonb
  )
  ELSE admin_settings.setting_value
END,
updated_at = NOW();

NOTIFY pgrst, 'reload schema';
