import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle, CheckCircle2, XCircle, ChevronLeft, ChevronRight, X, Bookmark, BookmarkPlus, Flag, AlertTriangle, Sparkles, MessageSquare, PauseCircle, PlayCircle, Clock, RotateCcw, Grid3X3, Layers, Camera, AlertCircle, Save, LogOut, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { motion, AnimatePresence } from 'framer-motion';
import { QuestionReportModal } from '@/components/cbt/QuestionReportModal';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { recordStudyAction } from '@/lib/streakService';
import { awardXp, checkAndAwardBadges } from '@/lib/gamification';
import { withRetry } from '@/lib/apiWithRetry';
import { toast } from 'sonner';
import { callGroqAPI, safeParseAIJSON, stripThinkTags } from '@/services/aiService';
import { ExplanationCacheService, isGenericOrLazyExplanation } from '@/services/explanationCacheService';
import { saveCompletedOfflineSession } from '@/lib/offlineStore';
import { recordTopicScore } from '@/services/topicProgressService';
import { fetchQuestionsForSubject, checkSubjectDataIntegrity, isUUID } from '@/utils/subjectUtils';
import { cleanQuestionText, cleanOptionText, ContentNormalizer, checkIsCorrect } from '@/utils/questionUtils';
import { MathText } from '@/components/MathText';
import { QuestionFlowService, type ExamMode } from '@/services/questionFlowService';
import { CBTNavigationDrawer } from '@/components/cbt/CBTNavigationDrawer';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { CbtSnapshotService } from '@/services/cbtSnapshotService';
import { useFocusLock } from '@/hooks/useFocusLock';
import { FocusLockOverlay } from '@/components/FocusLockOverlay';
import { PracticeSessionCounter } from '@/utils/practiceSessionCounter';
import { useExamCleanup } from '@/hooks/useExamCleanup';

const getNormalizedExplanation = (q: any): string | null => {
  if (!q) return null;
  const val = q.explanation || q.solution || q.sol || q.rationale || q.answer_explanation || q.reason || q.working;
  if (typeof val === 'string' && val.trim().length > 3 && val.trim().toLowerCase() !== 'null' && val.trim().toLowerCase() !== 'undefined') {
    return val.trim();
  }
  return null;
};

const getNormalizedCorrectAnswer = (q: any): string => {
  if (!q) return '';
  const val = q.correct_answer || q.correct_option || q.correctOption || q.answer || '';
  if (typeof val === 'string' && val.trim().length > 0) {
    const trimmed = val.trim();
    if (/^[A-E]$/i.test(trimmed)) return trimmed.toUpperCase();
    return trimmed;
  }
  return '';
};

const getNormalizedOptions = (q: any): string[] => {
  if (!q) return [];
  const raw = Array.isArray(q.options) && q.options.length > 0
    ? q.options
    : [q.option_a, q.option_b, q.option_c, q.option_d].filter(Boolean);
  return raw.map((opt: any) =>
    typeof opt === 'string' ? opt : (opt?.text || opt?.value || opt?.label || String(opt || ''))
  );
};

