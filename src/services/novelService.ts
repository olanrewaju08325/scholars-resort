import { supabase } from '@/lib/supabase';
import { DEFAULT_JAMB_BOOKS, type LiteratureBook, type NovelQuestion } from '@/data/jambNovelsData';
import { authFetch, getApiUrl } from '@/lib/apiAuth';

const STORAGE_KEY = 'scholars_resort_jamb_novels';
const SETTING_KEY = 'jamb_novels_db';
const LOCK_SETTING_KEY = 'literature_hub_locked';
const REC_TEXTS_CONFIG_KEY = 'recommended_texts_config';

const safeGetItem = (key: string): string | null => {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {}
  return null;
};

const safeSetItem = (key: string, value: string): void => {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {}
};

export interface RecommendedTextsExamConfig {
  includeNovelInEnglishMock: boolean;
  novelQuestionCountInEnglish: number;
  activeEnglishNovelId: string;
  includePrescribedTextsInLitMock: boolean;
  litPrescribedQuestionCount: number;
  activeLiteratureBookIds: string[];
  updatedAt?: string;
}

export const DEFAULT_RECOMMENDED_TEXTS_CONFIG: RecommendedTextsExamConfig = {
  includeNovelInEnglishMock: false,
  novelQuestionCountInEnglish: 10,
  activeEnglishNovelId: '',
  includePrescribedTextsInLitMock: true,
  litPrescribedQuestionCount: 15,
  activeLiteratureBookIds: ['second-class-citizen', 'the-lion-and-the-jewel', 'look-back-in-anger', 'wuthering-heights']
};

export interface LiteratureLockStatus {
  isLocked: boolean;
  lockReason?: string;
  updatedAt?: string;
}

// Retrieve recommended texts CBT exam config
export const fetchRecommendedTextsExamConfig = async (): Promise<RecommendedTextsExamConfig> => {
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('setting_value')
      .eq('setting_key', REC_TEXTS_CONFIG_KEY)
      .maybeSingle();

    if (!error && data?.setting_value) {
      const parsed = typeof data.setting_value === 'string' ? JSON.parse(data.setting_value) : data.setting_value;
      if (parsed && typeof parsed === 'object') {
        const sanitizedActiveId = parsed.activeEnglishNovelId === 'the-life-changer' ? '' : (parsed.activeEnglishNovelId || '');
        const merged: RecommendedTextsExamConfig = {
          ...DEFAULT_RECOMMENDED_TEXTS_CONFIG,
          ...parsed,
          activeEnglishNovelId: sanitizedActiveId,
          includeNovelInEnglishMock: Boolean(parsed.includeNovelInEnglishMock && sanitizedActiveId),
          includePrescribedTextsInLitMock: parsed.includePrescribedTextsInLitMock !== false,
          novelQuestionCountInEnglish: Number(parsed.novelQuestionCountInEnglish) || 10,
          litPrescribedQuestionCount: Number(parsed.litPrescribedQuestionCount) || 15
        };
        safeSetItem('sr_rec_texts_config', JSON.stringify(merged));
        return merged;
      }
    }
  } catch (err) {
    console.warn('Could not fetch recommended texts config from Supabase:', err);
  }

  try {
    const local = safeGetItem('sr_rec_texts_config');
    if (local) {
      const parsed = JSON.parse(local);
      return {
        ...DEFAULT_RECOMMENDED_TEXTS_CONFIG,
        ...parsed
      };
    }
  } catch {}

  return { ...DEFAULT_RECOMMENDED_TEXTS_CONFIG };
};

