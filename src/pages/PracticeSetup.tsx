import { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { BookOpen, PlayCircle, Layers, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { checkSubjectDataIntegrity } from '@/utils/subjectUtils';
import { getDownloadedPacks } from '@/lib/offlineStore';
import { SafeDataFetcher } from '@/utils/safeDataFetcher';
import { getCanonicalSubjectId, normalizeToCanonicalSubjectName, getCanonicalSyllabusForSubject } from '@/utils/subjectTaxonomy';

const PracticeSetup = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') || 'subject';

  
  const [subjects, setSubjects] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [selectedSubject, setSelectedSubject] = useState(searchParams.get('subjectId') || '');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [difficulty, setDifficulty] = useState('mixed');
  const [questionCount, setQuestionCount] = useState(mode === 'speed' ? '20' : '20');
  const [learningStyle, setLearningStyle] = useState(mode === 'speed' ? 'rapid' : 'normal');
  const [pacingMode, setPacingMode] = useState<'untimed' | 'timed'>(mode === 'speed' ? 'timed' : 'untimed');
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [mistakeCount, setMistakeCount] = useState(0);

  useEffect(() => {
    try {
      const mistakes = JSON.parse(localStorage.getItem('jamb_mistake_bank') || '[]');
      setMistakeCount(mistakes.length);
    } catch (e) {
      setMistakeCount(0);
    }
  }, []);

  useEffect(() => {
    const fetchSubjects = async () => {
      try {
        if (!navigator.onLine) {
          throw new Error('Offline');
        }
        // Check feature toggle
        const { data: settingsData } = await supabase.from('admin_settings').select('*').eq('setting_key', 'feature_toggles').maybeSingle();
        if (settingsData && settingsData.setting_value && settingsData.setting_value.cbt_enabled === false) {
          setEnabled(false);
          setLoading(false);
          return;
        }

        
        const res = await SafeDataFetcher<any[]>(
          supabase.from('subjects').select('*').eq('is_active', true),
          { contextName: 'PracticeSetup.subjects', fallbackData: [] }
        );
        if (res.data) {
          // Filter subjects to only those registered by the student, or all active if not yet chosen/admin
          const registeredSubs = profile?.utme_subjects || [];
          const filteredSubjects = (registeredSubs.length > 0 && profile?.role !== 'admin')
            ? res.data.filter((s: any) => 
                registeredSubs.some((rs: string) => normalizeToCanonicalSubjectName(rs) === normalizeToCanonicalSubjectName(s.name || ''))
              )
            : res.data;
          
          setSubjects(filteredSubjects);
          
          if (registeredSubs.length === 0 && profile?.role !== 'admin') {
            toast.info("Tip: Set your 4 official UTME subjects in your Profile for customized learning.");
          }

          
          // Auto-select subject if passed via name or id in query
          const subjectParam = searchParams.get('subject') || searchParams.get('subjectId');
          if (subjectParam) {
            const canonicalId = getCanonicalSubjectId(subjectParam);
            const matched = res.data.find((s: any) => 
              s.id === subjectParam || 
              (canonicalId && s.id === canonicalId) ||
              s.name.toLowerCase() === subjectParam.toLowerCase()
            );
            if (matched) {
              setSelectedSubject(matched.id);
            }
          }
        }
      } catch (err) {
        // Offline fallback
        const packs = getDownloadedPacks();
        const offlineSubjects = Object.values(packs).map(p => ({
          id: p.subjectId,
          name: p.subjectName,
          is_offline: true
        }));
        if (offlineSubjects.length > 0) {
          setSubjects(offlineSubjects);
          toast.info("You are offline. Showing downloaded subjects.");
        } else {
          toast.error("You are offline and have no downloaded subjects.");
        }
      } finally {
        setLoading(false);
      }
    };
    fetchSubjects();
  }, [profile?.utme_subjects, profile?.role]);

  useEffect(() => {
    if (selectedSubject) {
      // Find subject name for syllabus lookup
      const subjectObj = subjects.find(s => s.id === selectedSubject);
      const subjectLookupKey = subjectObj ? subjectObj.name : selectedSubject;
      const syllabusDetails = getCanonicalSyllabusForSubject(subjectLookupKey);
      const syllabusTopics = syllabusDetails.map((s) => ({
        id: s.name,
        name: s.name,
        subject_id: selectedSubject,
        is_syllabus: true
      }));

      if (!navigator.onLine) {
        setTopics(syllabusTopics);
      } else {
        supabase.from('topics').select('*').eq('subject_id', selectedSubject)
          .then(({ data }) => {
            const dbTopics = data || [];
            
            // Build a clean, streamlined topic list:
            // 1. Prioritize canonical syllabus topics (2-6 per subject)
            // 2. Map existing DB topic UUIDs so question querying works directly
            const seenNames = new Set<string>();
            const streamlined: any[] = [];

            for (const st of syllabusTopics) {
              const stLower = st.name.toLowerCase().trim();
              const matchedDb = dbTopics.find(d => 
                d.name.toLowerCase().trim() === stLower ||
                d.name.toLowerCase().includes(stLower) ||
                stLower.includes(d.name.toLowerCase().trim())
              );
              
              streamlined.push({
                id: matchedDb ? matchedDb.id : st.name,
                name: st.name,
                subject_id: selectedSubject,
                is_syllabus: true
              });
              seenNames.add(stLower);
            }

            // 3. Add any distinct non-duplicate DB topics up to a comfortable cap (max 8 topics per subject)
            for (const dt of dbTopics) {
              const dtLower = dt.name.toLowerCase().trim();
              const alreadyCovered = Array.from(seenNames).some(name => 
                name.includes(dtLower) || dtLower.includes(name)
              );
              if (!alreadyCovered && streamlined.length < 8) {
                streamlined.push(dt);
                seenNames.add(dtLower);
              }
            }

            setTopics(streamlined);
            const topicParam = searchParams.get('topic') || searchParams.get('topicId');
            if (topicParam) {
              const matched = streamlined.find((t: any) =>
                t.id === topicParam ||
                t.name.toLowerCase() === topicParam.toLowerCase() ||
                t.name.toLowerCase().includes(topicParam.toLowerCase())
              );
              if (matched) {
                setSelectedTopic(matched.id);
              }
            }
          }, () => {
            setTopics(syllabusTopics);
          });
      }
    } else {
      setTopics([]);
      setSelectedTopic('');
    }
  }, [selectedSubject, subjects, searchParams]);

  const handleStart = async () => {
    if (!profile?.has_paid && profile?.role !== 'admin') {
      toast.error("Practice Mode requires an active premium subscription.");
      navigate('/pricing');
      return;
    }
    if (!selectedSubject) {
      toast.error("Please select a subject to practice.");
      return;
    }

    const matchedTopicObj = topics.find(t => t.id === selectedTopic);

    navigate('/practice/session', { 
      state: { 
        mode,
        subjectId: selectedSubject, 
        topicId: selectedTopic,
        topicName: matchedTopicObj ? matchedTopicObj.name : (selectedTopic || undefined),
        difficulty,
        questionCount: parseInt(questionCount),
        learningStyle,
        isTimeManagementMode: pacingMode === 'timed'
      } 
    });
  };

  if (!enabled) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 text-center">
        <BookOpen className="w-16 h-16 text-blue-500 mb-6" />
        <h1 className="text-3xl font-bold font-display mb-4">CBT Module is currently offline.</h1>
        <p className="text-muted-foreground max-w-md mb-8">We are updating the question bank for this module. Please check back later!</p>
        <Button asChild>
          <Link to="/dashboard">Return to Dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-background text-foreground flex items-center justify-center p-3 sm:p-6 py-6 sm:py-10">
      <Card className="w-full max-w-lg bg-card border-border shadow-xl">
        <CardHeader className="text-center p-4 sm:p-6">
          <PlayCircle className="w-10 h-10 sm:w-12 sm:h-12 text-primary mx-auto mb-3" />
          <CardTitle className="text-xl sm:text-2xl font-display">
            {mode === 'topic' ? 'Topic Drill' : mode === 'speed' ? 'Speed Test' : mode === 'daily' ? 'Daily Quiz' : 'Subject Practice'}
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            {mode === 'topic' ? 'Select a subject and topic to drill down.' : mode === 'speed' ? '20 questions, 10 minutes. Go!' : 'Select a subject to begin.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 pt-0 space-y-5">
          {loading ? (
            <div className="text-center text-muted-foreground py-6">Loading subjects...</div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-primary" /> Subject
                  </label>
                </div>
                <select 
                  className="w-full bg-muted border border-border rounded-md p-3"
                  value={selectedSubject}
                  onChange={e => setSelectedSubject(e.target.value)}
                >
                  <option value="">-- Choose Subject --</option>
                  {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>

              {topics.length > 0 && (
                <div className="space-y-2">
                  <label className="text-sm font-medium flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-primary" /> Topic Drill Focus
                    </span>
                    <span className="text-xs text-primary font-medium">{topics.length} syllabus topics</span>
                  </label>
                  <select 
                    className="w-full bg-muted border border-border rounded-md p-3"
                    value={selectedTopic}
                    onChange={e => setSelectedTopic(e.target.value)}
                  >
                    <option value="">All Topics in Subject</option>
                    {topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium block">Difficulty</label>
                  <select 
                    className="w-full min-h-[44px] bg-muted border border-border rounded-lg px-3 py-2 text-sm"
                    value={difficulty}
                    onChange={e => setDifficulty(e.target.value)}
                  >
                    <option value="mixed">Mixed (Balanced)</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                    <option value="adaptive">Adaptive (Smart Accuracy)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium block">Questions</label>
                  {mode === 'speed' ? (
                    <div className="w-full min-h-[44px] bg-muted/70 border border-border rounded-lg px-3 py-2 text-sm flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">20 Questions</span>
                      <span className="text-xs bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded font-medium">10 min</span>
                    </div>
                  ) : (
                    <select 
                      className="w-full min-h-[44px] bg-muted border border-border rounded-lg px-3 py-2 text-sm"
                      value={questionCount}
                      onChange={e => setQuestionCount(e.target.value)}
                    >
                      <option value="10">10 Questions</option>
                      <option value="20">20 Questions</option>
                      <option value="30">30 Questions</option>
                      <option value="50">50 Questions</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium block">Session Timer Pacing</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPacingMode('untimed')}
                    className={`min-h-[56px] p-3 text-left rounded-xl border text-xs font-semibold transition-all ${
                      pacingMode === 'untimed'
                        ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                        : 'border-border bg-muted/50 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <div className="font-bold text-foreground text-sm mb-0.5">Untimed Study</div>
                    <div>No countdown timer. Learn at your own pace.</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPacingMode('timed')}
                    className={`min-h-[56px] p-3 text-left rounded-xl border text-xs font-semibold transition-all ${
                      pacingMode === 'timed'
                        ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                        : 'border-border bg-muted/50 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <div className="font-bold text-foreground text-sm mb-0.5">Timed Sprint</div>
                    <div>Countdown timer active (e.g. 40s / question).</div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium block">Learning Style</label>
                <select 
                  className="w-full min-h-[44px] bg-muted border border-border rounded-lg px-3 py-2 text-sm"
                  value={learningStyle}
                  onChange={e => setLearningStyle(e.target.value)}
                >
                  <option value="normal">Normal Practice (Detailed Review)</option>
                  <option value="rapid">Rapid Fire (Quick 3s Auto-Next)</option>
                  <option value="weakness">Weakness Drill (Low-Accuracy Topics)</option>
                  <option value="revision">Revision Mode (Previously Attempted)</option>
                </select>
              </div>

              <div className="space-y-2.5 pt-2">
                {mistakeCount > 0 && (
                  <Button 
                    variant="destructive" 
                    onClick={() => navigate('/practice/session', { state: { mode: 'mistakes' } })} 
                    className="w-full min-h-[48px] text-sm font-bold flex items-center justify-center gap-2 rounded-xl"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" /> Retake {mistakeCount} Missed Questions
                  </Button>
                )}
                
                <Button onClick={handleStart} className="w-full min-h-[48px] text-base font-bold rounded-xl" disabled={!selectedSubject}>
                  Start Practice Session
                </Button>
                <Button variant="ghost" onClick={() => navigate('/dashboard')} className="w-full min-h-[44px] rounded-xl">
                  Cancel
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default PracticeSetup;
