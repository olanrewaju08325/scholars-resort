import React, { useEffect, useMemo, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Flag,
  Check,
  XCircle,
  Eye,
  Circle,
  Send,
  Grid3X3,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface CBTNavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  questions: any[];
  currentIdx: number;
  onSelectQuestion: (idx: number) => void;
  answers: Record<string, string>;
  flagged?: Record<number, boolean>;
  onToggleFlag?: (idx: number) => void;
  visited?: Record<number, boolean>;
  subjects?: string[];
  activeSubject?: string;
  onSelectSubject?: (subject: string) => void;
  onSubmitExam?: () => void;
  isPracticeMode?: boolean;
  correctAnswersMap?: Record<string, boolean>; // for practice mode review/correctness
}

export const CBTNavigationDrawer: React.FC<CBTNavigationDrawerProps> = ({
  isOpen,
  onClose,
  questions,
  currentIdx,
  onSelectQuestion,
  answers,
  flagged = {},
  onToggleFlag,
  visited = {},
  subjects = [],
  activeSubject,
  onSelectSubject,
  onSubmitExam,
  isPracticeMode = false,
  correctAnswersMap = {}
}) => {
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('ALL');
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressRef = useRef<boolean>(false);

  const handleQuickFlag = (idx: number, e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (onToggleFlag) {
      onToggleFlag(idx);
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(40);
        }
      } catch {}
      const isCurrentlyFlagged = !!flagged[idx];
      if (isCurrentlyFlagged) {
        toast.info(`Unflagged Question #${idx + 1}`, { duration: 1500 });
      } else {
        toast.success(`Flagged Question #${idx + 1} 🚩`, { duration: 1500 });
      }
    }
  };

  // Sync subject filter with active subject if provided
  useEffect(() => {
    if (activeSubject && subjects.includes(activeSubject)) {
      setSelectedSubjectFilter(activeSubject);
    }
  }, [activeSubject, subjects]);

  // Handle ESC key to close drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Prevent background scrolling when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    }
  }, [isOpen]);

  // Derived statistics
  const totalQuestions = questions.length;
  const answeredCount = useMemo(() => {
    return questions.filter(q => !!answers[q.id]).length;
  }, [questions, answers]);

  const flaggedCount = useMemo(() => {
    return Object.values(flagged).filter(Boolean).length;
  }, [flagged]);

  const visitedCount = useMemo(() => {
    return questions.filter((_, idx) => !!visited[idx] && !answers[questions[idx]?.id]).length;
  }, [questions, visited, answers]);

  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const unvisitedCount = Math.max(0, totalQuestions - (answeredCount + visitedCount));
  const completionPercentage = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  // Filtered questions based on subject filter
  const displayedQuestionIndices = useMemo(() => {
    return questions.map((q, idx) => ({ q, idx })).filter(({ q }) => {
      if (selectedSubjectFilter === 'ALL') return true;
      const qSubName = typeof q.subject_name === 'object' && q.subject_name !== null
        ? (q.subject_name.name || q.subject_name.id || '')
        : String(q.subject_name || '');
      return qSubName.toLowerCase() === selectedSubjectFilter.toLowerCase();
    });
  }, [questions, selectedSubjectFilter]);

  // Find first unanswered question index
  const handleJumpToFirstUnanswered = () => {
    const firstUnansweredIdx = questions.findIndex(q => !answers[q.id]);
    if (firstUnansweredIdx >= 0) {
      onSelectQuestion(firstUnansweredIdx);
      onClose();
    }
  };

  // Find first flagged question index
  const handleJumpToFirstFlagged = () => {
    const firstFlaggedIdx = questions.findIndex((_, idx) => !!flagged[idx]);
    if (firstFlaggedIdx >= 0) {
      onSelectQuestion(firstFlaggedIdx);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Drawer Sheet */}
          <motion.div
            initial={{ y: '100%', opacity: 0.8 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-title"
            className="relative w-full max-w-3xl max-h-[88vh] md:max-h-[85vh] bg-card text-card-foreground rounded-t-3xl md:rounded-2xl shadow-2xl border border-border flex flex-col z-10 overflow-hidden"
          >
            {/* Mobile Drag Indicator */}
            <div className="w-12 h-1.5 bg-muted-foreground/30 rounded-full mx-auto mt-2.5 mb-1 md:hidden" />

            {/* Header */}
            <div className="p-4 md:p-5 border-b border-border bg-card flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                  <Grid3X3 className="w-5 h-5" />
                </div>
                <div>
                  <h2 id="drawer-title" className="font-bold text-base md:text-lg text-foreground flex items-center gap-2">
                    Question Navigator
                    <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-semibold">
                      {answeredCount}/{totalQuestions}
                    </span>
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Tap any question number to jump immediately
                  </p>
                </div>
              </div>

              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="rounded-xl text-muted-foreground hover:text-foreground min-h-[44px] min-w-[44px]"
                aria-label="Close question navigator"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Progress & Stat Legend (Color + Shape + Icon for Color-Blind Accessibility) */}
            <div className="px-4 md:px-6 py-3 bg-muted/30 border-b border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-muted-foreground">Progress Completion</span>
                <span className="text-primary font-bold tabular-nums">{completionPercentage}% Completed</span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden" role="progressbar" aria-valuenow={completionPercentage} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${completionPercentage}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-medium text-foreground">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 stroke-[3]" aria-hidden="true" />
                  <span>Answered ({answeredCount})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>Visited ({visitedCount})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Flag className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 fill-current" aria-hidden="true" />
                  <span>Flagged ({flaggedCount})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums text-muted-foreground">
                  <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Unvisited ({unvisitedCount})</span>
                </span>
              </div>
            </div>

            {/* Quick Actions & Subject Tabs */}
            <div className="px-4 md:px-6 py-2.5 border-b border-border bg-card flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {unansweredCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleJumpToFirstUnanswered}
                    className="min-h-[40px] text-xs font-medium border-primary/30 text-primary hover:bg-primary/10"
                  >
                    Jump to First Unanswered
                  </Button>
                )}
                {flaggedCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleJumpToFirstFlagged}
                    className="min-h-[40px] text-xs font-medium border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 gap-1.5"
                  >
                    <Flag className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    Review Flagged ({flaggedCount})
                  </Button>
                )}
              </div>

              {subjects.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto py-1 hide-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedSubjectFilter('ALL')}
                    className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                      selectedSubjectFilter === 'ALL'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-muted/70 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    All Subjects ({totalQuestions})
                  </button>
                  {subjects.map((rawSubj, idx) => {
                    const subj = typeof rawSubj === 'object' && rawSubj !== null
                      ? ((rawSubj as any).name || (rawSubj as any).title || (rawSubj as any).id || 'Subject')
                      : String(rawSubj || '');
                    const subjQuestions = questions.filter(q => {
                      const qSubName = typeof q.subject_name === 'object' && q.subject_name !== null
                        ? (q.subject_name.name || q.subject_name.id || '')
                        : String(q.subject_name || '');
                      return qSubName.toLowerCase() === subj.toLowerCase();
                    });
                    const subjAnswered = subjQuestions.filter(q => !!answers[q.id]).length;
                    const isSelected = selectedSubjectFilter.toLowerCase() === subj.toLowerCase();

                    return (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => {
                          setSelectedSubjectFilter(subj);
                          if (onSelectSubject) onSelectSubject(subj);
                        }}
                        className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors tabular-nums ${
                          isSelected
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'bg-muted/70 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <span>{subj}</span>
                        <span className={`text-[10px] ${isSelected ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                          ({subjAnswered}/{subjQuestions.length})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Question Grid Area */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground bg-primary/5 px-3.5 py-2.5 rounded-xl border border-primary/15">
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-primary font-bold">Quick Flag:</strong> Right-click or long-press any question number to flag for review.
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2">
                {displayedQuestionIndices.map(({ q, idx }) => {
                  const isAnswered = !!answers[q.id];
                  const isFlagged = !!flagged[idx];
                  const isVisited = !!visited[idx];
                  const isCurrent = currentIdx === idx;
                  const practiceCorrect = isPracticeMode && isAnswered ? correctAnswersMap[q.id] : undefined;

                  let cellClass = 'bg-muted/30 border-border text-muted-foreground hover:border-primary/50 hover:bg-muted/60';
                  if (isCurrent) {
                    cellClass = 'bg-primary text-primary-foreground font-extrabold border-primary ring-2 ring-primary/40 shadow-sm';
                  } else if (practiceCorrect === true) {
                    cellClass = 'bg-emerald-500/15 border-emerald-600/50 text-emerald-700 dark:text-emerald-300 font-bold';
                  } else if (practiceCorrect === false) {
                    cellClass = 'bg-rose-500/15 border-rose-600/50 text-rose-700 dark:text-rose-300 font-bold';
                  } else if (isFlagged) {
                    cellClass = 'bg-purple-500/15 border-purple-500/60 border-2 text-purple-700 dark:text-purple-300 font-bold';
                  } else if (isAnswered) {
                    cellClass = 'bg-emerald-500/15 border-emerald-600/50 text-emerald-800 dark:text-emerald-200 font-bold';
                  } else if (isVisited) {
                    cellClass = 'bg-amber-500/15 border-amber-500/60 border-dashed border-2 text-amber-800 dark:text-amber-200 font-semibold';
                  }

                  const statusLabel = isCurrent
                    ? 'Current'
                    : practiceCorrect === true
                      ? 'Correct'
                      : practiceCorrect === false
                        ? 'Incorrect'
                        : isAnswered
                          ? 'Answered'
                          : isVisited
                            ? 'Visited'
                            : 'Unvisited';

                  return (
                    <button
                      type="button"
                      key={idx}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={`Question ${idx + 1}, ${statusLabel}${isFlagged ? ', Flagged' : ''}`}
                      onClick={(e) => {
                        if (isLongPressRef.current) {
                          e.preventDefault();
                          e.stopPropagation();
                          isLongPressRef.current = false;
                          return;
                        }
                        onSelectQuestion(idx);
                        onClose();
                      }}
                      onContextMenu={(e) => handleQuickFlag(idx, e)}
                      onTouchStart={() => {
                        isLongPressRef.current = false;
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = setTimeout(() => {
                          isLongPressRef.current = true;
                          handleQuickFlag(idx);
                        }, 450);
                      }}
                      onTouchEnd={() => {
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      }}
                      onTouchMove={() => {
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      }}
                      className={`relative min-h-[44px] aspect-square rounded-xl border text-xs md:text-sm font-semibold tabular-nums flex items-center justify-center transition-colors active:scale-95 select-none ${cellClass}`}
                    >
                      <span>{idx + 1}</span>

                      {isFlagged && !isCurrent && (
                        <Flag className="w-2.5 h-2.5 absolute top-1 right-1 text-purple-600 dark:text-purple-300 fill-current" aria-hidden="true" />
                      )}
                      {practiceCorrect === true && !isCurrent && (
                        <Check className="w-3 h-3 absolute bottom-1 right-1 text-emerald-600 dark:text-emerald-300 stroke-[3]" aria-hidden="true" />
                      )}
                      {practiceCorrect === false && !isCurrent && (
                        <XCircle className="w-3 h-3 absolute bottom-1 right-1 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                      )}
                      {practiceCorrect === undefined && isAnswered && !isCurrent && (
                        <Check className="w-3 h-3 absolute bottom-1 right-1 text-emerald-600 dark:text-emerald-300 stroke-[3]" aria-hidden="true" />
                      )}
                      {!isAnswered && isVisited && !isCurrent && !isFlagged && (
                        <Eye className="w-2.5 h-2.5 absolute bottom-1 right-1 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="p-3 md:p-4 border-t border-border bg-card flex items-center justify-between gap-3 pb-safe">
              <Button
                variant="outline"
                size="sm"
                onClick={onClose}
                className="min-h-[44px] px-4 text-xs sm:text-sm font-semibold"
              >
                Close Navigator
              </Button>

              {onSubmitExam && (
                <Button
                  onClick={() => {
                    onClose();
                    onSubmitExam();
                  }}
                  variant="destructive"
                  className="min-h-[44px] px-5 text-xs sm:text-sm font-bold gap-1.5 shadow-md"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Submit Exam
                </Button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