// Save recommended texts CBT exam config
export const saveRecommendedTextsExamConfig = async (config: RecommendedTextsExamConfig): Promise<{ success: boolean; error?: string }> => {
  const payload = {
    ...config,
    updatedAt: new Date().toISOString()
  };

  try {
    safeSetItem('sr_rec_texts_config', JSON.stringify(payload));

    await authFetch(getApiUrl(`/api/settings/${REC_TEXTS_CONFIG_KEY}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: payload })
    }).catch(() => {});

    await supabase.from('admin_settings').upsert({
      setting_key: REC_TEXTS_CONFIG_KEY,
      setting_value: payload,
      updated_at: new Date().toISOString()
    }, { onConflict: 'setting_key' });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('recommended_texts_config_updated'));
    }

    return { success: true };
  } catch (err: any) {
    console.error('Error saving recommended texts exam config:', err);
    return { success: false, error: err.message };
  }
};

// Retrieve lock status for literature hub
export const fetchLiteratureLockStatus = async (): Promise<LiteratureLockStatus> => {
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('setting_value')
      .eq('setting_key', LOCK_SETTING_KEY)
      .maybeSingle();

    if (!error && data?.setting_value) {
      safeSetItem('literature_lock_status', JSON.stringify(data.setting_value));
      return data.setting_value as LiteratureLockStatus;
    }
  } catch (err) {
    console.warn('Could not fetch literature lock status from Supabase:', err);
  }

  try {
    const local = safeGetItem('literature_lock_status');
    if (local) {
      return JSON.parse(local);
    }
  } catch {}

  return { isLocked: false, lockReason: 'Official JAMB literature texts are currently being updated by the academic team.' };
};

// Save lock status
export const saveLiteratureLockStatus = async (isLocked: boolean, lockReason?: string): Promise<{ success: boolean }> => {
  const payload: LiteratureLockStatus = {
    isLocked,
    lockReason: lockReason || 'Official JAMB literature texts are currently being updated by the academic team.',
    updatedAt: new Date().toISOString()
  };

  safeSetItem('literature_lock_status', JSON.stringify(payload));

  try {
    await supabase.from('admin_settings').upsert({
      setting_key: LOCK_SETTING_KEY,
      setting_value: payload,
      updated_at: new Date().toISOString()
    }, { onConflict: 'setting_key' });
  } catch (err) {
    console.warn('Failed to persist lock status to Supabase:', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('literature_updated'));
  }

  return { success: true };
};

// Upload textbook file to Supabase Storage with local fallback
export const uploadTextbookFileToSupabaseStorage = async (file: File): Promise<{ url: string; source: 'supabase' | 'local'; fileName: string }> => {
  const cleanFileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  try {
    const { data: uploadData, error: uploadError } = await supabase
      .storage
      .from('textbooks')
      .upload(cleanFileName, file, { cacheControl: '3600', upsert: true });

    if (!uploadError && uploadData) {
      const { data: publicUrlData } = supabase
        .storage
        .from('textbooks')
        .getPublicUrl(cleanFileName);

      if (publicUrlData?.publicUrl) {
        return {
          url: publicUrlData.publicUrl,
          source: 'supabase',
          fileName: file.name
        };
      }
    }
  } catch (err) {
    console.warn('Supabase Storage upload fallback triggered:', err);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      resolve({
        url: e.target?.result as string,
        source: 'local',
        fileName: file.name
      });
    };
    reader.onerror = () => reject(new Error('Failed to read textbook file'));
    reader.readAsDataURL(file);
  });
};

// Retrieve all books (checks Supabase admin_settings, then localStorage, or returns DEFAULT_JAMB_BOOKS)
export const fetchJambBooks = async (): Promise<LiteratureBook[]> => {
  let loadedBooks: LiteratureBook[] = [];

  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('setting_value')
      .eq('setting_key', SETTING_KEY)
      .maybeSingle();

    if (!error && data?.setting_value) {
      const parsed = typeof data.setting_value === 'string' ? JSON.parse(data.setting_value) : data.setting_value;
      if (Array.isArray(parsed) && parsed.length > 0) {
        loadedBooks = parsed;
      }
    }
  } catch (err) {
    console.warn('Could not fetch novels from Supabase admin_settings:', err);
  }

  if (loadedBooks.length === 0) {
    try {
      const local = safeGetItem(STORAGE_KEY);
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) {
          loadedBooks = parsed;
        }
      }
    } catch (err) {
      console.warn('Could not parse local novel storage:', err);
    }
  }

  const sanitizeBooks = (list: LiteratureBook[]): LiteratureBook[] =>
    list.filter(b => b && b.id !== 'the-life-changer' && !String(b.title || '').toLowerCase().includes('life changer'));

  loadedBooks = sanitizeBooks(loadedBooks);

  if (loadedBooks.length === 0) {
    return sanitizeBooks(DEFAULT_JAMB_BOOKS);
  }

  // Merge canonical Literature-in-English defaults without re-adding The Life Changer
  const merged: LiteratureBook[] = [...loadedBooks];
  DEFAULT_JAMB_BOOKS.forEach(defBook => {
    const existingIndex = merged.findIndex(b => b.id === defBook.id);
    if (existingIndex === -1) {
      merged.push(defBook);
    } else if (!merged[existingIndex].chapters || merged[existingIndex].chapters.length === 0) {
      merged[existingIndex] = {
        ...merged[existingIndex],
        chapters: defBook.chapters
      };
    }
  });

  safeSetItem(STORAGE_KEY, JSON.stringify(merged));
  return merged;
};

// Save books (updates Supabase and localStorage)
export const saveJambBooks = async (books: LiteratureBook[]): Promise<{ success: boolean; error?: string }> => {
  try {
    safeSetItem(STORAGE_KEY, JSON.stringify(books));

    await authFetch(getApiUrl(`/api/settings/${SETTING_KEY}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: books })
    }).catch(() => {});

    const { error } = await supabase
      .from('admin_settings')
      .upsert({
        setting_key: SETTING_KEY,
        setting_value: books,
        updated_at: new Date().toISOString()
      }, { onConflict: 'setting_key' });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('literature_updated'));
    }

    if (error) {
      console.warn('Failed to upsert novels to Supabase:', error.message);
      return { success: true, error: `Saved locally: ${error.message}` };
    }

    return { success: true };
  } catch (err: any) {
    console.error('Error saving novel data:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Extracts and formats questions from prescribed literature books into standardized CBT exam questions.
 * Handles both Use of English compulsory novel and Literature in English prescribed texts.
 */
export const getExamNovelQuestions = async (
  targetSubject: 'Use of English' | 'Literature in English',
  count: number = 10
): Promise<any[]> => {
  try {
    const books = await fetchJambBooks();
    const config = await fetchRecommendedTextsExamConfig();
    const pool: any[] = [];

    if (targetSubject === 'Use of English') {
      // Only pull Use of English questions if an active non-deprecated compulsory novel is uploaded/configured
      const activeBook = config.activeEnglishNovelId
        ? books.find(b => b.id === config.activeEnglishNovelId)
        : books.find(b => b.subjectName === 'Use of English' || b.genre.toLowerCase().includes('compulsory utme novel'));

      if (!activeBook) {
        return [];
      }

      if (Array.isArray(activeBook.chapters)) {
        activeBook.chapters.forEach(ch => {
          if (Array.isArray(ch.sampleQuestions)) {
            ch.sampleQuestions.forEach((q, idx) => {
              // Closed-book JAMB exam questions: do NOT inject chapter summaries as reading passages
              pool.push({
                id: q.id || `novel_${activeBook.id}_ch${ch.id}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
                subject_id: 'ae78089e-b2de-4cae-ab8d-a58002454fcf',
                subject_name: 'Use of English',
                topic_name: `Prescribed Novel: ${activeBook.title}`,
                subtopic_name: ch.title,
                book_title: activeBook.title,
                chapter_title: ch.title,
                passage: q.passage ? q.passage : undefined,
                question_text: q.question,
                options: q.options,
                correct_answer: q.correct,
                explanation: q.explanation || `Reference: ${activeBook.title} - ${ch.title}`,
                difficulty: 'medium',
                is_active: true,
                source_type: 'curated_jamb',
                source_name: `JAMB Prescribed Novel: ${activeBook.title}`
              });
            });
          }
        });
      }
    } else {
      // Literature in English: Prose, Drama, Poetry
      const activeIds = config.activeLiteratureBookIds || [];
      const litBooks = books.filter(b =>
        b.subjectName === 'Literature in English' ||
        activeIds.includes(b.id) ||
        b.genre.toLowerCase().includes('prose') ||
        b.genre.toLowerCase().includes('drama') ||
        b.genre.toLowerCase().includes('poetry')
      );

      const targetBooks = litBooks;

      targetBooks.forEach(book => {
        if (Array.isArray(book.chapters)) {
          book.chapters.forEach(ch => {
            if (Array.isArray(ch.sampleQuestions)) {
              ch.sampleQuestions.forEach((q, idx) => {
                // Closed-book JAMB exam format unless an explicit quote/excerpt is attached
                pool.push({
                  id: q.id || `lit_${book.id}_ch${ch.id}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
                  subject_id: 'lit_in_eng_canonical_id',
                  subject_name: 'Literature in English',
                  topic_name: `${book.genre}: ${book.title}`,
                  subtopic_name: ch.title,
                  book_title: book.title,
                  chapter_title: ch.title,
                  passage: q.passage ? q.passage : undefined,
                  question_text: q.question,
                  options: q.options,
                  correct_answer: q.correct,
                  explanation: q.explanation || `Reference: ${book.title} (${book.genre}) - ${ch.title}`,
                  difficulty: 'medium',
                  is_active: true,
                  source_type: 'curated_jamb',
                  source_name: `JAMB Literature Text: ${book.title}`
                });
              });
            }
          });
        }
      });
    }

    if (pool.length === 0) return [];

    const shuffled = pool.sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  } catch (err) {
    console.warn('getExamNovelQuestions fallback:', err);
    return [];
  }
};

