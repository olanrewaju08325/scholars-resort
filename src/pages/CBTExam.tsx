import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Calculator, Flag, Clock, ChevronLeft, ChevronRight, AlertTriangle, Volume2, VolumeX, Keyboard, HelpCircle, Eye, EyeOff, Sparkles, Grid3X3, Layers, Compass, Camera, Edit3, X, Check, CheckCircle, CheckCircle2, Circle, BookOpen, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { JambCalculator } from '@/components/cbt/JambCalculator';
import { CBTNavigationDrawer } from '@/components/cbt/CBTNavigationDrawer';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { CbtSnapshotService } from '@/services/cbtSnapshotService';

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/hooks/useConfirm';
import { recordStudyAction } from '@/lib/streakService';
import { awardMockExamCompletionXp, checkAndAwardBadges } from '@/lib/gamification';
import { saveExamSnapshot, clearExamSnapshot } from '@/lib/offlineDb';
import { persistActiveExamSession, getInterruptedExamSession, clearInterruptedExamSession } from '@/lib/examSessionStorage';
import { enqueueOfflineWrite } from '@/lib/syncQueue';
import { saveCompletedOfflineSession } from '@/lib/offlineStore';
import { usePerfMonitoring } from '@/hooks/usePerfMonitoring';
import { fetchQuestionsForSubject, normalizeSubjectName, checkSubjectDataIntegrity } from '@/utils/subjectUtils';
import { cleanQuestionText, cleanOptionText, checkIsCorrect } from '@/utils/questionUtils';
import { sanitizeQuestionList, extractSafeSubjectName } from '@/utils/sanitizeExamData';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { QuestionFlowService, type QuestionFlowResult } from '@/services/questionFlowService';
import { CBTDataDiagnosticPanel } from '@/components/cbt/CBTDataDiagnosticPanel';
import { QuestionReportModal } from '@/components/cbt/QuestionReportModal';
import { validateUtmeSubjectCombination } from '@/utils/subjectTaxonomy';
import { useFocusLock } from '@/hooks/useFocusLock';
import { FocusLockOverlay } from '@/components/FocusLockOverlay';
import { useExamCleanup } from '@/hooks/useExamCleanup';
import { useExamSessionLock } from '@/hooks/useExamSessionLock';
import { toast } from 'sonner';
import { MathText } from '@/components/MathText';
import { playFiveMinuteWarningSound } from '@/lib/celebration';

interface CBTExamProps {
  defaultMode?: 'full_mock' | 'past_questions' | 'ai_generated_mock';
}