const PracticeSession = () => {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { profile } = useAuth();
  
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visited, setVisited] = useState<Record<number, boolean>>({ 0: true });
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [showQuestionReportModal, setShowQuestionReportModal] = useState(false);

  useEffect(() => {
    if (questions.length > 0) {
      setVisited(prev => (prev[currentIndex] ? prev : { ...prev, [currentIndex]: true }));
    }
  }, [currentIndex, questions.length]);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [correctAnswersMap, setCorrectAnswersMap] = useState<Record<string, boolean>>({});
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
  const [score, setScore] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState<'left' | 'right' | null>(null);
  
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { abandonCurrentExam, cleanupIncompleteSessions } = useExamCleanup({
    autoCleanupOnUnmount: true,
    sessionId: sessionId || undefined,
    isSubmitted
  });

  // Advanced Practice State
  const [isPaused, setIsPaused] = useState(false);
  const [timeSpent, setTimeSpent] = useState(0); // per question
  const [totalTime, setTotalTime] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null); // For Time Management Mode
  const [rapidCountdown, setRapidCountdown] = useState<number | null>(null);
  const [rapidAutoPaused, setRapidAutoPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Focus Lock Anti-Cheat Hook
  const {
    isLocked,
    warnings: focusLockWarnings,
    isCompromised: isFocusLockCompromised,
    showWarningModal: showFocusLockModal,
    setShowWarningModal: setShowFocusLockModal,
    resetWarnings: resetFocusLockWarnings
  } = useFocusLock({
    enabled: true,
    maxWarnings: 3,
    onCompromised: () => {
      setIsPaused(true);
    }
  });

  // AI State
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [isGeneratingSimilar, setIsGeneratingSimilar] = useState(false);
  const [similarQuestion, setSimilarQuestion] = useState<{
    question: string;
    options: string[];
    correct_answer: string;
    explanation: string;
    selectedOption?: string;
  } | null>(null);
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  const currentQ = questions[currentIndex];
  const selectedAns = currentQ ? answersMap[currentQ.id] || null : null;
  const isAnswered = !!selectedAns;

  // Synchronize explanation state when navigating questions
  useEffect(() => {
    setSimilarQuestion(null);
    if (!currentQ) {
      setAiExplanation(null);
      return;
    }
    const answeredOpt = answersMap[currentQ.id];
    if (answeredOpt) {
      const existing = getNormalizedExplanation(currentQ);
      if (existing) {
        setAiExplanation(existing);
      } else {
        triggerAIExplanation(correctAnswersMap[currentQ.id] ?? null, answeredOpt);
      }
    } else {
      setAiExplanation(null);
    }
  }, [currentIndex, currentQ?.id, answersMap]);

  // Next & Prev Question Navigation
  const handleNext = useCallback(async (forceFinish = false) => {
    setRapidCountdown(null);
    if (currentIndex < questions.length - 1 && !forceFinish) {
      setSwipeDirection('left');

      setCurrentIndex(c => c + 1);
      setAiExplanation(null);
      setSimilarQuestion(null);
      setTimeSpent(0);
      if (state?.isTimeManagementMode && state?.mode !== 'speed') setTimeRemaining(40);
      // For state?.mode === 'speed', we DO NOT reset the global timer.

    } else {
      // End of session
      setIsSubmitted(true);
      sessionStorage.removeItem('practice_session_state');
      
      // Authoritatively calculate correct answers from questions & student choices
      const localComputedScore = questions.reduce((acc, q) => {
        const studentAns = answersMap[q.id];
        if (studentAns && checkIsCorrect(studentAns, q)) {
          return acc + 1;
        }
        return acc;
      }, 0);

      let finalScore = Math.max(score, localComputedScore);
      
      if (sessionId) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const res = await fetch('/api/cbt/submit-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session?.access_token}` },
            body: JSON.stringify({
              sessionId,
              mode: state?.mode || 'practice',
              answers: answersMap,
              timeSpentSeconds: totalTime,
              isPractice: true
            })
          });
          const result = await res.json();
          if (result && result.success && typeof result.score === 'number' && result.score >= 0) {
            finalScore = Math.max(finalScore, result.score);
          }
        } catch (e) {
          console.warn('Secure server submission failed, using local score.', e);
          // Fallback to local score update
          if (sessionId) {
            await supabase.from('exam_sessions').update({
              score: finalScore,
              total_questions: questions.length,
              status: 'submitted',
              submitted_at: new Date().toISOString()
            }).eq('id', sessionId);
          }
        }
        
        if (questions.length >= 5 || finalScore > 0) {
           await recordStudyAction(profile?.id || '', 'practice');
        }
      }
      
      const percentageScore = questions.length > 0 ? (finalScore / questions.length) * 100 : 0;

      if (state?.topicId && state?.subjectId) {
        recordTopicScore(
          state.subjectId,
          state.topicId,
          state.topicName || 'Topic Drill',
          percentageScore,
          questions.length
        );
      }

      
      saveCompletedOfflineSession({
        id: crypto.randomUUID(),
        mode: 'Practice Drill',
        score,
        totalQuestions: questions.length,
        percentageScore,
        timeSpentSeconds: totalTime,
        completedAt: new Date().toISOString(),
        subjects: state?.subjectName ? [state.subjectName] : [],
        userId: profile?.id
      });
      
      // Update Smart Mistake Bank
      const mistakesToSave = questions.filter(q => answersMap[q.id] && !checkIsCorrect(answersMap[q.id], q));
      try {
        let existing = JSON.parse(localStorage.getItem('jamb_mistake_bank') || '[]');
        if (state?.mode === 'mistakes') {
          // Remove questions answered correctly this time
          const correctlyAnsweredIds = questions.filter(q => answersMap[q.id] && checkIsCorrect(answersMap[q.id], q)).map(q => q.id);
          existing = existing.filter((q: any) => !correctlyAnsweredIds.includes(q.id));
        }
        if (mistakesToSave.length > 0) {
          const combined = [...existing, ...mistakesToSave];
          existing = Array.from(new Map(combined.map(item => [item.id, item])).values());
        }
        localStorage.setItem('jamb_mistake_bank', JSON.stringify(existing));
      } catch (e) {
        console.warn('Failed to update Mistake Bank:', e);
      }

      let newlyAwardedBadges: any[] = [];
      let practiceXp = 30 + Math.round((percentageScore / 100) * 40);

      if (profile) {
        try {
          await awardXp(profile.id, practiceXp, `Completed ${state?.learningStyle || 'Practice'} Session (${score}/${questions.length})`);
        } catch (e) {
          console.warn('XP award notice:', e);
        }

        try {
          const awarded = await checkAndAwardBadges(profile.id, {
            score: percentageScore,
            timeSpentSecs: totalTime,
            totalTimeSecs: totalTime,
            isFirstExam: false 
          });
          if (Array.isArray(awarded)) newlyAwardedBadges = awarded;
        } catch (e) {
          console.warn('Badge check notice:', e);
        }
      }

      // Compute concrete achievements the student ACTUALLY achieved in this session
      const earnedAchievements: Array<{ title: string; description: string; icon: string; xp?: number }> = [];
      
      earnedAchievements.push({
        title: `${state?.learningStyle ? state.learningStyle.charAt(0).toUpperCase() + state.learningStyle.slice(1) : 'Practice'} Session Completed`,
        description: `Successfully completed all ${questions.length} questions in this practice session`,
        icon: 'CheckCircle2',
        xp: practiceXp
      });

      if (percentageScore >= 90) {
        earnedAchievements.push({
          title: 'Mastery Accuracy (90%+)',
          description: `Outstanding performance with ${Math.round(percentageScore)}% score!`,
          icon: 'Star',
          xp: 50
        });
      } else if (percentageScore >= 70) {
        earnedAchievements.push({
          title: 'High Achiever (70%+)',
          description: `Strong performance reaching ${Math.round(percentageScore)}% accuracy!`,
          icon: 'Target',
          xp: 30
        });
      } else if (score > 0) {
        earnedAchievements.push({
          title: 'Topic Progress',
          description: `Mastered ${score} correct questions towards your UTME target`,
          icon: 'BookOpen',
          xp: 20
        });
      }

      if (totalTime > 0 && totalTime <= (questions.length * 50)) {
        earnedAchievements.push({
          title: 'Rapid Speed Pacing',
          description: `Averaged under ${Math.max(1, Math.round(totalTime / (questions.length || 1)))} seconds per question`,
          icon: 'Zap',
          xp: 25
        });
      }

      if (state?.mode === 'mistakes') {
        earnedAchievements.push({
          title: 'Mistake Bank Drill',
          description: 'Re-attempted and reinforced previously missed questions',
          icon: 'RotateCcw',
          xp: 35
        });
      }

      // Add any milestone badges unlocked during this session
      newlyAwardedBadges.forEach(b => {
        earnedAchievements.push({
          title: `Milestone Unlocked: ${b.name}`,
          description: b.description,
          icon: b.icon || 'Trophy',
          xp: 100
        });
      });

      navigate('/results', { 
        state: { 
          score: finalScore, 
          total: questions.length, 
          mode: state?.mode === 'mistakes' ? 'Smart Mistake Drill' : (state?.learningStyle || 'Practice Session'),
          questions,
          answers: answersMap,
          timeSpentSeconds: totalTime,
          achievements: earnedAchievements,
          xpEarned: practiceXp
        } 
      });
    }
  }, [currentIndex, questions, sessionId, score, profile, totalTime, state, answersMap, navigate]);

  const handlePrev = useCallback(() => {
    setRapidCountdown(null);
    if (currentIndex > 0) {
      setSwipeDirection('right');
      setCurrentIndex(c => c - 1);
      setAiExplanation(null);
      setSimilarQuestion(null);
    }
  }, [currentIndex]);

  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: () => {
      if (currentIndex < questions.length - 1) {
        handleNext();
      }
    },
    onSwipeRight: () => {
      if (currentIndex > 0) {
        handlePrev();
      }
    }
  });

  // Load state from session storage if resuming
  useEffect(() => {
    if (!state?.subjectId && !state?.topicId && !state?.learningStyle && state?.mode !== 'mistakes' && !state?.retakeQuestions) {
      navigate('/practice');
      return;
    }

    const initPractice = async () => {
      // Check for retake questions passed directly from Results review
      if (state?.retakeQuestions && Array.isArray(state.retakeQuestions) && state.retakeQuestions.length > 0) {
        setQuestions(state.retakeQuestions);
        setLoading(false);
        toast.info(`Loaded ${state.retakeQuestions.length} questions for practice retake!`);
        return;
      }
      // Check for saved session in sessionStorage
      const savedSession = sessionStorage.getItem('practice_session_state');
      if (savedSession && state?.resume) {
        const parsed = JSON.parse(savedSession);
        setQuestions(parsed.questions);
        setCurrentIndex(parsed.currentIndex);
        setScore(parsed.score);
        setSessionId(parsed.sessionId);
        setTotalTime(parsed.totalTime);
        if (parsed.answersMap) setAnswersMap(parsed.answersMap);
        if (parsed.correctAnswersMap) setCorrectAnswersMap(parsed.correctAnswersMap);
        setLoading(false);
        return;
      }

      if (state.mode === 'mistakes') {
        try {
          const rawMistakes = JSON.parse(localStorage.getItem('jamb_mistake_bank') || '[]');
          if (rawMistakes.length > 0) {
            // Check if items are string IDs or full question objects
            const isIdArray = typeof rawMistakes[0] === 'string';
            if (isIdArray) {
              const { data: fetchedQuestions } = await supabase
                .from('questions')
                .select('*')
                .in('id', rawMistakes.slice(0, 40));

              if (fetchedQuestions && fetchedQuestions.length > 0) {
                setQuestions(fetchedQuestions);
                // Also upgrade local storage to store full question objects
                localStorage.setItem('jamb_mistake_bank', JSON.stringify(fetchedQuestions));
              } else {
                toast.info("No missed questions found in database.");
                navigate('/practice');
                return;
              }
            } else {
              setQuestions(rawMistakes);
            }
          } else {
            toast.info("No missed questions to retake!");
            navigate('/practice');
            return;
          }
        } catch (err) {
          console.warn('Error loading mistake bank:', err);
          toast.error("Could not load missed questions");
          navigate('/practice');
          return;
        }
        setLoading(false);
        return;
      }

      // 1. Create Practice Session Record in exam_sessions
      if (profile?.id) {
        try {
          await cleanupIncompleteSessions(profile.id);
          const { data: sessionData, error: sessionErr } = await supabase.from('exam_sessions').insert({
            user_id: profile.id,
            status: 'in_progress',
            started_at: new Date().toISOString(),
            total_questions: state.questionCount || 20
          }).select().maybeSingle();
          
          if (!sessionErr && sessionData) {
            setSessionId(sessionData.id);
          }
        } catch (sessErr) {
          console.warn('[PracticeSession] Session record creation notice:', sessErr);
        }
      }

      // 2. Fetch Questions dynamically using QuestionFlowService directly from Supabase
      const count = state.questionCount || 20;
      let targetMode: ExamMode = 'subject_practice';
      if (state.mode === 'topic' || (state.topicId && state.topicId !== 'all')) {
        targetMode = 'topic_drill';
      } else if (state.mode === 'speed' || state.isTimeManagementMode) {
        targetMode = 'speed_test';
      } else if (state.mode === 'daily') {
        targetMode = 'daily_quiz';
      } else if (state.mode === 'past' || state.mode === 'past_questions') {
        targetMode = 'past_questions';
      }

      const flowResult = await QuestionFlowService.fetchQuestionsForMode({
        mode: targetMode,
        subjectId: state.subjectId !== 'all' ? state.subjectId : undefined,
        topicId: state.topicId !== 'all' ? state.topicId : undefined,
        count: targetMode === 'speed_test' ? 20 : count,
        difficulty: state.difficulty,
        learningStyle: state.learningStyle,
        examYear: state.examYear || state.year,
        userId: profile?.id
      });

      console.log(`[CBT Question Flow Service] Mode: ${targetMode} | Retrieved: ${flowResult.totalRetrieved} | Latency: ${flowResult.queryLatencyMs}ms | Zero-Mock Enforced: ${flowResult.validation.noMockFallbackUsed}`);

      if (flowResult.questions && flowResult.questions.length > 0) {
        setQuestions(flowResult.questions);
      } else {
        setQuestions([]);
        toast.error(flowResult.errorMessage || "No active questions found in the database for this selection. Please select another subject or topic.");
      }
      setLoading(false);


      if (state.mode === 'speed') {
        setTimeRemaining(600); // 10 minutes global timer
      } else if (state.isTimeManagementMode) {
        setTimeRemaining(40); // 40 seconds per question
      }

    };

    initPractice();
  }, [state, profile, navigate]);

  const handleNextRef = useRef(handleNext);
  useEffect(() => { handleNextRef.current = handleNext; }, [handleNext]);

  const handleTimeUp = useCallback(() => {
    if (!currentQ || answersMap[currentQ.id]) return;
    setAnswersMap(prev => ({ ...prev, [currentQ.id]: '__TIME_UP__' }));
    setCorrectAnswersMap(prev => ({ ...prev, [currentQ.id]: false }));
    triggerAIExplanation(false, '__TIME_UP__');
  }, [currentQ, answersMap]);

  const handleTimeUpRef = useRef(handleTimeUp);
  useEffect(() => { handleTimeUpRef.current = handleTimeUp; }, [handleTimeUp]);

  // Timer Effect — stable interval (does not recreate every second)
  useEffect(() => {
    const isGlobalSpeed = state?.mode === 'speed';
    if (loading || isPaused || questions.length === 0) return;
    if (!isGlobalSpeed && isAnswered) return;

    timerRef.current = setInterval(() => {
      if (!isAnswered) {
        setTimeSpent(prev => prev + 1);
      }
      setTotalTime(prev => prev + 1);

      if (state?.isTimeManagementMode || isGlobalSpeed) {
        setTimeRemaining(prev => {
          if (prev === null) return null;
          if (prev <= 1) {
            if (isGlobalSpeed) {
              handleNextRef.current(true);
            } else {
              handleTimeUpRef.current();
            }
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loading, isPaused, isAnswered, questions.length, state?.isTimeManagementMode, state?.mode]);

  // Rapid Fire Auto-Advance Countdown
  useEffect(() => {
    if (state?.learningStyle !== 'rapid' || !isAnswered || isPaused || rapidAutoPaused) {
      return;
    }
    if (rapidCountdown === null) return;
    if (rapidCountdown <= 0) {
      setRapidCountdown(null);
      handleNextRef.current(false);
      return;
    }
    const t = setTimeout(() => {
      setRapidCountdown(prev => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(t);
  }, [state?.learningStyle, isAnswered, isPaused, rapidAutoPaused, rapidCountdown]);

  // Save state on pause
  useEffect(() => {
    if (questions.length > 0 && !loading) {
      sessionStorage.setItem('practice_session_state', JSON.stringify({
        questions,
        currentIndex,
        score,
        sessionId,
        totalTime,
        answersMap,
        correctAnswersMap
      }));
    }
  }, [currentIndex, score, isPaused, totalTime, answersMap, correctAnswersMap]);

  const handleSelect = async (option: string) => {
    if (!currentQ || answersMap[currentQ.id]) return;
    
    // Optimistic UI update (mark as answered, loading state handled implicitly by quick fetch)
    setAnswersMap(prev => ({ ...prev, [currentQ.id]: option }));
    
    let isCorrect = false;
    const rawAnswer = currentQ.correct_answer || (currentQ as any).correctAnswer || (currentQ as any).correct_option || (currentQ as any).answer;
    let actualCorrectAnswer = rawAnswer ? String(rawAnswer).trim() : '';
    
    try {
      if (actualCorrectAnswer) {
        // Direct zero-latency validation using universal normalizer
        isCorrect = checkIsCorrect(option, currentQ);
      } else {
        // Secure server-side check with fallback
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const res = await fetch('/api/cbt/check-answer', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json', 
              'Authorization': session?.access_token ? `Bearer ${session.access_token}` : '' 
            },
            body: JSON.stringify({ questionId: currentQ.id, selectedAnswer: option })
          });
          if (res.ok) {
            const result = await res.json();
            if (result.success) {
              isCorrect = result.isCorrect;
              actualCorrectAnswer = result.correctAnswer;
              currentQ.correct_answer = actualCorrectAnswer; // mutate for immediate UI use
              if (result.explanation) {
                currentQ.explanation = result.explanation;
              }
            } else {
              isCorrect = checkIsCorrect(option, currentQ);
            }
          } else {
            isCorrect = checkIsCorrect(option, currentQ);
          }
        } catch {
          isCorrect = checkIsCorrect(option, currentQ);
        }
      }
    } catch {
      isCorrect = checkIsCorrect(option, currentQ);
    }
    
    setCorrectAnswersMap(prev => ({ ...prev, [currentQ.id]: isCorrect }));
    if (isCorrect) setScore(s => s + 1);

    // Trigger rapid-fire 3-second countdown when Rapid Fire mode is active
    if (state?.learningStyle === 'rapid' && !rapidAutoPaused) {
      setRapidCountdown(3);
    }

    // Save answer to DB (optimistic local save, authoritative final score will be recalculated on submit anyway)
    if (sessionId && isUUID(sessionId)) {
      try {
        await supabase.from('session_answers').insert({
          user_id: profile?.id || null,
          practice_session_id: sessionId,
          question_id: currentQ.id,
          selected_answer: option,
          is_correct: isCorrect,
          time_spent_seconds: timeSpent
        });
      } catch {
        // Silent fail for guest mode or duplicate optimistic click
      }
    }
    
    triggerAIExplanation(isCorrect, option);
  };

  const triggerAIExplanation = async (isCorrect: boolean | null, optChosen: string) => {
    const q = currentQ;
    if (!q) return;

    // 1. Token Saver: Check existing explanation or database/local cache first!
    const existing = getNormalizedExplanation(q);
    if (existing && !isGenericOrLazyExplanation(existing)) {
      setAiExplanation(existing);
      return;
    }

    const correctAns = getNormalizedCorrectAnswer(q);

    setIsGeneratingAi(true);
    try {
      const explanation = await ExplanationCacheService.getExplanation({
        questionId: q.id,
        questionText: cleanQuestionText(q.question_text || q.question),
        correctAnswer: correctAns,
        selectedAnswer: optChosen,
        existingExplanation: existing || undefined,
        options: q.options,
        subjectName: state?.subjectName || state?.subject
      });
      setAiExplanation(explanation);
      q.explanation = explanation;
    } catch (err) {
      const fallback = correctAns 
        ? `Option **${correctAns}** is the correct answer according to the UTME syllabus.`
        : `This option is verified according to the UTME syllabus.`;
      setAiExplanation(fallback);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // JAMB 8-Key Physical Layout Shortcuts (A, B, C, D for options, P for prev, N for next, S for finish)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable)) {
        return;
      }

      const key = e.key.toUpperCase();
      if (!currentQ) return;

      const opts = getNormalizedOptions(currentQ);

      if (['A', 'B', 'C', 'D'].includes(key)) {
        const idx = key.charCodeAt(0) - 65;
        if (opts[idx] && !answersMap[currentQ.id] && !isPaused) {
          handleSelect(opts[idx]);
        }
      } else if (key === 'N' || e.key === 'ArrowRight') {
        handleNext(false);
      } else if (key === 'P' || e.key === 'ArrowLeft') {
        handlePrev();
      } else if (key === 'S') {
        e.preventDefault();
        handleNext(true); // submit / finish practice
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentQ, answersMap, isPaused, handleNext, handlePrev]);

  const handleAIAction = async (action: 'simpler' | 'another' | 'similar') => {
    const q = currentQ;
    if (!q) return;

    const subjectLabel = state?.subjectName || state?.subject || q.subject_name || (q as any)?.subjects?.name || 'UTME';
    const rawQuestionText = cleanQuestionText(q.question_text || q.question || '');
    const correctAns = getNormalizedCorrectAnswer(q);
    const optionsSummary = getNormalizedOptions(q)
      .map((o, idx) => `${String.fromCharCode(65 + idx)}) ${cleanOptionText(o)}`)
      .join('\n');

    if (action === 'similar') {
      setIsGeneratingSimilar(true);
      try {
        const prompt = `Create ONE brand-new authentic Nigerian JAMB/UTME multiple-choice practice question (${subjectLabel}) testing the EXACT SAME topic, rule, or skill as the reference question below—using new values, a fresh scenario, or different wording (never copy the original question verbatim).

Reference Question:
${rawQuestionText}
${optionsSummary ? `Reference Options:\n${optionsSummary}` : ''}

REQUIREMENTS:
- Standard Nigerian SS3 / JAMB UTME syllabus difficulty (no university calculus or filler).
- Return ONLY a valid JSON object matching this exact schema:
{
  "question": "Clear JAMB-style question text",
  "options": ["A) First option", "B) Second option", "C) Third option", "D) Fourth option"],
  "correct_answer": "A",
  "explanation": "Concise 1-2 sentence explanation showing how to arrive at the answer."
}`;

        const content = await callGroqAPI(
          [
            {
              role: 'system',
              content: 'You are a Nigerian JAMB UTME exam question writer. Output ONLY valid JSON for one multiple-choice question with keys: question, options, correct_answer, explanation.'
            },
            { role: 'user', content: prompt }
          ],
          { requireLiveAi: true, temperature: 0.7 }
        );

        const parsed = safeParseAIJSON<any>(content);
        const questionStr = String(parsed?.question || parsed?.question_text || '').trim();
        let parsedOptions: string[] = [];
        if (Array.isArray(parsed?.options)) {
          parsedOptions = parsed.options.map((opt: any, idx: number) => {
            const text = cleanOptionText(typeof opt === 'string' ? opt : String(opt?.text || opt?.value || opt || ''));
            return `${String.fromCharCode(65 + idx)}) ${text}`;
          }).filter(Boolean);
        } else if (parsed?.options && typeof parsed.options === 'object') {
          parsedOptions = ['A', 'B', 'C', 'D']
            .map(letter => {
              const val = parsed.options[letter] ?? parsed.options[letter.toLowerCase()];
              return val ? `${letter}) ${cleanOptionText(String(val))}` : '';
            })
            .filter(Boolean);
        }

        const rawLetter = String(parsed?.correct_answer || 'A').trim().toUpperCase();
        const correctLetterMatch = rawLetter.match(/[A-D]/);
        const correctLetter = correctLetterMatch ? correctLetterMatch[0] : 'A';
        const expStr = String(parsed?.explanation || `Option ${correctLetter} is correct.`).trim();

        if (!questionStr || parsedOptions.length < 2) {
          throw new Error('The AI response did not include a complete question with options.');
        }

        setSimilarQuestion({
          question: questionStr,
          options: parsedOptions,
          correct_answer: correctLetter,
          explanation: expStr
        });
        toast.success('Similar practice question ready!');
      } catch (err: any) {
        toast.error(err?.message || 'Could not generate a similar question. Please try again.');
      } finally {
        setIsGeneratingSimilar(false);
      }
      return;
    }

    setIsGeneratingAi(true);
    try {
      const systemContent =
        'You are an expert Nigerian JAMB UTME academic tutor. Answer ONLY the requested explanation directly and clearly in plain academic Markdown. Do NOT include admission tables, study plans, or emojis.';
      let prompt = '';
      if (action === 'simpler') {
        prompt = `Explain this Nigerian JAMB UTME (${subjectLabel}) question simply using everyday language or an analogy (max 3 concise sentences, no heavy jargon).
Question: "${rawQuestionText}"
Correct Answer: "${correctAns}"`;
      } else {
        prompt = `Provide an alternative angle, exam shortcut, or step-by-step solving trick for this Nigerian JAMB UTME (${subjectLabel}) question (max 4 sentences, concise and direct).
Question: "${rawQuestionText}"
Correct Answer: "${correctAns}"`;
      }

      const content = await callGroqAPI(
        [
          { role: 'system', content: systemContent },
          { role: 'user', content: prompt }
        ],
        { requireLiveAi: true, temperature: 0.6 }
      );
      const cleanContent = content ? stripThinkTags(content).replace(/^\s*\**Problem Recap\**\s*:?/i, '').trim() : '';
      const finalExp = cleanContent || 'Could not generate explanation.';
      setAiExplanation(finalExp);

      if (action === 'simpler' && q?.id && (!q.explanation || q.explanation.length < 5)) {
        q.explanation = finalExp;
        supabase
          .from('questions')
          .update({ explanation: finalExp })
          .eq('id', q.id)
          .then(() => {}, () => {});
      }
    } catch (err: any) {
      toast.error(err?.message || 'AI request failed. Please verify your Groq API key.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const toggleBookmark = async () => {
    if (!currentQ) return;
    const isBookmarked = bookmarks[currentQ.id];
    
    setBookmarks(prev => ({ ...prev, [currentQ.id]: !isBookmarked }));
    
    if (!isBookmarked && profile) {
      await supabase.from('bookmarks').insert({
        user_id: profile.id,
        question_id: currentQ.id,
        note: notes[currentQ.id] || ''
      });
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-background flex items-center justify-center font-display text-xl animate-pulse">Initializing Session...</div>;
  }

  if (questions.length === 0) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <h2 className="text-2xl font-bold mb-4 font-display">No Questions Found</h2>
        <p className="text-muted-foreground mb-8 text-center max-w-md">No questions are currently available for this topic or selection.</p>
        <Button onClick={() => navigate('/practice')}>Return to Practice Setup</Button>
      </div>
    );
  }

  const q = currentQ;
  const activeSubject = state?.subjectName || state?.subject || q?.subject_name || (q as any)?.subjects?.name || '';
  const answeredCount = Object.keys(answersMap).length;

  const handleTakeSnapshot = async () => {
    setIsCapturingSnapshot(true);
    try {
      const firstQ = questions[0];
      const selectedSubject = state?.subjectName || firstQ?.subject_name || 'UTME Practice';
      const selectedYear = firstQ?.year || 'All Years';

      const snap = await CbtSnapshotService.captureSnapshot({
        examMode: (state?.mode as any) || 'subject',
        sessionTitle: `Practice: ${selectedSubject} (${selectedYear})`,
        questions,
        answers: answersMap,
        currentQuestionIdx: currentIndex,
        timeLeftSeconds: timeRemaining || 3600,
        totalTimeSeconds: 3600,
        flaggedIndices: [],
        user: {
          id: profile?.id || 'anonymous_student',
          name: profile?.full_name || 'Student',
          email: profile?.email || 'student@scholarsresort.com'
        },
        subjectName: selectedSubject
      });
      toast.success(`Practice Snapshot #${snap.id} captured!`);
    } catch (err: any) {
      toast.error('Snapshot capture error: ' + err.message);
    } finally {
      setIsCapturingSnapshot(false);
    }
  };

  const counterState = PracticeSessionCounter.calculate(
    questions,
    currentIndex,
    answersMap,
    correctAnswersMap
  );

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground flex flex-col select-none">
      <FocusLockOverlay
        isOpen={showFocusLockModal}
        warnings={focusLockWarnings}
        maxWarnings={3}
        isCompromised={isFocusLockCompromised}
        onResume={() => {
          setShowFocusLockModal(false);
          if (isFocusLockCompromised) {
            navigate('/dashboard');
          }
        }}
      />
      {/* Compact 3-Zone Responsive Header — Fits iPhone 375px portrait, landscape, tablet & desktop cleanly */}
      <header className="sticky top-0 z-30 h-13 sm:h-15 border-b border-border bg-card/95 backdrop-blur-md flex items-center justify-between px-3 sm:px-6 shadow-xs gap-2 shrink-0">
        <div className="font-display font-bold flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowNavDrawer(true)}
            className="min-h-[40px] px-2.5 text-xs font-bold text-primary hover:bg-primary/10 flex items-center gap-1.5 border border-primary/20 rounded-xl shrink-0 tabular-nums"
          >
            <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Q{counterState.currentQuestionNumber}/{counterState.totalActiveQuestions}</span>
          </Button>
          <span className="hidden sm:inline-flex text-primary font-bold text-xs bg-primary/10 px-2 py-1 rounded-md uppercase tracking-wider truncate max-w-[140px]">
            {state?.learningStyle || 'Standard'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 tabular-nums">
            <span className="hidden xs:inline">Score:</span>
            <span>{counterState.correctCount}/{counterState.totalActiveQuestions}</span>
          </div>

          {(state?.isTimeManagementMode || state?.mode === 'speed') && (
            <div className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-mono font-bold text-xs sm:text-sm tabular-nums ${
              (timeRemaining || 0) <= 60 && state?.mode === 'speed' ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30 animate-pulse' : 
              (timeRemaining || 0) <= 10 && state?.isTimeManagementMode ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30 animate-pulse' : 'bg-muted border-border'
            }`}>
              <Clock className="w-3.5 h-3.5" aria-hidden="true" /> 
              {state?.mode === 'speed' ? `${Math.floor((timeRemaining || 0) / 60).toString().padStart(2, '0')}:${((timeRemaining || 0) % 60).toString().padStart(2, '0')}` : `00:${(timeRemaining ?? 0).toString().padStart(2, '0')}`}
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsPaused(!isPaused)}
            className="min-h-[40px] min-w-[40px] px-2.5 text-xs rounded-xl"
            aria-label={isPaused ? 'Resume practice' : 'Pause practice'}
          >
            {isPaused ? <PlayCircle className="w-4 h-4 sm:mr-1" /> : <PauseCircle className="w-4 h-4 sm:mr-1" />}
            <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setShowExitConfirm(true)}
            title="Exit Session"
            aria-label="Exit Session"
            className="text-muted-foreground hover:text-rose-500 min-h-[40px] min-w-[40px] rounded-xl"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
      </header>

      {/* Real-time Session Progress Bar */}
      <div className="w-full bg-muted/60 h-1 relative overflow-hidden shrink-0">
        <div 
          className="h-full bg-gradient-to-r from-primary via-emerald-500 to-teal-400 transition-all duration-300 ease-out" 
          style={{ width: `${counterState.progressPercentage}%` }}
        />
      </div>

      {/* Exit Confirmation Modal */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 max-w-md w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 mb-4 text-amber-500">
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold font-display text-foreground">Cancel Practice Session?</h3>
                <p className="text-xs text-muted-foreground">Are you sure you want to exit?</p>
              </div>
            </div>

            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              You have answered <span className="font-bold text-foreground">{answeredCount}</span> of <span className="font-bold text-foreground">{questions.length}</span> questions. You can save your progress and see current corrections, or resume where you left off.
            </p>

            <div className="flex flex-col gap-2.5">
              <Button 
                onClick={() => setShowExitConfirm(false)}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold min-h-[44px] rounded-xl"
              >
                <PlayCircle className="w-4 h-4 mr-2" /> Resume Practice
              </Button>

              {answeredCount > 0 && (
                <Button 
                  variant="outline"
                  onClick={() => {
                    setShowExitConfirm(false);
                    handleNext(true); // force finish & save
                  }}
                  className="w-full border-border hover:bg-muted font-medium min-h-[44px] rounded-xl"
                >
                  <Save className="w-4 h-4 mr-2 text-emerald-500" /> Save Progress & View Results
                </Button>
              )}

              <Button 
                variant="ghost"
                onClick={async () => {
                  setShowExitConfirm(false);
                  sessionStorage.removeItem('practice_session_state');
                  await abandonCurrentExam(sessionId || undefined, false);
                  navigate('/practice');
                }}
                className="w-full text-rose-500 hover:bg-rose-500/10 hover:text-rose-600 font-medium min-h-[44px] rounded-xl"
              >
                <LogOut className="w-4 h-4 mr-2" /> Discard & Exit to Practice Hub
              </Button>
            </div>
          </div>
        </div>
      )}

      {isPaused && (
        <div className="fixed inset-0 z-50 bg-background/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <PauseCircle className="w-16 h-16 sm:w-20 sm:h-20 text-primary mb-5 animate-pulse" />
          <h2 className="text-2xl sm:text-3xl font-display font-bold mb-2">Session Paused</h2>
          <p className="text-sm sm:text-base text-muted-foreground mb-7">Your progress is safely saved locally.</p>
          <Button size="lg" className="min-h-[48px] px-8 text-base shadow-premium rounded-xl" onClick={() => setIsPaused(false)}>
            Resume Practice <PlayCircle className="w-5 h-5 ml-2" />
          </Button>
        </div>
      )}

      <main className="flex-1 p-2.5 sm:p-5 md:p-8 max-w-4xl mx-auto w-full flex flex-col relative z-10 min-w-0">
        <Card 
          {...swipeHandlers}
          className="flex-1 mb-3 border-border shadow-sm bg-card transition-all duration-300 touch-pan-y min-w-0"
        >
          <CardContent className="p-3.5 sm:p-6 md:p-8">
            <div className="flex flex-wrap justify-between items-center mb-4 sm:mb-6 pb-3 border-b border-border/40 gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-md bg-primary/10 text-primary font-bold text-xs border border-primary/20 tabular-nums">
                  Q {currentIndex + 1} / {questions.length}
                </span>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 tabular-nums">
                  {state?.mode === 'speed' && timeRemaining !== null ? (
                    <span className="text-amber-600 dark:text-amber-400 font-mono font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      Sprint: {Math.floor(timeRemaining / 60)}m {timeRemaining % 60}s
                    </span>
                  ) : state?.isTimeManagementMode && timeRemaining !== null ? (
                    <span className="text-amber-600 dark:text-amber-400 font-mono font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {Math.floor(timeRemaining / 60)}m {timeRemaining % 60}s left
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      Study ({timeSpent}s)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleTakeSnapshot}
                  disabled={isCapturingSnapshot}
                  className="min-h-[40px] px-2 text-xs font-semibold gap-1 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10"
                  title="Save question snapshot"
                  aria-label="Save question snapshot"
                >
                  <Camera className={`w-3.5 h-3.5 ${isCapturingSnapshot ? 'animate-spin' : ''}`} />
                  <span className="hidden md:inline">Snapshot</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFlagged(prev => ({ ...prev, [currentIndex]: !prev[currentIndex] }))}
                  className={flagged[currentIndex] ? "text-purple-600 dark:text-purple-400 min-h-[40px] px-2 text-xs font-bold gap-1 bg-purple-500/10" : "text-muted-foreground hover:text-purple-600 min-h-[40px] px-2 text-xs font-semibold gap-1"}
                  title="Flag for review"
                >
                  <Flag className={`w-3.5 h-3.5 ${flagged[currentIndex] ? "fill-purple-600 text-purple-600" : ""}`} />
                  <span className="hidden sm:inline">{flagged[currentIndex] ? 'Flagged' : 'Flag'}</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowQuestionReportModal(true)}
                  className="text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 min-h-[40px] px-2 text-xs font-semibold gap-1"
                  title="Report question error directly to admin"
                  aria-label="Report question error"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Report</span>
                </Button>

                <Button variant="ghost" size="sm" onClick={toggleBookmark} aria-label="Bookmark question" className={bookmarks[q.id] ? "text-primary min-h-[40px] min-w-[40px] p-0" : "text-muted-foreground min-h-[40px] min-w-[40px] p-0"}>
                  {bookmarks[q.id] ? <Bookmark className="w-4 h-4 fill-primary" /> : <BookmarkPlus className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            <motion.div
              key={currentIndex}
              initial={{ opacity: 0, x: swipeDirection === 'left' ? 16 : swipeDirection === 'right' ? -16 : 0 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <div className="cbt-question-content text-base sm:text-lg md:text-xl mb-8 leading-relaxed font-medium space-y-4">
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
                  <MathText text={cleanQuestionText(q.question_text || q.question)} subject={activeSubject} />
                </div>

                {q.image_url && (
                  <div className="my-5 w-full max-w-full flex justify-center items-center overflow-hidden clear-both isolate question-figure">
                    <div className="relative inline-block max-w-full rounded-xl border border-border/80 shadow-xs bg-white dark:bg-card p-2 md:p-3 overflow-hidden">
                      <img 
                        src={q.image_url} 
                        alt="Question diagram or visual figure" 
                        loading="eager"
                        className="max-w-full h-auto max-h-72 sm:max-h-80 md:max-h-96 object-contain block rounded-lg select-none" 
                        style={{ maxWidth: '100%', height: 'auto' }}
                      />
                    </div>
                  </div>
                )}
              </div>
              
              <div className="space-y-3 md:space-y-4">
                {isAnswered && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`p-3 sm:p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold shadow-xs ${
                      correctAnswersMap[q.id]
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {correctAnswersMap[q.id] ? (
                        <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                      )}
                      <span className="break-words">
                        {correctAnswersMap[q.id]
                          ? 'Correct Answer! Outstanding job.'
                          : `Incorrect — You selected ${cleanOptionText(selectedAns || '')}, correct answer is Option ${getNormalizedCorrectAnswer(q) || 'verified in syllabus'}.`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {state?.learningStyle === 'rapid' && rapidCountdown !== null && !rapidAutoPaused && (
                        <button
                          type="button"
                          onClick={() => {
                            setRapidAutoPaused(true);
                            setRapidCountdown(null);
                          }}
                          className="text-[11px] px-2.5 py-1 rounded-md bg-primary text-primary-foreground font-bold hover:bg-primary/90 tabular-nums"
                        >
                          Next in {rapidCountdown}s · Pause
                        </button>
                      )}
                      <span className="text-[10px] uppercase font-mono px-2.5 py-1 rounded-md bg-background/80 border border-current shrink-0">
                        {correctAnswersMap[q.id] ? '+1 Score' : 'Missed'}
                      </span>
                    </div>
                  </motion.div>
                )}

                {getNormalizedOptions(q).map((opt: string, i: number) => {
                  let btnClass = "border-border hover:bg-muted";
                  let Icon = null;
                  let OptionTag = null;
                  const isEliminated = (eliminatedOptions[q.id] || []).includes(opt);
                  const optionLetter = String.fromCharCode(65 + i);
                  
                  if (isAnswered) {
                    const isCorrectOpt = checkIsCorrect(opt, q) || checkIsCorrect(optionLetter, q);
                    if (isCorrectOpt) {
                      btnClass = "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold ring-1 ring-emerald-500/40";
                      Icon = <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />;
                      OptionTag = (
                        <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          ✓ Correct
                        </span>
                      );
                    } else if (opt === selectedAns) {
                      btnClass = "bg-rose-500/10 border-rose-500 text-rose-700 dark:text-rose-300 font-semibold ring-1 ring-rose-500/40";
                      Icon = <XCircle className="w-5 h-5 text-rose-500 shrink-0" />;
                      OptionTag = (
                        <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1">
                          ✗ Yours
                        </span>
                      );
                    } else {
                      btnClass = "opacity-60 border-border bg-muted/20";
                    }
                  } else if (selectedAns === opt) {
                     btnClass = "border-primary bg-primary/5 text-primary";
                  } else if (isEliminated) {
                    btnClass = "border-dashed border-slate-700/40 opacity-40 bg-slate-100/5 dark:bg-slate-900/5";
                  }

                  return (
                    <div key={i} className="flex items-stretch gap-2 w-full min-w-0">
                      <Button 
                        variant="outline"
                        aria-pressed={selectedAns === opt}
                        className={`flex-1 min-w-0 justify-start h-auto min-h-[48px] py-2.5 sm:py-3 px-3 sm:px-4 text-left whitespace-normal text-sm sm:text-base font-normal transition-all rounded-xl gap-2 ${btnClass}`}
                        onClick={() => !isEliminated && handleSelect(opt)}
                        disabled={isAnswered || isPaused}
                      >
                        <span className="font-bold shrink-0 w-6 text-muted-foreground">
                          {optionLetter}.
                        </span>
                        <span className={`flex-1 ${isEliminated ? 'line-through opacity-55' : ''}`}>
                          <MathText text={cleanOptionText(opt)} subject={activeSubject} />
                        </span>
                        {OptionTag}
                        {Icon}
                      </Button>
                      
                      {!isAnswered && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleEliminated(q.id, opt);
                          }}
                          aria-pressed={isEliminated}
                          aria-label={isEliminated ? `Restore option ${optionLetter}` : `Cross out option ${optionLetter}`}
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
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Tutor & Curriculum Explanation Area (Automatically shown on answer) */}
              {isAnswered && (() => {
                const dbExp = getNormalizedExplanation(q);
                const displayExp = aiExplanation || dbExp;
                const correctAns = getNormalizedCorrectAnswer(q);
                const isFromDb = !!dbExp;

                return (
                  <div className="mt-8 pt-6 border-t border-border animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-purple-500" />
                        <h3 className="font-bold text-base md:text-lg font-display">Tutor Explanation</h3>
                      </div>
                      {isFromDb ? (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Verified Database Solution
                        </span>
                      ) : (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-500 border border-purple-500/20 font-semibold flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> Dynamic AI Tutor
                        </span>
                      )}
                    </div>
                    
                    <div className="bg-purple-500/5 border border-purple-500/20 rounded-xl p-4 md:p-5 mb-4 text-foreground leading-relaxed text-sm md:text-base space-y-4">
                      {isGeneratingAi ? (
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 border-2 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
                          <span className="animate-pulse text-xs text-muted-foreground">AI Tutor is analyzing curriculum breakdown...</span>
                        </div>
                      ) : displayExp ? (
                        <div>
                          <MathText text={displayExp} />
                        </div>
                      ) : (
                        <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-600 dark:text-amber-400 text-xs sm:text-sm flex items-start gap-2.5">
                          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                          <div>
                            <p className="font-semibold mb-0.5">Curriculum Solution Notice</p>
                            <p className="text-muted-foreground">
                              {correctAns ? `Verified Correct Answer: Option ${correctAns}.` : 'Verified Correct Answer is confirmed in the UTME syllabus.'} Click any tutor action below for a detailed breakdown.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Option-by-Option Reasoning Breakdown */}
                      {!isGeneratingAi && q.options && q.options.length > 0 && (
                        <div className="pt-3 border-t border-purple-500/20 space-y-2">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5" /> Option-by-Option Analysis & Reasoning
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {q.options.map((optItem: string, optIdx: number) => {
                              const letter = String.fromCharCode(65 + optIdx);
                              const isCorrectThis = checkIsCorrect(optItem, q) || checkIsCorrect(letter, q);
                              return (
                                <div
                                  key={optIdx}
                                  className={`p-2.5 rounded-lg border flex flex-col justify-between gap-1.5 ${
                                    isCorrectThis
                                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
                                      : 'bg-muted/40 border-border text-muted-foreground'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 font-bold">
                                    <span className="flex items-center gap-1.5">
                                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono ${
                                        isCorrectThis ? 'bg-emerald-500 text-white' : 'bg-muted-foreground/20 text-muted-foreground'
                                      }`}>
                                        {letter}
                                      </span>
                                      <span className="truncate max-w-[120px]">{cleanOptionText(optItem)}</span>
                                    </span>
                                    <span className={`text-[9px] uppercase font-mono px-1.5 py-0.5 rounded ${
                                      isCorrectThis ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300' : 'bg-muted text-muted-foreground'
                                    }`}>
                                      {isCorrectThis ? 'Valid Choice' : 'Distractor'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] leading-tight opacity-90">
                                    {isCorrectThis
                                      ? `Option ${letter} is the correct response as required by the syllabus specifications.`
                                      : `Option ${letter} is incorrect for this question construct.`}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {!isGeneratingAi && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" className="rounded-full text-xs h-8" onClick={() => handleAIAction('another')}>
                          <RotateCcw className="w-3 h-3 mr-1" /> Explain another way
                        </Button>
                        <Button variant="outline" size="sm" className="rounded-full text-xs h-8" onClick={() => handleAIAction('simpler')}>
                          <MessageSquare className="w-3 h-3 mr-1" /> Simpler explanation
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isGeneratingSimilar}
                          className="rounded-full text-xs h-8 border-purple-500/40 text-purple-600 dark:text-purple-300 hover:bg-purple-500/10"
                          onClick={() => handleAIAction('similar')}
                        >
                          <Sparkles className={`w-3 h-3 mr-1 ${isGeneratingSimilar ? 'animate-spin' : ''}`} />
                          {isGeneratingSimilar ? 'Generating similar...' : 'Generate similar question'}
                        </Button>
                      </div>
                    )}

                    {(isGeneratingSimilar || similarQuestion) && (
                      <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-3 animate-in fade-in duration-300">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" /> AI Similar Practice Drill
                          </span>
                          <div className="flex items-center gap-1.5">
                            {similarQuestion && !isGeneratingSimilar && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleAIAction('similar')}
                                className="h-7 px-2 text-[11px] text-indigo-600 dark:text-indigo-300"
                              >
                                <RotateCcw className="w-3 h-3 mr-1" /> Another
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setSimilarQuestion(null)}
                              aria-label="Close similar question"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            >
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {isGeneratingSimilar ? (
                          <div className="flex items-center gap-2.5 py-2 text-xs text-muted-foreground">
                            <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
                            <span>Writing a fresh JAMB question on this same concept...</span>
                          </div>
                        ) : similarQuestion && (
                          <div className="space-y-3">
                            <div className="text-sm sm:text-base font-medium text-foreground">
                              <MathText text={similarQuestion.question} subject={activeSubject} />
                            </div>
                            <div className="space-y-2">
                              {similarQuestion.options.map((simOpt, idx) => {
                                const simLetter = String.fromCharCode(65 + idx);
                                const isPicked = similarQuestion.selectedOption === simLetter;
                                const isSimAnswered = Boolean(similarQuestion.selectedOption);
                                const isRight = simLetter === similarQuestion.correct_answer;

                                let simCls = 'border-border bg-background/70 hover:bg-muted/70 text-foreground';
                                if (isSimAnswered) {
                                  if (isRight) {
                                    simCls = 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold';
                                  } else if (isPicked) {
                                    simCls = 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200';
                                  } else {
                                    simCls = 'border-border/60 opacity-60';
                                  }
                                }

                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    disabled={isSimAnswered}
                                    onClick={() =>
                                      setSimilarQuestion(prev => (prev ? { ...prev, selectedOption: simLetter } : prev))
                                    }
                                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs sm:text-sm transition-colors flex items-start gap-2 ${simCls}`}
                                  >
                                    <span className="font-bold shrink-0">{simLetter}.</span>
                                    <span className="flex-1">
                                      <MathText text={cleanOptionText(simOpt)} subject={activeSubject} />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {similarQuestion.selectedOption && (
                              <div className="p-3 rounded-lg bg-background/80 border border-border text-xs sm:text-sm space-y-1">
                                <p className={`font-bold ${
                                  similarQuestion.selectedOption === similarQuestion.correct_answer
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}>
                                  {similarQuestion.selectedOption === similarQuestion.correct_answer
                                    ? `Correct! Option ${similarQuestion.correct_answer} is right.`
                                    : `Not quite — Correct answer is Option ${similarQuestion.correct_answer}.`}
                                </p>
                                <div className="text-muted-foreground">
                                  <MathText text={similarQuestion.explanation} subject={activeSubject} />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </motion.div>
          </CardContent>
        </Card>

        {/* Practice Navigation Controls — Compact docked bar for mobile portrait/landscape, tablet & desktop */}
      </main>
      <div className="sticky bottom-0 z-30 bg-card/95 backdrop-blur-md border-t border-border px-3 sm:px-6 py-2 pb-safe mt-auto shrink-0">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <Button 
            variant="outline" 
            onClick={handlePrev} 
            disabled={currentIndex === 0}
            className="flex-1 sm:flex-none sm:px-5 min-h-[44px] text-xs sm:text-sm font-semibold rounded-xl active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4 mr-1" /> Prev
          </Button>

          <Button 
            variant="outline" 
            onClick={() => setShowNavDrawer(true)}
            className="min-h-[44px] px-3 sm:px-4 text-xs sm:text-sm font-bold text-primary border-primary/30 hover:bg-primary/10 rounded-xl gap-1.5 active:scale-95 transition-all"
          >
            <Grid3X3 className="w-4 h-4" />
            <span className="hidden sm:inline">Question Grid</span>
            <span className="sm:hidden">Grid</span>
          </Button>

          <Button 
            size="lg" 
            className="flex-1 sm:flex-none sm:px-6 min-h-[44px] text-xs sm:text-sm shadow-md font-bold rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 transition-all cursor-pointer select-none flex items-center justify-center gap-1" 
            onClick={() => handleNext(false)}
          >
            {currentIndex < questions.length - 1 ? 'Next' : 'Finish'} 
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Persistent Accessible Navigation Drawer for Practice Mode */}
      <CBTNavigationDrawer
        isOpen={showNavDrawer}
        onClose={() => setShowNavDrawer(false)}
        questions={questions}
        currentIdx={currentIndex}
        onSelectQuestion={(idx) => {
          setCurrentIndex(idx);
          setAiExplanation(null);
          setSimilarQuestion(null);
        }}
        answers={answersMap}
        flagged={flagged}
        onToggleFlag={(idx) => setFlagged(prev => ({ ...prev, [idx]: !prev[idx] }))}
        visited={visited}
        isPracticeMode={true}
        correctAnswersMap={correctAnswersMap}
      />

      {/* Question Issue Reporter Modal */}
      <QuestionReportModal
        isOpen={showQuestionReportModal}
        onClose={() => setShowQuestionReportModal(false)}
        question={questions[currentIndex]}
        questionIndex={currentIndex}
        subjectName={questions[currentIndex]?.subject_name}
        year={questions[currentIndex]?.year}
      />
    </div>
  );
};

export default PracticeSession;