/**
 * AI Question Generator from textbook / chapter content via backend Groq proxy
 */
export const generateNovelQuestionsWithAI = async (params: {
  bookTitle: string;
  chapterTitle?: string;
  contextText: string;
  questionCount: number;
  focusType: string;
}): Promise<NovelQuestion[]> => {
  const res = await authFetch(getApiUrl('/api/admin/generate-novel-questions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success || !Array.isArray(data?.questions)) {
    throw new Error(data?.error || `Failed to generate JAMB questions (HTTP ${res.status})`);
  }

  return data.questions;
};

/**
 * Full Recommended Textbook AI Analyzer: extracts chapters, themes, characters,
 * literary devices & standalone closed-book JAMB UTME questions, saving to Supabase
 * (`textbooks`, `textbook_chapters`, `textbook_questions`, `questions`, `admin_settings`).
 */
export const analyzeAndSaveRecommendedText = async (params: {
  title: string;
  author?: string;
  subjectName: 'Use of English' | 'Literature in English';
  genre: string;
  description?: string;
  rawText: string;
  pdfUrl?: string;
  questionCount?: number;
  setAsActiveEnglishNovel?: boolean;
  publishToBank?: boolean;
}): Promise<{
  success: boolean;
  textbookId: string;
  book: LiteratureBook;
  chaptersCount: number;
  questionsCount: number;
  questions: NovelQuestion[];
  analysis: LiteratureBook['aiAnalysis'];
  modelUsed?: string;
}> => {
  const res = await authFetch(getApiUrl('/api/admin/analyze-recommended-text'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || `Failed to analyze recommended textbook (HTTP ${res.status})`);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('literature_updated'));
    window.dispatchEvent(new Event('recommended_texts_config_updated'));
  }

  return data;
};