export default function CBTExam({ defaultMode }: CBTExamProps) {
  usePerfMonitoring('CBTExam');
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const { confirmAction, ConfirmElement } = useConfirm();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => crypto.randomUUID());
  const { abandonCurrentExam, cleanupIncompleteSessions } = useExamCleanup({
    autoCleanupOnUnmount: true,
    sessionId,
    isSubmitted
  });
  const { isLocked: isSessionLocked, acquireLock, releaseLock } = useExamSessionLock();

  const searchParams = new URLSearchParams(location.search);
  const queryMode = searchParams.get('mode');
  let examMode: 'full_mock' | 'past_questions' | 'ai_generated_mock' = defaultMode || 'full_mock';

  if (location.pathname.includes('past-questions') || queryMode === 'past') {
    examMode = 'past_questions';
  } else if (location.pathname.includes('ai-mock') || queryMode === 'ai') {
    examMode = 'ai_generated_mock';
  } else if (location.pathname.includes('full-mock') || queryMode === 'full' || queryMode === 'weekly-mock' || queryMode === 'synced-mock') {
    examMode = 'full_mock';
  }

  const modeTitle = queryMode === 'weekly-mock'
    ? 'Weekly Rolling Mock Exam'
    : queryMode === 'synced-mock'
    ? 'National Grand Mock Exam'
    : examMode === 'past_questions' 
    ? 'JAMB Past Questions Exam' 
    : examMode === 'ai_generated_mock' 
    ? 'AI-Generated Adaptive Mock' 
    : 'Full JAMB Mock Exam';
  
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [flowResultData, setFlowResultData] = useState<QuestionFlowResult | null>(null);
  const [isReTestingEngine, setIsReTestingEngine] = useState<boolean>(false);
  const [startingSubject, setStartingSubject] = useState<string>('');
  const [activeSubjectTab, setActiveSubjectTab] = useState<string>('');
  const [examSubjectsList, setExamSubjectsList] = useState<string[]>([]);
  
  const [eliminatedOptions, setEliminatedOptions] = useState<Record<string, string[]>>({});
  const toggleEliminated = (questionId: string, option: string) => {
    setEliminatedOptions(prev => {
      const current = prev[questionId] || [];
      const updated = current.includes(option)
        ? current.filter(o => o !== option)
        : [...current, option];
      return { ...prev, [questionId]: updated };
    });
  };

  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [visited, setVisited] = useState<Record<number, boolean>>({ 0: true });
  const [answers, setAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    if (questions.length > 0) {
      setVisited(prev => (prev[currentQuestionIdx] ? prev : { ...prev, [currentQuestionIdx]: true }));
    }
  }, [currentQuestionIdx, questions.length]);
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [showQuestionReportModal, setShowQuestionReportModal] = useState(false);
  const [timeSpentOnQuestions, setTimeSpentOnQuestions] = useState<Record<string, number>>({});
  const [timeLeft, setTimeLeft] = useState(7200); // 2 hours (typical JAMB time)
  const totalExamSecondsRef = useRef<number>(7200);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [scratchpadText, setScratchpadText] = useState(() => localStorage.getItem('jamb_exam_scratchpad') || '');

  useEffect(() => {
    localStorage.setItem('jamb_exam_scratchpad', scratchpadText);
  }, [scratchpadText]);

  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [sessionStartedAt, setSessionStartedAt] = useState(new Date().toISOString());
  const [warnings, setWarnings] = useState(0);
  const [isCompromised, setIsCompromised] = useState(false);
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [showWarning, setShowWarning] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState(false);
  const [showExitConfirmModal, setShowExitConfirmModal] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState<'left' | 'right' | null>(null);
  const hasWarnedFiveMinutes = useRef(false);

  // JAMB 8-Key Physical Layout & Network Resilience State
  const [eightKeyMode, setEightKeyMode] = useState<boolean>(() => localStorage.getItem('jamb_8key_mode_enabled') !== 'false');
  const [lastPressedKey, setLastPressedKey] = useState<string | null>(null);
  const [networkStatus, setNetworkStatus] = useState<'online' | 'slow' | 'offline'>(() => typeof navigator !== 'undefined' && navigator.onLine ? 'online' : 'offline');
  const [isLowBandwidthMode, setIsLowBandwidthMode] = useState<boolean>(() => localStorage.getItem('jamb_low_bandwidth_mode') === 'true');

  useEffect(() => {
    localStorage.setItem('jamb_8key_mode_enabled', String(eightKeyMode));
  }, [eightKeyMode]);

  useEffect(() => {
    localStorage.setItem('jamb_low_bandwidth_mode', String(isLowBandwidthMode));
  }, [isLowBandwidthMode]);

  useEffect(() => {
    const handleOnline = () => {
      setNetworkStatus('online');
      toast.success('Connection restored! Background sync active.');
    };
    const handleOffline = () => {
      setNetworkStatus('offline');
      toast.warning('Network disconnected! Offline zero-loss mode active. Continue your exam seamlessly.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Focus Lock Anti-Cheat Hook
  const {
    isLocked,
    warnings: focusLockWarnings,
    isCompromised: isFocusLockCompromised,
    showWarningModal: showFocusLockModal,
    setShowWarningModal: setShowFocusLockModal
  } = useFocusLock({
    enabled: hasStarted,
    maxWarnings: 3,
    onCompromised: () => {
      setIsCompromised(true);
      submitExam(true);
    }
  });

  const handleNext = useCallback(() => {
    if (currentQuestionIdx < questions.length - 1) {
      setSwipeDirection('left');
      setCurrentQuestionIdx(c => c + 1);
    }
  }, [currentQuestionIdx, questions.length]);

  const handlePrev = useCallback(() => {
    if (currentQuestionIdx > 0) {
      setSwipeDirection('right');
      setCurrentQuestionIdx(c => c - 1);
    }
  }, [currentQuestionIdx]);

  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: () => {
      if (currentQuestionIdx < questions.length - 1) {
        handleNext();
      }
    },
    onSwipeRight: () => {
      if (currentQuestionIdx > 0) {
        handlePrev();
      }
    }
  });

  // Broadcast Focus Mode & Live Exam Active state to lock AI Tutor and suppress widgets
  useEffect(() => {
    if (hasStarted && profile?.id) {
      localStorage.setItem('scholars_live_exam_active', 'true');
      window.dispatchEvent(new CustomEvent('scholars:exam-active', { detail: { active: true } }));
      window.dispatchEvent(new CustomEvent('scholars:focus-mode', { detail: { active: true } }));

      // Call server endpoint to set is_ai_tutor_locked = true in database exam_sessions
      fetch('/api/exam-session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId: profile.id,
          mode: 'CBT Exam',
          subjects: examSubjectsList
        })
      })
      .then(res => res.json())
      .then(data => {
        if (data?.sessionId) setSessionId(data.sessionId);
      })
      .catch(err => console.warn('[Exam Session Start API Notice]', err));

      // Global Keydown Anti-Cheat Handler
      const handleKeyDown = (e: KeyboardEvent) => {
        if (
          ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'u', 's'].includes(e.key.toLowerCase())) ||
          e.key === 'F12' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(e.key.toLowerCase()))
        ) {
          e.preventDefault();
          e.stopPropagation();
          toast.warning('Proctor Mode: Keyboard shortcut blocked during live CBT exam.');
        }
      };

      // Block copy, paste, cut, contextmenu, drag, selectstart on exam text areas & containers
      const blockCopyPaste = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        toast.warning('Proctor Mode: Copying, pasting, and text selection are disabled during live exam.');
      };

      window.addEventListener('keydown', handleKeyDown, true);
      window.addEventListener('copy', blockCopyPaste, true);
      window.addEventListener('paste', blockCopyPaste, true);
      window.addEventListener('cut', blockCopyPaste, true);
      window.addEventListener('contextmenu', blockCopyPaste, true);
      window.addEventListener('selectstart', blockCopyPaste, true);

      return () => {
        localStorage.removeItem('scholars_live_exam_active');
        window.dispatchEvent(new CustomEvent('scholars:exam-active', { detail: { active: false } }));
        window.dispatchEvent(new CustomEvent('scholars:focus-mode', { detail: { active: false } }));
        window.removeEventListener('keydown', handleKeyDown, true);
        window.removeEventListener('copy', blockCopyPaste, true);
        window.removeEventListener('paste', blockCopyPaste, true);
        window.removeEventListener('cut', blockCopyPaste, true);
        window.removeEventListener('contextmenu', blockCopyPaste, true);
        window.removeEventListener('selectstart', blockCopyPaste, true);

        // Call server endpoint to set is_ai_tutor_locked = false
        fetch('/api/exam-session/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: profile.id, status: 'submitted' })
        }).catch(() => {});
      };
    } else {
      window.dispatchEvent(new CustomEvent('scholars:focus-mode', { detail: { active: focusMode } }));
    }
  }, [hasStarted, focusMode, profile?.id, examSubjectsList]);

  useEffect(() => {
    const initializeExam = async () => {
      setLoading(true);
      
      const subjectParam = searchParams.get('subject');
      const yearParam = searchParams.get('year');
      const drillModeParam = searchParams.get('drillMode');
      const isExplicitNewDrill = Boolean(subjectParam || yearParam || drillModeParam || (examMode === 'past_questions' && !location.state?.resume));

      if (drillModeParam === 'practice') {
        const countParam = searchParams.get('count');
        navigate('/practice/session', {
          replace: true,
          state: {
            mode: 'past_questions',
            subjectName: subjectParam || '',
            subjectId: subjectParam || '',
            examYear: yearParam || 'all',
            year: yearParam || 'all',
            questionCount: countParam ? Number(countParam) : 20,
            learningStyle: 'Past Questions Interactive Drill',
            drillMode: 'practice'
          }
        });
        return;
      }

      try {
        // Check for interrupted exam from localStorage or IndexedDB
        if (profile?.id) {
          const activeInterrupted = getInterruptedExamSession();
          const shouldDirectResume = location.state?.resume;

          if (activeInterrupted && activeInterrupted.questions && activeInterrupted.questions.length > 0) {
            // Only resume if explicit resume requested or if user arrived on generic root /cbt with an unfinished exam
            if (shouldDirectResume) {
              const sanitizedQuestions = sanitizeQuestionList(activeInterrupted.questions);
              setQuestions(sanitizedQuestions);
              setAnswers(activeInterrupted.answers || {});
              setFlagged(activeInterrupted.flagged || {});
              setSessionStartedAt(activeInterrupted.startedAt);
              setTimeLeft(activeInterrupted.timeLeft);
              setCurrentQuestionIdx(activeInterrupted.currentQuestionIdx || 0);
              const sanitizedSubs = (activeInterrupted.subjects || []).map(s => extractSafeSubjectName(s));
              setExamSubjectsList(sanitizedSubs);
              if (sanitizedSubs.length > 0) {
                setStartingSubject(sanitizedSubs[0]);
              }
              setHasStarted(true);
              setLoading(false);
              toast.success("Exam session restored successfully!");
              return;
            } else if (isExplicitNewDrill) {
              // User deliberately launched a new past question drill or subject test -> clear previous stale mock
              await clearInterruptedExamSession(profile.id);
            } else {
              // Ask user if they wish to resume unfinished general session without blocking window.confirm
              const snapshot = activeInterrupted;
              const userIdToClear = profile.id;
              confirmAction(
                'Unfinished Exam Session Found',
                'We found an unfinished exam session. Would you like to resume your previous exam or start fresh?',
                () => {
                  const sanitizedQuestions = sanitizeQuestionList(snapshot.questions);
                  setQuestions(sanitizedQuestions);
                  setAnswers(snapshot.answers || {});
                  setFlagged(snapshot.flagged || {});
                  setSessionStartedAt(snapshot.startedAt);
                  setTimeLeft(snapshot.timeLeft);
                  setCurrentQuestionIdx(snapshot.currentQuestionIdx || 0);
                  const sanitizedSubs = (snapshot.subjects || []).map((s: any) => extractSafeSubjectName(s));
                  setExamSubjectsList(sanitizedSubs);
                  if (sanitizedSubs.length > 0) {
                    setStartingSubject(sanitizedSubs[0]);
                  }
                  setHasStarted(true);
                  setLoading(false);
                  toast.success('Exam session restored successfully!');
                },
                {
                  confirmText: 'Resume Exam',
                  cancelText: 'Start Fresh',
                  onCancel: () => {
                    clearInterruptedExamSession(userIdToClear);
                  }
                }
              );
            }
          }
        }
      } catch (e) {
        console.warn("Interrupted session restore error:", e);
      }

      // Check for retake questions passed directly from Results review screen
      if (location.state?.retakeQuestions && Array.isArray(location.state.retakeQuestions) && location.state.retakeQuestions.length > 0) {
        const sanitizedRetake = sanitizeQuestionList(location.state.retakeQuestions);
        const distinctSubjects = Array.from(new Set(sanitizedRetake.map((q: any) => extractSafeSubjectName(q.subject_name)).filter(Boolean))) as string[];
        const finalSubs = distinctSubjects.length > 0 ? distinctSubjects : ['General'];
        setExamSubjectsList(finalSubs);
        setStartingSubject(finalSubs[0]);
        setQuestions(sanitizedRetake);
        setLoading(false);
        toast.info(`Loaded ${sanitizedRetake.length} questions for exam retake!`);
        return;
      }

      // Past Questions & AI Mock Specific Query Parameters
      const countParam = searchParams.get('count');

      let targetCount = countParam ? Number(countParam) : (examMode === 'past_questions' ? 40 : 180);

      // JAMB 180-Question Master Logic via QuestionFlowService
      const userSubs = profile?.utme_subjects && Array.isArray(profile.utme_subjects) && profile.utme_subjects.length > 0
        ? profile.utme_subjects.map((s: any) => extractSafeSubjectName(s))
        : [];
      
      const validation = validateUtmeSubjectCombination(userSubs);
      let finalSubjects = validation.isValid ? validation.normalizedSubjects : [];

      if (examMode === 'past_questions') {
        const resolvedSubject = extractSafeSubjectName(subjectParam || (userSubs.length > 0 ? userSubs[0] : 'Use of English'));
        finalSubjects = [resolvedSubject];
        const allocatedSeconds = Math.max(1200, targetCount * 60); // 1 min per question or min 20 min
        totalExamSecondsRef.current = allocatedSeconds;
        setTimeLeft(allocatedSeconds);
      } else if (!finalSubjects || finalSubjects.length === 0) {
        if (userSubs.length > 0) {
          const withEnglish = Array.from(new Set(['Use of English', ...userSubs])).slice(0, 4);
          finalSubjects = withEnglish.map(s => extractSafeSubjectName(s));
        } else {
          finalSubjects = ['Use of English', 'Mathematics', 'Physics', 'Chemistry'];
        }
      }

      finalSubjects = finalSubjects.map(s => extractSafeSubjectName(s));
      setExamSubjectsList(finalSubjects);
      setStartingSubject(finalSubjects[0] || 'Use of English');
      
      try {
        let aiConfig: any = null;
        if (examMode === 'ai_generated_mock') {
          try {
            const cfgRes = await fetch('/api/admin/ai-mock-config');
            const cfgData = await cfgRes.json();
            if (cfgData?.success && cfgData.config) {
              aiConfig = cfgData.config;
            }
          } catch (_) {}
        }

        const startYearParam = searchParams.get('startYear');
        const endYearParam = searchParams.get('endYear');

        const flowResult = await QuestionFlowService.fetchQuestionsForMode({
          mode: examMode,
          subjectId: examMode === 'past_questions' ? finalSubjects[0] : undefined,
          subjectIds: finalSubjects,
          count: targetCount,
          examYear: examMode === 'past_questions' ? (yearParam || 'all') : undefined,
          startYear: examMode === 'past_questions' ? (startYearParam || undefined) : undefined,
          endYear: examMode === 'past_questions' ? (endYearParam || undefined) : undefined,
          drillMode: (drillModeParam as 'exam' | 'practice') || 'exam',
          learningStyle: (examMode === 'ai_generated_mock' && aiConfig?.enableWeaknessTargeting) ? 'weakness' : undefined,
          userId: profile?.id
        });

        console.log(`[CBT Exam Question Flow] Mode: ${examMode} | Retrieved: ${flowResult.totalRetrieved} questions in ${flowResult.queryLatencyMs}ms`);
        setFlowResultData(flowResult);

        if (flowResult.questions.length < 5) {
          toast.warning("Limited questions found for this specific past question selection. Displaying available bank.");
        }

        const sanitizedFlowQuestions = sanitizeQuestionList(flowResult.questions);
        setQuestions(sanitizedFlowQuestions);
        
        // Ensure active subjects list matches the actual retrieved subjects
        const retrievedSubjects = Array.from(new Set(sanitizedFlowQuestions.map(q => extractSafeSubjectName(q.subject_name)).filter(Boolean)));
        if (retrievedSubjects.length > 0) {
          setExamSubjectsList(retrievedSubjects);
        }
      } catch (err: any) {
        console.error("Failed to fetch questions for mode:", err);
        toast.error("Failed to load exam questions from the database. Retrying with general question bank.");
      } finally {
        setLoading(false);
      }
    };
    
    initializeExam();
  }, [profile, location.state]);

  const handleReTestEngine = async () => {
    setIsReTestingEngine(true);
    try {
      const subjectParam = searchParams.get('subject');
      const yearParam = searchParams.get('year');
      const countParam = searchParams.get('count');
      const targetCount = countParam ? Number(countParam) : (examMode === 'past_questions' ? 40 : 180);

      const reTestResult = await QuestionFlowService.fetchQuestionsForMode({
        mode: examMode as any,
        subjectId: examMode === 'past_questions' ? (subjectParam || examSubjectsList[0]) : undefined,
        subjectIds: examSubjectsList,
        count: targetCount,
        examYear: examMode === 'past_questions' ? (yearParam || 'all') : undefined,
        userId: profile?.id
      });

      setFlowResultData(reTestResult);
      if (reTestResult.questions && reTestResult.questions.length > 0) {
        const sanitized = sanitizeQuestionList(reTestResult.questions);
        setQuestions(sanitized);
      }
      toast.success(`Data Engine Verified: ${reTestResult.totalRetrieved} rows fetched live from Supabase in ${reTestResult.queryLatencyMs}ms`);
    } catch (err: any) {
      toast.error("Engine verification query failed: " + (err?.message || "Error connecting to database"));
    } finally {
      setIsReTestingEngine(false);
    }
  };

  // Proctoring: Fullscreen lock, Tab-switch, and Blur detection
  useEffect(() => {
    let lastWarningTime = 0;

    const triggerProctorWarning = (reason: string) => {
      if (!hasStarted) return;
      const now = Date.now();
      // Throttle warnings by 1.5s to avoid duplicate triggers from simultaneous blur + visibilitychange
      if (now - lastWarningTime < 1500) return;
      lastWarningTime = now;

      setWarnings(prev => {
        const newWarnings = prev + 1;
        if (newWarnings >= 3) {
          setIsCompromised(true);
          toast.error(`Proctor Mode: Maximum integrity violations reached (${newWarnings}/3). Submitting exam automatically.`);
          submitExam(true); // Submit forcefully as compromised
        } else {
          setShowWarning(true);
          toast.warning(`Proctor Warning (${newWarnings}/3): ${reason}`);
        }
        return newWarnings;
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerProctorWarning('Tab switch / window minimize detected.');
      }
    };

    const handleBlur = () => {
      triggerProctorWarning('Window focus lost / application switched.');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
    };
  }, [hasStarted]);

  const targetEndTimeRef = useRef<number | null>(null);

  // Persistent, non-blocking background-resilient Timer Effect
  useEffect(() => {
    if (!hasStarted || questions.length === 0) return;

    // Initialize absolute target end timestamp if not set
    if (!targetEndTimeRef.current) {
      targetEndTimeRef.current = Date.now() + timeLeft * 1000;
    }

    const updateTimer = () => {
      if (!targetEndTimeRef.current) return;
      const remaining = Math.max(0, Math.floor((targetEndTimeRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
      setTimeSpentOnQuestions(prev => {
        const currentQId = questions[currentQuestionIdx]?.id;
        if (!currentQId) return prev;
        return { ...prev, [currentQId]: (prev[currentQId] || 0) + 1 };
      });

      if (remaining <= 0) {
        toast.error("Time's up! Submitting your exam automatically.");
        submitExam();
        return;
      }

      // 5-Minute Warning Audio Cue and Notification
      if (remaining === 300 || (remaining <= 300 && remaining > 290 && !hasWarnedFiveMinutes.current)) {
        hasWarnedFiveMinutes.current = true;
        if (soundEnabled) {
          playFiveMinuteWarningSound();
        }
        toast.warning('5 MINUTES REMAINING! Please review your answers and prepare to conclude your exam.', {
          duration: 9000
        });
      }
    };

    const timer = setInterval(updateTimer, 1000);

    // Force immediate recalibration when switching back from another browser window or tab
    const handleSyncOnVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateTimer();
      }
    };

    window.addEventListener('focus', handleSyncOnVisibility);
    document.addEventListener('visibilitychange', handleSyncOnVisibility);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleSyncOnVisibility);
      document.removeEventListener('visibilitychange', handleSyncOnVisibility);
    };
  }, [hasStarted, questions, currentQuestionIdx, soundEnabled]);

  // Auto-save to both localStorage and Dexie periodically and on state change (crash safety)
  useEffect(() => {
    if (!hasStarted || !profile || questions.length === 0) return;
    
    persistActiveExamSession({
      userId: profile.id,
      questions,
      answers,
      flagged,
      startedAt: sessionStartedAt,
      savedAt: new Date().toISOString(),
      timeLeft,
      currentQuestionIdx,
      subjects: examSubjectsList
    });
  }, [hasStarted, answers, flagged, timeLeft, currentQuestionIdx, questions, profile, sessionStartedAt, examSubjectsList]);

  const submitExam = async (compromised = false) => {
    if (questions.length === 0 || submitting) return;
    setSubmitting(true);
    
    const timeSpentSeconds = Math.max(0, totalExamSecondsRef.current - timeLeft);
    let finalScore = 0;
    
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/cbt/submit-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({
          sessionId,
          mode: 'exam',
          answers,
          timeSpentSeconds,
          isPractice: false
        })
      });
      
      const result = await res.json();
      if (result.success) {
        finalScore = result.score;
        // Re-inject correct answers for the review UI
        result.results.forEach((r: any) => {
          const q = questions.find(q => q.id === r.id);
          if (q) q.correct_answer = r.correct_answer;
        });
      } else {
        throw new Error(result.error);
      }
    } catch (err) {
      console.warn("Secure server submission failed, falling back to local scoring. Note: Offline scoring requires locally cached answer keys.", err);
      // Fallback local scoring (will only work correctly if offline pack provided correct_answer)
      questions.forEach((q) => {
        if (checkIsCorrect(answers[q.id], q)) finalScore++;
      });
      
      // Save offline fallback result
      const sessionPayload = {
        id: sessionId,
        user_id: profile?.id,
        score: finalScore,
        total_questions: questions.length,
        status: compromised ? 'compromised' : 'submitted',
        is_ai_tutor_locked: false,
        submitted_at: new Date().toISOString()
      };
      await saveCompletedOfflineSession(sessionPayload as any);
    }
    
    // Clear backups
    setIsSubmitted(true);
    sessionStorage.removeItem('cbt_backup');
    localStorage.removeItem('scholars_live_exam_active');
    await clearInterruptedExamSession(profile?.id);
    await clearExamSnapshot(profile?.id);
    
    // Persist to Supabase exam_sessions directly to guarantee live dashboard and leaderboard progression
    if (profile?.id) {
      try {
        const scaledScore = questions.length > 0 
          ? Math.round((finalScore / questions.length) * 400) 
          : finalScore;

        await supabase.from('exam_sessions').upsert({
          id: sessionId,
          user_id: profile.id,
          score: scaledScore,
          total_questions: questions.length,
          status: 'submitted',
          submitted_at: new Date().toISOString()
        });

        // Unlock AI Tutor and finish session on backend
        fetch('/api/exam-session/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: profile.id, sessionId, status: 'submitted', score: scaledScore, totalQuestions: questions.length })
        }).catch(() => {});

        // Trigger real-time notification for dashboard widgets (Heatmap, Predictor, Trend)
        window.dispatchEvent(new CustomEvent('scholars:exam-completed', {
          detail: { score: finalScore, scaledScore, total: questions.length, sessionId }
        }));
      } catch (dbErr) {
        console.warn('Failed to upsert exam_session in Supabase:', dbErr);
      }
    }

    // Save to Smart Mistake Bank (store complete question objects for instant remedial drill)
    const mistakesToSave = questions.filter(q => answers[q.id] !== q.correct_answer && q.correct_answer);
    if (mistakesToSave.length > 0) {
      try {
        const existing = JSON.parse(localStorage.getItem('jamb_mistake_bank') || '[]');
        const cleanExisting = Array.isArray(existing) 
          ? existing.filter((item: any) => typeof item === 'object' && item?.id) 
          : [];
        const combined = [...cleanExisting, ...mistakesToSave];
        const uniqueMistakes = Array.from(new Map(combined.map(q => [q.id, q])).values());
        localStorage.setItem('jamb_mistake_bank', JSON.stringify(uniqueMistakes));
      } catch (e) {
        console.warn('Failed to save to Mistake Bank:', e);
      }
    }

    if (document.fullscreenElement) {
       document.exitFullscreen().catch(console.error);
    }
        
    navigate('/results', { state: { score: finalScore, total: questions.length, mode: modeTitle, questions, answers, timeSpentSeconds } });
  };
  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const getTimeColorClass = () => {
    if (timeLeft <= 300) return "text-red-500 animate-pulse bg-red-500/10 px-3 py-1 rounded-lg border border-red-500/40 shadow-sm";
    if (timeLeft <= 900) return "text-amber-500 bg-amber-500/10 px-3 py-1 rounded-lg";
    return "text-green-600 bg-green-500/10 px-3 py-1 rounded-lg";
  };
  const getQuestionPaceColor = (timeSpent: number) => {
    if (!timeSpent || timeSpent <= 35) {
      return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30";
    }
    if (timeSpent <= 45) {
      return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30";
    }
    return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/40 animate-pulse";
  };

  const getQuestionPaceLabel = (timeSpent: number) => {
    if (!timeSpent || timeSpent <= 35) {
      return `⚡ ${timeSpent || 0}s (40s Target: Great)`;
    }
    if (timeSpent <= 45) {
      return `⏳ ${timeSpent}s (Approaching 45s)`;
    }
    return `⚠️ ${timeSpent}s (Pace Alert: >45s)`;
  };


  const getPaceStatus = () => {
    if (!questions || questions.length === 0 || !hasStarted) return null;
    const totalDurationSecs = 7200; // Standard 2 hours
    const secondsPerQuestion = Math.max(15, Math.floor(totalDurationSecs / questions.length));
    const elapsedSeconds = totalDurationSecs - timeLeft;
    const targetSeconds = (currentQuestionIdx + 1) * secondsPerQuestion;

    if (elapsedSeconds < targetSeconds - 60) {
      return {
        label: "Ahead of Pace ⚡",
        colorClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
        status: "ahead"
      };
    } else if (elapsedSeconds > targetSeconds + 90) {
      return {
        label: "Behind Pace ⚠️",
        colorClass: "bg-rose-500/15 text-rose-400 border-rose-500/25 animate-pulse",
        status: "behind"
      };
    } else {
      return {
        label: "On Track • Pace Perfect",
        colorClass: "bg-teal-500/15 text-teal-300 border-teal-500/25",
        status: "on_track"
      };
    }
  };

  const handleSelectAnswer = useCallback((questionId: string, option: string) => {
    setAnswers(prev => {
      const newAnswers = { ...prev, [questionId]: option };
      if (profile) {
        saveExamSnapshot({
          id: `session_${profile.id}`,
          userId: profile.id,
          questions,
          answers: newAnswers,
          startedAt: sessionStartedAt,
          savedAt: new Date().toISOString(),
          timeLeft
        }).catch(console.warn);
      }
      return newAnswers;
    });
  }, [profile, questions, sessionStartedAt, timeLeft]);

  // Reverse / Deselect answer (JAMB physical 8-key layout 'R' key)
  const handleDeselectAnswer = useCallback((questionId: string) => {
    setAnswers(prev => {
      if (!prev[questionId]) return prev;
      const newAnswers = { ...prev };
      delete newAnswers[questionId];
      if (profile) {
        saveExamSnapshot({
          id: `session_${profile.id}`,
          userId: profile.id,
          questions,
          answers: newAnswers,
          startedAt: sessionStartedAt,
          savedAt: new Date().toISOString(),
          timeLeft
        }).catch(console.warn);
      }
      return newAnswers;
    });
    toast.info('Answer reversed / cleared (JAMB Key R)');
  }, [profile, questions, sessionStartedAt, timeLeft]);

  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  const handleTakeSnapshot = async () => {
    setIsCapturingSnapshot(true);
    try {
      const snap = await CbtSnapshotService.captureSnapshot({
        examMode: 'mock',
        sessionTitle: `UTME CBT Exam (${examSubjectsList.join(', ')})`,
        questions,
        answers,
        currentQuestionIndex: currentQuestionIdx,
        timeLeftSeconds: timeLeft,
        totalTimeSeconds: 7200,
        flaggedIndices: Object.keys(flagged).filter(k => flagged[Number(k)]).map(Number),
        user: {
          id: profile?.id || 'anonymous_candidate',
          name: profile?.full_name || 'Candidate',
          email: profile?.email || 'candidate@scholarsresort.com'
        }
      });
      toast.success(`Session Snapshot #${snap.id} saved! Available in Admin Dashboard.`);
    } catch (err: any) {
      toast.error('Failed to capture snapshot: ' + err.message);
    } finally {
      setIsCapturingSnapshot(false);
    }
  };

  const toggleFlag = useCallback(() => {
    setFlagged(prev => ({ ...prev, [currentQuestionIdx]: !prev[currentQuestionIdx] }));
  }, [currentQuestionIdx]);

  // Unified JAMB Keyboard Shortcuts (A, B, C, D, P, N, S, R + F, G, C, M, ?)
  useEffect(() => {
    if (!hasStarted) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing into an input/textarea
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable)) {
        return;
      }

      const key = e.key.toUpperCase();
      const q = questions[currentQuestionIdx];

      // Help Modal Toggle
      if (e.key === '?' || (e.shiftKey && e.key === '/') || key === 'H') {
        e.preventDefault();
        setShowShortcutsModal(prev => !prev);
        return;
      }

      if (e.key === 'Escape') {
        setShowShortcutsModal(false);
        setShowCalculator(false);
        setShowNavDrawer(false);
        return;
      }

      // Question Navigator Drawer Toggle (G or Q)
      if (key === 'G') {
        e.preventDefault();
        setShowNavDrawer(prev => !prev);
        return;
      }

      // Flagging
      if (key === 'F') {
        e.preventDefault();
        toggleFlag();
        return;
      }

      // Audio Mute Toggle
      if (key === 'M') {
        e.preventDefault();
        setSoundEnabled(prev => {
          const next = !prev;
          if (next) {
            playFiveMinuteWarningSound();
            toast.success('Audio cues enabled');
          } else {
            toast.info('Audio cues muted');
          }
          return next;
        });
        return;
      }

      // Calculator Toggle (K or Alt+C)
      if (key === 'K' || (key === 'C' && !eightKeyMode && e.altKey)) {
        e.preventDefault();
        setShowCalculator(prev => !prev);
        return;
      }
      
      if (!q) return;

      // Extract options array safely
      let optionsList: any[] = [];
      if (Array.isArray(q.options) && q.options.length > 0) {
        optionsList = q.options;
      } else {
        optionsList = [q.option_a, q.option_b, q.option_c, q.option_d].filter(Boolean);
      }

      // Flash Tactile Key Feedback
      if (['A', 'B', 'C', 'D', 'P', 'N', 'S', 'R'].includes(key)) {
        setLastPressedKey(key);
        setTimeout(() => setLastPressedKey(null), 300);
      }

      // Official JAMB 8-Key Layout: A, B, C, D Selection
      if (['A', 'B', 'C', 'D'].includes(key)) {
        const optionIndex = key.charCodeAt(0) - 65; // A=0, B=1, C=2, D=3
        if (optionsList[optionIndex]) {
          handleSelectAnswer(q.id, optionsList[optionIndex]);
        }
      } else if (!eightKeyMode && ['1', '2', '3', '4'].includes(e.key)) {
        const optionIndex = parseInt(e.key, 10) - 1;
        if (optionsList[optionIndex]) {
          handleSelectAnswer(q.id, optionsList[optionIndex]);
        }
      } else if (key === 'N' || (!eightKeyMode && e.key === 'ArrowRight')) {
        handleNext();
      } else if (key === 'P' || (!eightKeyMode && e.key === 'ArrowLeft')) {
        handlePrev();
      } else if (key === 'R') {
        // Official JAMB Reverse / Deselect Key
        e.preventDefault();
        handleDeselectAnswer(q.id);
      } else if (key === 'S') {
        // Official JAMB Submit Key
        e.preventDefault();
        confirmAction(
          "Submit Exam",
          "Are you sure you want to submit your exam now?",
          () => submitExam()
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasStarted, currentQuestionIdx, questions, handleSelectAnswer, handleDeselectAnswer, handleNext, handlePrev, soundEnabled, toggleFlag, eightKeyMode, confirmAction]);

  if (loading) {
    return <div className="flex flex-col h-screen bg-background items-center justify-center font-display text-xl animate-pulse">Loading Official Exam Engine...</div>;
  }

  if (questions.length === 0) {
    return (
      <div className="flex flex-col h-screen bg-background items-center justify-center p-4 text-center">
        {ConfirmElement}
        <h2 className="text-2xl font-bold mb-4 font-display">No Questions Available</h2>
        <p className="text-muted-foreground mb-8">There are no active questions in the bank yet. Please ask an admin to add some.</p>
        <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
      </div>
    );
  }

  if (!hasStarted) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center p-3 sm:p-6 w-full overflow-y-auto">
        {ConfirmElement}
        <div className="bg-white dark:bg-card shadow-2xl rounded-xl border-t-8 border-green-600 max-w-4xl w-full p-4 sm:p-8 my-auto">
          <div className="flex flex-col sm:flex-row justify-between items-center sm:items-start border-b border-slate-200 dark:border-border pb-4 sm:pb-6 mb-4 sm:mb-6 gap-4 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row gap-4 items-center">
              <div className="w-20 h-20 sm:w-24 sm:h-24 bg-slate-200 dark:bg-muted border border-slate-300 dark:border-border flex items-center justify-center text-slate-500 dark:text-muted-foreground font-bold text-xs uppercase text-center rounded-lg shrink-0">
                Candidate<br/>Photo
              </div>
              <div>
                <h1 className="text-lg sm:text-2xl font-bold uppercase text-green-800 dark:text-green-400 mb-1 font-display">Joint Admissions and Matriculation Board</h1>
                <h2 className="text-base sm:text-xl font-bold text-slate-700 dark:text-slate-200">2026 UTME Examination</h2>
                <div className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 space-y-0.5">
                  <p><strong>Candidate Name:</strong> {String(profile?.full_name || 'REGISTERED CANDIDATE').toUpperCase()}</p>
                  <p><strong>Registration Number:</strong> {String(profile?.id || 'UTME').substring(0, 10).toUpperCase()}UT</p>
                  <p><strong>Seat Number:</strong> 042</p>
                </div>
              </div>
            </div>
            <div className="hidden sm:block text-right">
              <div className="w-14 h-14 sm:w-16 sm:h-16 bg-green-600 rounded-xl flex items-center justify-center text-white font-bold text-xl sm:text-2xl ml-auto mb-2 shadow-sm">
                SR
              </div>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6">
            <div className="bg-slate-50 dark:bg-muted/30 p-4 border border-slate-200 dark:border-border rounded-xl">
              <h3 className="font-bold text-slate-800 dark:text-slate-200 mb-2 border-b border-slate-200 dark:border-border pb-1 text-sm sm:text-base">Registered UTME Subjects</h3>
              <ul className="list-disc pl-5 text-xs sm:text-sm space-y-1 font-semibold text-slate-700 dark:text-slate-300 mb-4">
                {examSubjectsList.map((s: any, i: number) => {
                  const sName = typeof s === 'object' ? s?.name || 'Subject' : String(s || '');
                  const qCount = questions.filter(q => (typeof q.subject_name === 'object' ? q.subject_name?.name : q.subject_name || '').toLowerCase() === sName.toLowerCase()).length || (examMode === 'past_questions' ? questions.length : (sName === 'Use of English' ? 60 : 40));
                  return <li key={i}>{sName.toUpperCase()} ({qCount} Qs)</li>;
                })}
              </ul>

              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-border">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-1.5">
                  Choose Starting Subject First:
                </label>
                <select 
                  className="w-full bg-white dark:bg-card border border-slate-300 dark:border-border rounded-lg p-2.5 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 shadow-sm"
                  value={startingSubject}
                  onChange={(e) => setStartingSubject(e.target.value)}
                >
                  {examSubjectsList.map((subj: any, idx) => {
                    const subjStr = typeof subj === 'object' ? subj?.name || 'Subject' : String(subj || '');
                    const qCount = questions.filter(q => (typeof q.subject_name === 'object' ? q.subject_name?.name : q.subject_name || '').toLowerCase() === subjStr.toLowerCase()).length || (examMode === 'past_questions' ? questions.length : (subjStr === 'Use of English' ? 60 : 40));
                    return (
                      <option key={idx} value={subjStr}>
                        Start with {subjStr} ({qCount} Qs)
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
            <div className="bg-amber-500/10 dark:bg-amber-950/20 p-4 border border-amber-500/20 rounded-xl text-xs sm:text-sm text-amber-900 dark:text-amber-300">
              <h3 className="font-bold mb-2 border-b border-amber-500/20 pb-1 flex items-center gap-2 text-amber-800 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4" /> Important Instructions
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Do not click "Submit Exam" until you have attempted your questions.</li>
                <li><strong>Subject Switcher:</strong> Use the subject tabs at the top of the exam screen to freely switch between registered subjects at any time during the test.</li>
                <li><strong>Mobile & Desktop Ready:</strong> On mobile, swipe left/right or tap Jump to navigate questions.</li>
                <li>On desktop, use <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">A</kbd> <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">B</kbd> <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">C</kbd> <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">D</kbd> keys to select answers.</li>
                <li>Use <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">N</kbd> for Next, <kbd className="px-1.5 py-0.5 bg-card border rounded text-xs font-mono">P</kbd> for Previous.</li>
              </ul>
            </div>
          </div>

          {/* Live CBT Data Engine Diagnostic Panel */}
          <CBTDataDiagnosticPanel
            examMode={examMode}
            flowResult={flowResultData}
            questionsCount={questions.length}
            subjectsList={examSubjectsList}
            onReTestEngine={handleReTestEngine}
            isReTesting={isReTestingEngine}
          />

          <div className="flex flex-col sm:flex-row justify-center items-center gap-3 border-t border-slate-200 dark:border-border pt-4 sm:pt-6">
            <Button 
              size="lg" 
              disabled={isSessionLocked}
              className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white px-8 sm:px-12 py-5 sm:py-6 text-base sm:text-lg rounded-xl shadow-lg font-bold tracking-wide transition-all active:scale-95 disabled:opacity-50"
              onClick={() => {
                if (!acquireLock('cbt_start_button', 5000)) return;

                if (document.documentElement.requestFullscreen) {
                  document.documentElement.requestFullscreen().catch((err) => console.log('Fullscreen denied:', err));
                }
                
                // Find index of first question matching chosen starting subject
                const startIdx = questions.findIndex(q => q.subject_name === startingSubject);
                if (startIdx >= 0) {
                  setCurrentQuestionIdx(startIdx);
                  setActiveSubjectTab(startingSubject);
                }

                setHasStarted(true);
                setSessionStartedAt(new Date().toISOString());
                setTimeout(() => releaseLock(), 1000);
              }}
            >
              START EXAM WITH {String(startingSubject || '').toUpperCase()}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[currentQuestionIdx];

  return (
    <div className="h-[100dvh] w-full bg-[#f4f7f6] dark:bg-background text-foreground flex flex-col overflow-hidden select-none">
      {ConfirmElement}
      <FocusLockOverlay
        isOpen={showFocusLockModal}
        warnings={focusLockWarnings}
        maxWarnings={3}
        isCompromised={isFocusLockCompromised}
        onResume={() => {
          setShowFocusLockModal(false);
          if (isFocusLockCompromised) {
            submitExam(true);
          }
        }}
      />
      
      {/* Warning Overlay */}
      {showWarning && (
        <div className="fixed inset-0 z-50 bg-red-600 flex flex-col items-center justify-center text-white p-6 text-center animate-in fade-in">
          <AlertTriangle className="w-24 h-24 mb-6" />
          <h1 className="text-4xl font-bold mb-4 font-display">WARNING! ({warnings}/3)</h1>
          <p className="text-xl max-w-2xl mb-8">
            You have left the exam tab. This is a violation of exam rules. 
            If you do this {3 - warnings} more time{3 - warnings !== 1 ? 's' : ''}, your exam will be automatically submitted and marked as compromised.
          </p>
          <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/20 h-14 px-10 text-lg" onClick={() => setShowWarning(false)}>
            Return to Exam
          </Button>
        </div>
      )}

      {/* Header - Classic JAMB style with modern touches */}
      <header className={`transition-all duration-300 bg-white dark:bg-card border-b border-slate-200 dark:border-border flex items-center justify-between px-3 md:px-6 shadow-xs flex-shrink-0 ${focusMode ? 'h-14 md:h-16 bg-slate-900 text-white border-slate-800' : 'h-16 md:h-20'}`}>
        <div className="flex items-center gap-2 md:gap-4 min-w-0">
          <div className={`w-8 h-8 md:w-12 md:h-12 rounded-lg flex items-center justify-center font-bold text-sm md:text-xl shrink-0 ${focusMode ? 'bg-purple-600 text-white' : 'bg-green-600 text-white'}`}>
            {focusMode ? <Eye className="w-4 h-4 md:w-5 md:h-5" /> : 'SR'}
          </div>
          <div className="min-w-0">
            <h1 className={`font-bold text-xs sm:text-sm md:text-lg leading-tight uppercase truncate ${focusMode ? 'text-white' : 'text-slate-800 dark:text-slate-100'}`}>
              {focusMode ? 'Focus Mode Active' : modeTitle}
            </h1>
            {!focusMode && (
              <p className="text-[10px] sm:text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium truncate">
                {profile?.full_name || 'Candidate'} • <span className="font-mono">{String(profile?.id || 'UTME01').substring(0,6).toUpperCase()}</span>
              </p>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
          {/* Focus Mode Toggle */}
          <Button 
            id="cbt-focus-mode-toggle-btn"
            variant="outline" 
            size="sm" 
            onClick={() => {
              const next = !focusMode;
              setFocusMode(next);
              if (next) {
                toast.info('Focus Mode Enabled: Minimized distraction view');
              } else {
                toast.info('Focus Mode Disabled');
              }
            }} 
            className={`h-8 sm:h-9 px-2 sm:px-3 text-xs border font-medium transition-all ${
              focusMode 
                ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-500 shadow-xs' 
                : 'bg-slate-100 dark:bg-muted hover:bg-slate-200 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-border'
            }`}
            title="Toggle Focus Mode"
          >
            {focusMode ? <EyeOff className="w-3.5 h-3.5 sm:mr-1.5" /> : <Eye className="w-3.5 h-3.5 sm:mr-1.5 text-purple-600 dark:text-purple-400" />}
            <span className="hidden sm:inline">{focusMode ? 'Exit' : 'Focus'}</span>
          </Button>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => {
              const nextState = !soundEnabled;
              setSoundEnabled(nextState);
              if (nextState) {
                playFiveMinuteWarningSound();
                toast.success('Exam audio cues enabled');
              } else {
                toast.info('Exam audio cues muted');
              }
            }} 
            className={`hidden sm:flex h-9 px-3 text-xs border ${soundEnabled ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800' : 'bg-slate-100 dark:bg-muted text-slate-500 border-slate-300 dark:border-border'}`}
            title={soundEnabled ? 'Audio cues active' : 'Audio cues muted'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 mr-1.5 text-slate-400" />}
            <span className="hidden md:inline">{soundEnabled ? 'Sound' : 'Muted'}</span>
          </Button>

          {/* JAMB 8-Key Mode Quick Toggle */}
          <Button
            variant={eightKeyMode ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              const next = !eightKeyMode;
              setEightKeyMode(next);
              if (next) {
                toast.success('Official JAMB 8-Key Layout Enabled (A, B, C, D, P, N, S, R)');
              } else {
                toast.info('Standard navigation enabled');
              }
            }}
            className={`h-8 sm:h-9 px-2 sm:px-3 text-xs font-bold gap-1 sm:gap-1.5 shadow-xs transition-all ${
              eightKeyMode
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500 shadow-emerald-900/30'
                : 'bg-slate-100 dark:bg-muted text-muted-foreground border-slate-300 dark:border-border'
            }`}
            title="Toggle Official JAMB 8-Key Console Mode (A, B, C, D, P, N, S, R) - Builds Muscle Memory for Exam Hall"
          >
            <Keyboard className={`w-3.5 h-3.5 ${eightKeyMode ? 'text-white' : 'text-primary'}`} />
            <span className="hidden sm:inline">8-Key:</span>
            <span>{eightKeyMode ? 'ON' : 'OFF'}</span>
          </Button>

          {/* Network Health / Offline Resilience Pill */}
          <div 
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold border bg-card/60 backdrop-blur-xs select-none"
            title={
              networkStatus === 'online'
                ? 'Online: Local IndexedDB + Server Auto-Sync'
                : 'Offline Mode: CBT Engine running with 100% zero-loss from device storage'
            }
          >
            <div className={`w-2 h-2 rounded-full ${
              networkStatus === 'online' ? 'bg-emerald-500 shadow-xs shadow-emerald-500/50' : 'bg-amber-500 animate-ping'
            }`} />
            <span className="text-muted-foreground font-medium">
              {networkStatus === 'online' ? 'Sync: Realtime' : 'Zero-Loss Offline'}
            </span>
          </div>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setShowNavDrawer(true)} 
            className="h-8 sm:h-9 px-2 sm:px-3 text-xs bg-primary/10 hover:bg-primary/20 text-primary border-primary/30 font-bold flex items-center gap-1 sm:gap-1.5 shadow-xs"
            title="Open Question Navigator Grid (Shortcut: G)"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Grid</span>
            <span className="text-[10px] bg-primary text-primary-foreground px-1.5 py-0.2 rounded-full font-mono">
              {currentQuestionIdx + 1}/{questions.length}
            </span>
          </Button>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setShowCalculator(!showCalculator)} 
            className="h-8 sm:h-9 px-2 sm:px-2.5 text-xs bg-slate-100 dark:bg-muted text-slate-700 dark:text-slate-200 border-slate-300 dark:border-border"
          >
            <Calculator className="w-3.5 h-3.5 sm:mr-1" /> 
            <span className="hidden md:inline">Calc</span>
          </Button>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setShowScratchpad(!showScratchpad)} 
            className={`h-8 sm:h-9 px-2 sm:px-2.5 text-xs border border-slate-300 dark:border-border ${
              showScratchpad ? 'bg-amber-500/10 text-amber-500 border-amber-500/30 font-bold' : 'bg-slate-100 dark:bg-muted text-slate-700 dark:text-slate-200'
            }`}
            title="Open Exam Scratchpad & Scribble Notes"
          >
            <Edit3 className="w-3.5 h-3.5 sm:mr-1" /> 
            <span className="hidden md:inline">Scratchpad</span>
          </Button>

          {/* Admin / Diagnostic Snapshot Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleTakeSnapshot}
            disabled={isCapturingSnapshot}
            className="hidden sm:inline-flex h-9 px-2.5 text-xs bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/30 font-semibold"
            title="Capture Active Exam State Snapshot for Diagnostics"
          >
            <Camera className={`w-3.5 h-3.5 sm:mr-1 ${isCapturingSnapshot ? 'animate-pulse' : ''}`} />
            <span className="hidden md:inline">{isCapturingSnapshot ? 'Saving...' : 'Snapshot'}</span>
          </Button>

          {/* Cancel / Exit Exam Button */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowExitConfirmModal(true)}
            className="min-h-[40px] min-w-[40px] sm:h-9 px-2 sm:px-2.5 text-xs text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
            title="Exit or Cancel Exam"
            aria-label="Exit Exam"
          >
            <X className="w-4 h-4" />
            <span className="hidden md:inline ml-1">Exit</span>
          </Button>

          <div className="flex flex-col items-end pl-1 sm:pl-2 gap-1">
            {getPaceStatus() && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border leading-none ${getPaceStatus()?.colorClass}`}>
                {getPaceStatus()?.label}
              </span>
            )}
            {!focusMode && (
              <span className="hidden sm:inline text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Time Left</span>
            )}
            <motion.div 
              animate={timeLeft <= 300 ? { scale: [1, 1.05, 1], opacity: [1, 0.7, 1] } : {}}
              transition={timeLeft <= 300 ? { duration: 1, repeat: Infinity, ease: "easeInOut" } : {}}
              className={`flex items-center gap-1 md:gap-1.5 text-sm sm:text-lg md:text-2xl font-display font-bold px-2 py-0.5 sm:py-1 rounded-lg ${
                timeLeft <= 300 
                  ? 'bg-red-500/10 text-red-600 border border-red-500/30' 
                  : focusMode ? 'bg-purple-950/80 text-purple-300 border border-purple-700' : getTimeColorClass()
              }`}
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5" />
              <span className="font-mono tracking-tighter">{formatTime(timeLeft)}</span>
            </motion.div>
          </div>
        </div>
      </header>
      
      {showCalculator && (
        <div className="fixed top-16 sm:top-24 right-3 sm:right-10 z-50 animate-in slide-in-from-top-4">
          <JambCalculator onClose={() => setShowCalculator(false)} />
        </div>
      )}

      {showScratchpad && (
        <div className="fixed top-20 sm:top-28 right-3 sm:right-20 z-50 w-72 sm:w-80 bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl p-4 animate-in slide-in-from-top-4 text-slate-100">
          <div className="flex justify-between items-center pb-2 border-b border-slate-800 mb-3">
            <span className="font-bold text-[10px] tracking-wider uppercase text-amber-400 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              JAMB Brain-Dump Pad
            </span>
            <button 
              onClick={() => setShowScratchpad(false)}
              className="text-slate-400 hover:text-slate-200 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-slate-800"
            >
              Close
            </button>
          </div>
          <textarea
            value={scratchpadText}
            onChange={(e) => setScratchpadText(e.target.value)}
            placeholder="Type your notes, formulas, calculations, or novel character maps here... (Auto-saves instantly)"
            className="w-full h-44 bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/50 resize-none font-mono placeholder:text-slate-600"
          />
          <div className="text-[10px] text-slate-500 text-right mt-1.5">
            Saves to browser memory
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        
        {/* Left Side: Question Area */}
        <div 
          {...swipeHandlers}
          className="flex-1 flex flex-col relative bg-card text-card-foreground m-1.5 sm:m-2 md:m-4 lg:mr-0 rounded-xl shadow-xs border border-border min-h-0 touch-pan-y"
        >
          <ErrorBoundary isComponentLevel resetLabel="Reset Corrupted Session">
            {/* Real JAMB Sticky One-Tap Subject Switcher Tabs */}
            <div className="sticky top-0 z-20 bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md px-2 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 overflow-x-auto rounded-t-xl hide-scrollbar border-b border-slate-800 shadow-sm">
              {examSubjectsList.map((subjItem, idx) => {
                const subjName = typeof subjItem === 'object' ? (subjItem as any)?.name || 'Subject' : String(subjItem || '');
                const activeQSubject = typeof q?.subject_name === 'object' ? q?.subject_name?.name : q?.subject_name;
                const isSelectedSubject = (activeQSubject || '').toLowerCase() === subjName.toLowerCase();
                
                // Count answered and unanswered in this subject
                const subjectQs = questions.filter(item => {
                  const itemSubj = typeof item.subject_name === 'object' ? item.subject_name?.name : item.subject_name;
                  return (itemSubj || '').toLowerCase() === subjName.toLowerCase();
                });
                const totalSubjCount = subjectQs.length || (examMode === 'past_questions' ? questions.length : (subjName === 'Use of English' ? 60 : 40));
                const answeredSubjCount = subjectQs.filter(item => !!answers[item.id]).length;
                const unansweredSubjCount = Math.max(0, totalSubjCount - answeredSubjCount);

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const firstSubjIdx = questions.findIndex(item => {
                        const itemSubj = typeof item.subject_name === 'object' ? item.subject_name?.name : item.subject_name;
                        return (itemSubj || '').toLowerCase() === subjName.toLowerCase();
                      });
                      if (firstSubjIdx >= 0) {
                        setCurrentQuestionIdx(firstSubjIdx);
                        setActiveSubjectTab(subjName);
                      }
                    }}
                    className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded text-[10px] sm:text-xs font-bold uppercase transition-all whitespace-nowrap flex items-center gap-1.5 sm:gap-2 ${
                      isSelectedSubject
                        ? 'bg-emerald-600 text-white shadow-xs border border-emerald-400'
                        : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/60'
                    }`}
                  >
                    <span>{subjName}</span>
                    {unansweredSubjCount === 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Done
                      </span>
                    ) : (
                      <span className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold ${
                        isSelectedSubject ? 'bg-amber-400 text-slate-950 font-black' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}>
                        {unansweredSubjCount} left
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

          {/* Mobile Swipe Navigation Helper */}
          <div className="px-3 py-1.5 bg-muted/20 border-b border-border/50 text-[11px] text-muted-foreground flex items-center justify-between sm:hidden select-none">
            <span className="flex items-center gap-1 font-medium">
              <Sparkles className="w-3.5 h-3.5 text-primary" /> Swipe ⟵ / ⟶ to switch questions
            </span>
            <button 
              onClick={() => setShowNavDrawer(true)}
              className="text-primary font-bold hover:underline flex items-center gap-0.5"
            >
              Open Grid <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-3 md:p-4 border-b border-border flex flex-wrap justify-between items-center bg-muted/30 gap-2">
            <div className="flex items-center gap-2 md:gap-3 flex-wrap">
               <span className="px-2.5 py-1 bg-primary/10 text-primary rounded-md font-bold text-xs md:text-sm border border-primary/20">
                 Question {currentQuestionIdx + 1} of {questions.length}
               </span>
               
               {/* Dynamic JAMB 40s Rule Pacer Badge */}
               <span className={`px-2.5 py-1 rounded-md text-[11px] md:text-xs font-bold transition-colors ${getQuestionPaceColor(timeSpentOnQuestions[q?.id] || 0)}`}>
                 {getQuestionPaceLabel(timeSpentOnQuestions[q?.id] || 0)}
               </span>

               <span className="px-2 py-1 bg-muted text-muted-foreground rounded text-[10px] md:text-xs font-bold uppercase">
                 {extractSafeSubjectName(q?.subject_name) || 'Subject'}
               </span>
               {q?.is_ai_generated && (
                 <span className="px-2 py-0.5 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 rounded text-[9px] md:text-[10px] font-bold uppercase flex items-center gap-1">
                   <Sparkles className="w-2.5 h-2.5" /> AI Prediction
                 </span>
               )}
               <button 
                 onClick={() => setShowNavDrawer(true)}
                 className="hidden sm:flex items-center gap-1 text-xs font-semibold text-primary hover:underline ml-1"
               >
                 <Grid3X3 className="w-3 h-3" /> Jump
               </button>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowCalculator(!showCalculator)} className="md:hidden min-h-[40px] px-2.5 text-xs gap-1">
                <Calculator className="w-3.5 h-3.5" aria-hidden="true" /> Calc
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={toggleFlag}
                aria-pressed={!!flagged[currentQuestionIdx]}
                className={`min-h-[40px] px-2.5 text-xs ${flagged[currentQuestionIdx] ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40 font-bold" : ""}`}
              >
                <Flag className={`w-3.5 h-3.5 mr-1 ${flagged[currentQuestionIdx] ? "fill-current" : ""}`} aria-hidden="true" />
                {flagged[currentQuestionIdx] ? 'Flagged' : 'Flag'}
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setShowQuestionReportModal(true)} 
                className="min-h-[40px] px-2.5 text-xs text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 gap-1"
                title="Report typo or error directly to admins"
                aria-label="Report question error"
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Report Error</span>
              </Button>
            </div>
          </div>
          
          <motion.div 
            key={currentQuestionIdx}
            initial={{ opacity: 0, x: swipeDirection === 'left' ? 16 : swipeDirection === 'right' ? -16 : 0 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6"
          >
            <div className="cbt-question-content text-base md:text-xl leading-relaxed font-medium text-foreground space-y-4">
              {(q.book_title || q.passage || (q as any).passage_text) && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 dark:bg-primary/10 p-3.5 md:p-5 mb-4 text-sm md:text-base">
                  <div className="flex items-center gap-2 font-semibold text-primary mb-2 text-xs md:text-sm">
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>{q.book_title ? `Prescribed Text: ${q.book_title}` : 'Reading Passage / Comprehension'}</span>
                    {q.chapter_title && <span className="text-muted-foreground font-normal">({q.chapter_title})</span>}
                  </div>
                  {(q.passage || (q as any).passage_text) && (
                    <div className="text-foreground/90 leading-relaxed italic border-l-2 border-primary/40 pl-3.5 py-1 text-xs md:text-sm whitespace-pre-line">
                      {q.passage || (q as any).passage_text}
                    </div>
                  )}
                </div>
              )}
              <div className="prose-cbt-text overflow-x-auto max-w-full">
                <MathText text={q.question_text} />
              </div>
              {q.image_url && (
                <div className="my-5 w-full max-w-full flex justify-start items-center overflow-hidden clear-both isolate question-figure">
                  <div className="relative inline-block max-w-full rounded-xl border border-border/80 shadow-xs bg-white dark:bg-card p-2 md:p-3 overflow-hidden">
                    <img 
                      src={q.image_url} 
                      alt="Question diagram" 
                      loading="eager"
                      className="max-w-full h-auto max-h-72 sm:max-h-80 md:max-h-96 object-contain block rounded-lg select-none" 
                      style={{ maxWidth: '100%', height: 'auto' }}
                    />
                  </div>
                </div>
              )}
            </div>
            
            <div className="grid grid-cols-1 gap-2.5 md:gap-3.5 max-w-3xl pt-2" role="radiogroup" aria-label={`Options for Question ${currentQuestionIdx + 1}`}>
              {(q.options || []).map((rawOpt: any, i: number) => {
                const opt: string = typeof rawOpt === 'string'
                  ? rawOpt
                  : (rawOpt?.text || rawOpt?.value || rawOpt?.label || String(rawOpt || ''));
                const letter = String.fromCharCode(65 + i);
                const isSelected = answers[q.id] === opt || answers[q.id] === letter;
                const isEliminated = (eliminatedOptions[q.id] || []).includes(opt) || (eliminatedOptions[q.id] || []).includes(letter);

                return (
                  <div
                    key={i}
                    className="flex items-stretch gap-2 w-full"
                  >
                    <motion.button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-label={`Option ${letter}: ${cleanOptionText(opt)}${isEliminated ? ' (Crossed out)' : ''}`}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => !isEliminated && handleSelectAnswer(q.id, opt)}
                      onDoubleClick={(e) => { e.stopPropagation(); toggleEliminated(q.id, opt); }}
                      className={`flex-1 flex items-start text-left p-3.5 md:p-4 rounded-xl border-2 transition-all min-h-[52px] ${
                        isSelected
                          ? 'border-primary bg-primary/10 dark:bg-primary/20 text-foreground shadow-sm'
                          : isEliminated
                            ? 'border-dashed border-border opacity-45 bg-muted/20'
                            : 'border-border hover:border-primary/50 hover:bg-muted/40 text-foreground'
                      }`}
                    >
                      <div className={`w-7 h-7 md:w-8 md:h-8 rounded-full border-2 flex items-center justify-center font-bold mr-3 shrink-0 text-xs md:text-sm transition-colors mt-0.5 ${
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40 text-muted-foreground'
                      }`}>
                        {isSelected ? <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" /> : letter}
                      </div>
                      <span className={`text-sm md:text-lg pt-0.5 break-words flex-1 ${isSelected ? 'font-semibold text-foreground' : 'text-foreground'} ${isEliminated ? 'line-through opacity-60' : ''}`}>
                        <MathText text={cleanOptionText(opt)} />
                      </span>
                    </motion.button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleEliminated(q.id, opt);
                      }}
                      aria-pressed={isEliminated}
                      aria-label={isEliminated ? `Restore option ${letter}` : `Cross out option ${letter}`}
                      className={`min-w-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1 text-[11px] font-bold transition-colors shrink-0 ${
                        isEliminated
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border bg-muted/40 text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/40'
                      }`}
                      title={isEliminated ? 'Restore option' : 'Eliminate option'}
                    >
                      {isEliminated ? (
                        <>
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Restore</span>
                        </>
                      ) : (
                        <>
                          <X className="w-4 h-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Cross out</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>

          {/* Official JAMB 8-Key Physical Console Bar */}
          {eightKeyMode && (
            <div className="px-2.5 sm:px-3 py-2 bg-slate-950/95 dark:bg-slate-900/95 border-t border-slate-800 text-slate-200 select-none">
              <div className="flex items-center justify-between mb-1.5 text-[10px] text-slate-400">
                <span className="flex items-center gap-1.5 font-bold text-emerald-400 uppercase tracking-wider">
                  <Keyboard className="w-3.5 h-3.5" /> Official JAMB 8-Key Console
                </span>
                <span className="text-[10px] text-slate-400 font-medium">
                  Keyboard: <span className="font-mono text-emerald-300 font-bold">A, B, C, D, P, N, S, R</span>
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1 sm:gap-1.5">
                {[
                  { key: 'A', label: 'Opt A', action: () => { const opt = q?.options?.[0] || q?.option_a; if (opt) handleSelectAnswer(q.id, opt); } },
                  { key: 'B', label: 'Opt B', action: () => { const opt = q?.options?.[1] || q?.option_b; if (opt) handleSelectAnswer(q.id, opt); } },
                  { key: 'C', label: 'Opt C', action: () => { const opt = q?.options?.[2] || q?.option_c; if (opt) handleSelectAnswer(q.id, opt); } },
                  { key: 'D', label: 'Opt D', action: () => { const opt = q?.options?.[3] || q?.option_d; if (opt) handleSelectAnswer(q.id, opt); } },
                  { key: 'P', label: 'Prev', action: handlePrev },
                  { key: 'N', label: 'Next', action: handleNext },
                  { key: 'R', label: 'Reverse', action: () => handleDeselectAnswer(q?.id) },
                  { key: 'S', label: 'Submit', action: () => confirmAction("Submit Exam", "Are you sure you want to submit your exam now?", () => submitExam()) },
                ].map(btn => {
                  const isPressed = lastPressedKey === btn.key;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => {
                        setLastPressedKey(btn.key);
                        btn.action();
                        setTimeout(() => setLastPressedKey(null), 300);
                      }}
                      className={`py-1.5 sm:py-2 px-1 rounded-lg border font-mono transition-all flex flex-col items-center justify-center active:scale-95 ${
                        isPressed
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300 scale-95 shadow-md shadow-emerald-500/40'
                          : btn.key === 'R'
                          ? 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border-rose-800/60'
                          : btn.key === 'S'
                          ? 'bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 border-amber-800/60'
                          : 'bg-slate-900 hover:bg-slate-850 text-slate-200 border-slate-800'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-black">{btn.key}</span>
                      <span className="text-[7.5px] sm:text-[8.5px] uppercase font-sans tracking-tight text-slate-400">
                        {btn.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="p-2.5 sm:p-3 md:p-4 border-t border-border bg-muted/30 rounded-b-xl flex justify-between items-center gap-2 pb-safe">
            <Button 
              variant="outline" 
              onClick={handlePrev} 
              disabled={currentQuestionIdx === 0} 
              className="flex-1 sm:flex-none sm:w-28 md:w-32 min-h-[44px] text-xs md:text-sm font-semibold active:scale-95"
            >
              <ChevronLeft className="w-4 h-4 mr-1" aria-hidden="true" /> Prev {eightKeyMode && <span className="ml-1 text-[10px] text-muted-foreground font-mono">(P)</span>}
            </Button>
            
            {eightKeyMode && answers[q?.id] && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDeselectAnswer(q?.id)}
                className="min-h-[44px] px-2.5 text-xs font-semibold text-rose-500 hover:text-rose-600 border-rose-500/30 hover:bg-rose-500/10 flex items-center gap-1 active:scale-95"
                title="Reverse / Clear Selected Option (Key: R)"
              >
                <span>Reverse (R)</span>
              </Button>
            )}

            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => setShowNavDrawer(true)}
              className="min-h-[44px] px-3 text-xs font-bold text-primary hover:bg-primary/10 border-primary/30 flex items-center gap-1 active:scale-95"
            >
              <Grid3X3 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden xs:inline">Grid</span>
            </Button>

            <Button 
              onClick={handleNext} 
              disabled={currentQuestionIdx === questions.length - 1} 
              className="flex-1 sm:flex-none sm:w-28 md:w-32 min-h-[44px] text-xs md:text-sm bg-primary hover:bg-primary/90 font-semibold active:scale-95"
            >
              Next {eightKeyMode && <span className="ml-1 text-[10px] opacity-80 font-mono">(N)</span>} <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
            </Button>

            {/* Mobile-only Submit Quick Action */}
            <Button 
              onClick={() => {
                confirmAction(
                  "Submit Exam",
                  "Are you sure you want to submit your exam now?",
                  () => submitExam()
                );
              }}
              variant="destructive"
              size="sm"
              className="lg:hidden min-h-[44px] px-3 text-xs font-bold shadow-xs active:scale-95"
            >
              Submit {eightKeyMode && <span className="ml-0.5 text-[9px] opacity-80">(S)</span>}
            </Button>
          </div>
          </ErrorBoundary>
        </div>

        {/* Right Side: Desktop Navigator (Color-Blind Accessible: Paired Shape + Icon) */}
        <div className="hidden lg:flex w-80 bg-card text-card-foreground m-4 ml-2 rounded-xl shadow-xs border border-border flex-col max-h-full">
          <div className="p-3.5 border-b border-border bg-muted/30 rounded-t-xl flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-foreground">Question Navigator</h3>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => setShowNavDrawer(true)}
                className="h-7 px-2 text-xs text-primary font-bold hover:bg-primary/10"
              >
                <Layers className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                Expand
              </Button>
            </div>
            <span className="text-xs text-muted-foreground font-mono tabular-nums">
              {Object.keys(answers).length}/{questions.length} Answered
            </span>
          </div>
          
          <div className="flex-1 overflow-y-auto p-3.5">
             <div className="grid grid-cols-5 gap-2">
                {questions.map((qItem, idx) => {
                  const isAnswered = !!answers[qItem.id];
                  const isFlagged = !!flagged[idx];
                  const isCurrent = currentQuestionIdx === idx;
                  
                  let bgColor = "bg-muted/40 border-border text-muted-foreground";
                  if (isCurrent) bgColor = "bg-primary border-primary text-primary-foreground font-extrabold ring-2 ring-primary/30";
                  else if (isFlagged) bgColor = "bg-purple-500/15 border-purple-500/60 border-2 text-purple-700 dark:text-purple-300 font-bold";
                  else if (isAnswered) bgColor = "bg-emerald-500/15 border-emerald-600/50 text-emerald-800 dark:text-emerald-200 font-semibold";

                  return (
                    <button
                      type="button"
                      key={idx}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={`Question ${idx + 1}, ${isCurrent ? 'Current' : isAnswered ? 'Answered' : 'Unanswered'}${isFlagged ? ', Flagged' : ''}`}
                      onClick={() => setCurrentQuestionIdx(idx)}
                      className={`relative w-full aspect-square rounded-lg border text-xs tabular-nums transition-colors flex items-center justify-center ${bgColor} hover:opacity-85 active:scale-95`}
                    >
                      <span>{idx + 1}</span>
                      {isFlagged && !isCurrent && (
                        <Flag className="w-2.5 h-2.5 absolute top-0.5 right-0.5 fill-current text-purple-600 dark:text-purple-300" aria-hidden="true" />
                      )}
                      {isAnswered && !isCurrent && (
                        <Check className="w-2.5 h-2.5 absolute bottom-0.5 right-0.5 stroke-[3] text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
             </div>
          </div>

          <div className="p-3.5 border-t border-border bg-muted/30 rounded-b-xl space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs text-foreground">
              <div className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 stroke-[3]" aria-hidden="true" />
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 fill-current" aria-hidden="true" />
                <span>Flagged</span>
              </div>
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unanswered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-3.5 h-3.5 bg-primary rounded" aria-hidden="true" />
                <span>Current</span>
              </div>
            </div>
            <Button onClick={() => setShowSubmitConfirmModal(true)} variant="destructive" className="w-full font-bold min-h-[44px] shadow-xs text-sm active:scale-95">
              SUBMIT EXAM
            </Button>
          </div>
        </div>

      </div>

      {/* Persistent Accessible Navigation Drawer */}
      <CBTNavigationDrawer
        isOpen={showNavDrawer}
        onClose={() => setShowNavDrawer(false)}
        questions={questions}
        currentIdx={currentQuestionIdx}
        onSelectQuestion={(idx) => {
          setCurrentQuestionIdx(idx);
          if (questions[idx]?.subject_name) {
            setActiveSubjectTab(questions[idx].subject_name);
          }
        }}
        answers={answers}
        flagged={flagged}
        onToggleFlag={(idx) => setFlagged(prev => ({ ...prev, [idx]: !prev[idx] }))}
        visited={visited}
        subjects={examSubjectsList}
        activeSubject={q?.subject_name}
        onSelectSubject={(subj) => {
          setActiveSubjectTab(subj);
          const firstSubjIdx = questions.findIndex(item => item.subject_name === subj);
          if (firstSubjIdx >= 0) {
            setCurrentQuestionIdx(firstSubjIdx);
          }
        }}
        onSubmitExam={() => submitExam()}
      />

      {/* Floating Scratchpad */}
      {showScratchpad && (
        <motion.div 
          drag
          dragMomentum={false}
          initial={{ opacity: 0, scale: 0.9, x: 20, y: 100 }}
          animate={{ opacity: 1, scale: 1, x: 20, y: 100 }}
          exit={{ opacity: 0, scale: 0.9 }}
          className="fixed z-50 w-72 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
          style={{ touchAction: "none" }}
        >
          <div className="bg-slate-100 dark:bg-slate-800 p-2 flex justify-between items-center cursor-move border-b border-slate-200 dark:border-slate-700">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Edit3 className="w-3.5 h-3.5" /> Scratchpad
            </span>
            <button onClick={() => setShowScratchpad(false)} className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
              <EyeOff className="w-4 h-4" />
            </button>
          </div>
          <textarea
            value={scratchpadText}
            onChange={(e) => setScratchpadText(e.target.value)}
            className="w-full h-48 p-3 text-sm bg-transparent resize-none focus:outline-none focus:ring-0 text-slate-800 dark:text-slate-200"
            placeholder="Type your calculations, formulas, or rough notes here..."
          />
        </motion.div>
      )}

      {/* CBT Shortcuts Cheat Sheet Modal */}
      {showShortcutsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-border animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <Keyboard className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-lg text-foreground">CBT Exam Keyboard Shortcuts</h3>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setShowShortcutsModal(false)}>✕</Button>
            </div>

            <div className="grid grid-cols-2 gap-3 my-5 text-sm">
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Choose Option</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400 shadow-sm">A / B / C / D</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Next Question</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-blue-600 dark:text-blue-400 shadow-sm">N / ➔</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Previous</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-blue-600 dark:text-blue-400 shadow-sm">P / ⬅</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Navigator Drawer</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-primary shadow-sm">G</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Bookmark / Flag</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-amber-600 dark:text-amber-400 shadow-sm">F</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Calculator</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-foreground shadow-sm">K</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Audio Cues</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400 shadow-sm">M</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">Submit Exam</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-red-600 dark:text-red-400 shadow-sm">S</kbd>
              </div>
              <div className="p-3 bg-muted/40 border border-border rounded-xl flex items-center justify-between">
                <span className="font-medium text-foreground">This Guide</span>
                <kbd className="px-2 py-1 bg-background border border-border rounded font-mono font-bold text-xs text-purple-600 dark:text-purple-400 shadow-sm">?</kbd>
              </div>
            </div>

            <Button className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold" onClick={() => setShowShortcutsModal(false)}>
              Got it, continue exam
            </Button>
          </div>
        </div>
      )}

      {/* CBT Submit Confirmation Modal */}
      {showSubmitConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground rounded-2xl shadow-2xl max-w-md w-full p-6 border border-border animate-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4 text-primary">
              <div className="p-3 bg-primary/10 border border-primary/20 rounded-xl">
                <CheckCircle className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h3 className="text-lg font-bold font-display text-foreground">Submit Exam Final Review</h3>
                <p className="text-xs text-muted-foreground">Confirm your final exam submission</p>
              </div>
            </div>

            <div className="space-y-3 bg-muted/40 p-4 rounded-xl border border-border mb-6">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground">Total Questions:</span>
                <span className="font-bold font-mono">{questions.length}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground">Questions Answered:</span>
                <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {Object.keys(answers).length}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground">Unanswered:</span>
                <span className="font-bold font-mono text-amber-600 dark:text-amber-400">
                  {questions.length - Object.keys(answers).length}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm border-t border-border/50 pt-2">
                <span className="text-muted-foreground">Time Remaining:</span>
                <span className="font-bold font-mono text-primary">{formatTime(timeLeft)}</span>
              </div>
            </div>

            {questions.length - Object.keys(answers).length > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg mb-5">
                Note: You still have {questions.length - Object.keys(answers).length} unanswered questions. Unanswered questions will receive 0 marks.
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              <Button 
                onClick={() => {
                  setShowSubmitConfirmModal(false);
                  submitExam();
                }}
                disabled={submitting}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-bold h-11 rounded-xl shadow-md"
              >
                {submitting ? 'Submitting & Scoring...' : 'Yes, Submit & View Results'}
              </Button>

              <Button 
                variant="outline"
                onClick={() => setShowSubmitConfirmModal(false)}
                className="w-full border-border hover:bg-muted font-semibold h-10 rounded-xl"
              >
                Return to Exam (Keep Writing)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* CBT Exit / Cancel Confirmation Modal */}
      {showExitConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground rounded-2xl shadow-2xl max-w-md w-full p-6 border border-border animate-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4 text-rose-500">
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold font-display text-foreground">Cancel CBT Exam?</h3>
                <p className="text-xs text-muted-foreground">You are currently taking a live timed exam</p>
              </div>
            </div>

            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              You have answered <span className="font-bold text-foreground">{Object.keys(answers).length}</span> of <span className="font-bold text-foreground">{questions.length}</span> questions.
              If you leave now, you can submit your current answers to see your score, or abandon the session entirely.
            </p>

            <div className="flex flex-col gap-2.5">
              <Button 
                onClick={() => setShowExitConfirmModal(false)}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-11 rounded-xl"
              >
                Continue CBT Exam
              </Button>

              {Object.keys(answers).length > 0 && (
                <Button 
                  variant="outline"
                  onClick={() => {
                    setShowExitConfirmModal(false);
                    submitExam();
                  }}
                  className="w-full border-border hover:bg-muted font-medium h-10 rounded-xl"
                >
                  Submit Current Work & Review
                </Button>
              )}

              <Button 
                variant="ghost"
                onClick={async () => {
                  setShowExitConfirmModal(false);
                  await abandonCurrentExam(sessionId, false);
                  navigate('/cbt');
                }}
                className="w-full text-rose-500 hover:bg-rose-500/10 hover:text-rose-600 font-medium h-10 rounded-xl"
              >
                Abandon Exam & Return to CBT Center
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Question Issue Reporter Modal */}
      <QuestionReportModal
        isOpen={showQuestionReportModal}
        onClose={() => setShowQuestionReportModal(false)}
        question={questions[currentQuestionIdx]}
        questionIndex={currentQuestionIdx}
        subjectName={q?.subject_name}
        year={q?.year}
      />
    </div>
  );
}
