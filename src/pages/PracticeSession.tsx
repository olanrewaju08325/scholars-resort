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
import { callGroqAPI, stripThinkTags } from '@/services/aiService';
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
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  const currentQ = questions[currentIndex];
  const selectedAns = currentQ ? answersMap[currentQ.id] || null : null;
  const isAnswered = !!selectedAns;

  // Synchronize explanation state when navigating questions
  useEffect(() => {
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
    if (currentIndex < questions.length - 1 && !forceFinish) {
      setSwipeDirection('left');

      setCurrentIndex(c => c + 1);
      setAiExplanation(null);
      setTimeSpent(0);
      if (state?.isTimeManagementMode) setTimeRemaining(40);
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
    if (currentIndex > 0) {
      setSwipeDirection('right');
      setCurrentIndex(c => c - 1);
      setAiExplanation(null);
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


      if (state.isTimeManagementMode) {
        setTimeRemaining(40); // 40 seconds per question
      } else if (state.mode === 'speed') {
        setTimeRemaining(600); // 10 minutes global timer
      }

    };

    initPractice();
  }, [state, profile, navigate]);

  // Timer Effect
  useEffect(() => {
    if (loading || isPaused || isAnswered || questions.length === 0) return;

    timerRef.current = setInterval(() => {
      setTimeSpent(prev => prev + 1);
      setTotalTime(prev => prev + 1);
      

      if ((state?.isTimeManagementMode || state?.mode === 'speed') && timeRemaining !== null) {
        setTimeRemaining(prev => {
          if (prev && prev <= 1) {
            if (state?.mode === 'speed') {
               // Global time up! Force submission
               handleNext(true); // force finish
            } else {
               handleTimeUp();
            }
            return 0;
          }
          return prev ? prev - 1 : 0;
        });
      }

    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loading, isPaused, isAnswered, timeRemaining, state?.isTimeManagementMode]);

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

  const handleTimeUp = () => {
    if (!currentQ || answersMap[currentQ.id]) return;
    setAnswersMap(prev => ({ ...prev, [currentQ.id]: '__TIME_UP__' }));
    setCorrectAnswersMap(prev => ({ ...prev, [currentQ.id]: false }));
    triggerAIExplanation(false, '__TIME_UP__');
  };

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

      const opts: any[] = Array.isArray(currentQ.options) && currentQ.options.length > 0 
        ? currentQ.options 
        : [currentQ.option_a, currentQ.option_b, currentQ.option_c, currentQ.option_d].filter(Boolean);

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

  const handleAIAction = async (action: string) => {
    setIsGeneratingAi(true);
    try {
      const q = currentQ;
      const correctAns = getNormalizedCorrectAnswer(q);
      let prompt = "";
      if (action === 'simpler') {
        prompt = `Explain this Nigerian JAMB UTME question simply and intuitively using a relatable everyday analogy (under 3 sentences, no heavy math or calculus): "${q.question_text || q.question}". Correct Answer: "${correctAns}". Do not write "*Problem Recap**" or intro filler.`;
      } else if (action === 'another') {
        prompt = `Provide a fast 60-second shortcut, exam tip, or alternative method to solve this Nigerian JAMB question without complex calculus: "${q.question_text || q.question}". Correct Answer: "${correctAns}". Keep it concise and direct.`;
      } else if (action === 'similar') {
        toast.success("Generating a practice problem...");
        prompt = `Generate ONE similar, authentic JAMB UTME multiple-choice practice question based on the topic of: "${q.question_text || q.question}".
REQUIREMENTS:
- Standard Nigerian Senior Secondary School (SS3) UTME level (NO advanced university calculus or derivatives).
- Strictly NO conversational preambles (no "*Problem Recap**" or greeting).
- Format:
**Question:** ...
A) ...
B) ...
C) ...
D) ...
**Correct Answer:** [Letter]
**Quick Explanation:** [1-2 sentences]`;
      }
      
      const content = await callGroqAPI([{ role: 'user', content: prompt }]);
      const cleanContent = content ? stripThinkTags(content).replace(/^\s*\**Problem Recap\**\s*:?/i, '').trim() : '';
      const finalExp = cleanContent || 'Could not generate explanation.';
      setAiExplanation(finalExp);

      // If original explanation was blank and we got a simpler breakdown, save it
      if (action === 'simpler' && q?.id && (!q.explanation || q.explanation.length < 5)) {
        q.explanation = finalExp;
        supabase
          .from('questions')
          .update({ explanation: finalExp })
          .eq('id', q.id)
          .then(() => {}, () => {});
      }
    } catch (err) {
      toast.error('AI request failed.');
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
    <div className="min-h-screen bg-background text-foreground flex flex-col select-none">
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
      <header className="h-16 border-b border-border bg-card flex items-center justify-between px-3 md:px-8 shadow-sm relative z-20 gap-2">
        <div className="font-display font-bold md:text-lg flex items-center gap-2 md:gap-3">
          <span className="hidden md:inline">Practice Mode</span>
          <span className="text-primary font-bold text-xs md:text-sm bg-primary/10 px-2 py-1 rounded-md uppercase tracking-wider">
            {state?.learningStyle || 'Standard'}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowNavDrawer(true)}
            className="h-8 px-2 text-xs font-bold text-primary hover:bg-primary/10 flex items-center gap-1 border border-primary/20 rounded-lg"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Q{counterState.currentQuestionNumber}/{counterState.totalActiveQuestions}</span>
          </Button>
          <div className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <span>Score:</span>
            <span>{counterState.correctCount}/{counterState.totalActiveQuestions}</span>
          </div>
          <div className="hidden lg:flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <span>Answered:</span>
            <span>{counterState.answeredCount}/{counterState.totalActiveQuestions}</span>
          </div>
        </div>
        
        <div className="flex items-center gap-2 md:gap-3">

          {(state?.isTimeManagementMode || state?.mode === 'speed') && (
             <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono font-bold text-xs md:text-sm ${
               (timeRemaining || 0) <= 60 && state?.mode === 'speed' ? 'bg-red-500/10 text-red-500 border-red-500/30 animate-pulse' : 
               (timeRemaining || 0) <= 10 && state?.isTimeManagementMode ? 'bg-red-500/10 text-red-500 border-red-500/30 animate-pulse' : 'bg-muted border-border'
             }`}>
               <Clock className="w-3.5 h-3.5" /> 
               {state?.mode === 'speed' ? `${Math.floor((timeRemaining || 0) / 60).toString().padStart(2, '0')}:${((timeRemaining || 0) % 60).toString().padStart(2, '0')}` : `00:${timeRemaining?.toString().padStart(2, '0')}`}
             </div>
          )}


          <Button
            variant="outline"
            size="sm"
            onClick={handleTakeSnapshot}
            disabled={isCapturingSnapshot}
            className="h-9 text-xs font-semibold gap-1.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/30"
            title="Take snapshot for diagnostics"
          >
            <Camera className={`w-3.5 h-3.5 ${isCapturingSnapshot ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Snapshot</span>
          </Button>
          
          <Button variant="outline" size="sm" onClick={() => setShowNavDrawer(true)} className="hidden sm:flex h-9 text-xs font-semibold gap-1.5">
            <Grid3X3 className="w-3.5 h-3.5 text-primary" /> Navigator
          </Button>

          <Button variant="outline" size="sm" onClick={() => setIsPaused(!isPaused)} className="h-9 text-xs">
            {isPaused ? <PlayCircle className="w-4 h-4 mr-1.5" /> : <PauseCircle className="w-4 h-4 mr-1.5" />}
            <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
          </Button>

          <Button variant="ghost" size="icon" onClick={() => setShowExitConfirm(true)} title="Exit Session" className="text-muted-foreground hover:text-red-500 h-9 w-9">
            <X className="w-5 h-5" />
          </Button>
        </div>
      </header>

      {/* Real-time Session Progress Bar */}
      <div className="w-full bg-muted/60 h-1.5 relative overflow-hidden shrink-0">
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
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-11 rounded-xl"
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
                  className="w-full border-border hover:bg-muted font-medium h-10 rounded-xl"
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
                className="w-full text-rose-500 hover:bg-rose-500/10 hover:text-rose-600 font-medium h-10 rounded-xl"
              >
                <LogOut className="w-4 h-4 mr-2" /> Discard & Exit to Practice Hub
              </Button>
            </div>
          </div>
        </div>
      )}

      {isPaused && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex flex-col items-center justify-center">
          <PauseCircle className="w-20 h-20 text-primary mb-6 animate-pulse" />
          <h2 className="text-3xl font-display font-bold mb-2">Session Paused</h2>
          <p className="text-muted-foreground mb-8">Your progress is safely saved locally.</p>
          <Button size="lg" className="h-14 px-10 text-lg shadow-premium rounded-xl" onClick={() => setIsPaused(false)}>
            Resume Practice <PlayCircle className="w-5 h-5 ml-2" />
          </Button>
        </div>
      )}

      <main className="flex-1 p-3 md:p-8 max-w-4xl mx-auto w-full flex flex-col relative z-10">
        {/* Mobile Swipe Gesture Helper */}
        <div className="mb-2 px-3 py-1.5 bg-muted/30 rounded-xl border border-border/50 text-[11px] text-muted-foreground flex items-center justify-between sm:hidden select-none">
          <span className="flex items-center gap-1 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-primary" /> Swipe ⟵ / ⟶ to switch questions
          </span>
          <button 
            onClick={() => setShowNavDrawer(true)}
            className="text-primary font-bold hover:underline flex items-center gap-0.5"
          >
            Grid ({answeredCount}/{questions.length}) <ChevronRight className="w-3 h-3" />
          </button>
        </div>

        <Card 
          {...swipeHandlers}
          className="flex-1 mb-4 md:mb-6 border-border shadow-sm bg-card transition-all duration-300 touch-pan-y"
        >
          <CardContent className="p-4 sm:p-6 md:p-10">
            <div className="flex justify-between items-center mb-6 pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-primary/10 text-primary font-bold text-xs border border-primary/20">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  {state?.isTimeManagementMode && timeRemaining !== null ? (
                    <span className="text-amber-600 dark:text-amber-400 font-mono font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      Countdown: {Math.floor(timeRemaining / 60)}m {timeRemaining % 60}s
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      Untimed Study ({timeSpent}s)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setShowNavDrawer(true)}
                  className="h-8 px-2 text-xs font-bold text-primary hover:bg-primary/10 gap-1"
                >
                  <Grid3X3 className="w-3.5 h-3.5" /> Jump
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFlagged(prev => ({ ...prev, [currentIndex]: !prev[currentIndex] }))}
                  className={flagged[currentIndex] ? "text-purple-600 dark:text-purple-400 h-8 px-2 text-xs font-bold gap-1 bg-purple-500/10" : "text-muted-foreground hover:text-purple-600 h-8 px-2 text-xs font-semibold gap-1"}
                  title="Flag for review"
                >
                  <Flag className={`w-3.5 h-3.5 ${flagged[currentIndex] ? "fill-purple-600 text-purple-600" : ""}`} />
                  <span className="hidden sm:inline">{flagged[currentIndex] ? 'Flagged' : 'Flag'}</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowQuestionReportModal(true)}
                  className="text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 h-8 px-2 text-xs font-semibold gap-1"
                  title="Report question error directly to admin"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Report</span>
                </Button>

                <Button variant="ghost" size="sm" onClick={toggleBookmark} className={bookmarks[q.id] ? "text-primary h-8 w-8 p-0" : "text-muted-foreground h-8 w-8 p-0"}>
                  {bookmarks[q.id] ? <Bookmark className="w-5 h-5 fill-primary" /> : <BookmarkPlus className="w-5 h-5" />}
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
                    className={`p-3.5 rounded-xl border flex items-center justify-between text-xs sm:text-sm font-bold shadow-xs ${
                      correctAnswersMap[q.id]
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {correctAnswersMap[q.id] ? (
                        <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                      )}
                      <span>
                        {correctAnswersMap[q.id]
                          ? 'Correct Answer! Outstanding job.'
                          : `Incorrect — You selected ${cleanOptionText(selectedAns || '')}, but the correct answer is Option ${getNormalizedCorrectAnswer(q) || 'verified in syllabus'}.`}
                      </span>
                    </div>
                    <span className="text-[10px] uppercase font-mono px-2.5 py-1 rounded-md bg-background/80 border border-current shrink-0">
                      {correctAnswersMap[q.id] ? '+1 Score' : 'Missed'}
                    </span>
                  </motion.div>
                )}

                {q.options.map((opt: string, i: number) => {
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
                          ✓ Correct Choice
                        </span>
                      );
                    } else if (opt === selectedAns) {
                      btnClass = "bg-rose-500/10 border-rose-500 text-rose-700 dark:text-rose-300 font-semibold ring-1 ring-rose-500/40";
                      Icon = <XCircle className="w-5 h-5 text-rose-500 shrink-0" />;
                      OptionTag = (
                        <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1">
                          ✗ Your Choice (Incorrect)
                        </span>
                      );
                    } else {
                      btnClass = "opacity-60 border-border bg-muted/20";
                      OptionTag = (
                        <span className="shrink-0 text-[10px] font-medium uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border/50">
                          Incorrect
                        </span>
                      );
                    }
                  } else if (selectedAns === opt) {
                     btnClass = "border-primary bg-primary/5 text-primary";
                  } else if (isEliminated) {
                    btnClass = "border-dashed border-slate-700/40 opacity-40 bg-slate-100/5 dark:bg-slate-900/5";
                  }

                  return (
                    <div key={i} className="flex items-stretch gap-2 w-full">
                      <Button 
                        variant="outline"
                        aria-pressed={selectedAns === opt}
                        className={`flex-1 justify-start h-auto min-h-[52px] py-3 pl-4 pr-4 text-left whitespace-normal text-sm sm:text-base font-normal transition-all rounded-xl gap-2 ${btnClass}`}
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
                        <Button variant="outline" size="sm" className="rounded-full text-xs h-8" onClick={() => handleAIAction('similar')}>
                          <Sparkles className="w-3 h-3 mr-1" /> Generate similar question
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </motion.div>
          </CardContent>
        </Card>

        {/* Practice Navigation Controls */}
        <div className="sticky bottom-3 z-30 bg-card/95 backdrop-blur-md p-3 rounded-2xl border border-border shadow-xl flex items-center justify-between gap-3 mt-4">
          <Button 
            variant="outline" 
            onClick={handlePrev} 
            disabled={currentIndex === 0}
            className="h-12 px-5 text-sm font-semibold rounded-xl active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4 mr-1.5" /> Previous
          </Button>

          <Button 
            variant="outline" 
            onClick={() => setShowNavDrawer(true)}
            className="h-12 px-4 text-xs sm:text-sm font-bold text-primary border-primary/30 hover:bg-primary/10 rounded-xl gap-1.5 active:scale-95 transition-all"
          >
            <Grid3X3 className="w-4 h-4" />
            <span className="hidden sm:inline">Question Grid</span>
            <span className="sm:hidden">Jump</span>
          </Button>

          <Button 
            size="lg" 
            className="h-12 px-6 text-sm shadow-md font-bold rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 transition-all cursor-pointer select-none flex items-center gap-1.5" 
            onClick={() => handleNext(false)}
          >
            {currentIndex < questions.length - 1 ? 'Next Question' : 'Finish Session'} 
            <ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      </main>

      {/* Persistent Accessible Navigation Drawer for Practice Mode */}
      <CBTNavigationDrawer
        isOpen={showNavDrawer}
        onClose={() => setShowNavDrawer(false)}
        questions={questions}
        currentIdx={currentIndex}
        onSelectQuestion={(idx) => {
          setCurrentIndex(idx);
          setAiExplanation(null);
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
