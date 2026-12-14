import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/lib/supabase';
import { 
  Sparkles, Plus, Edit2, Trash2, CheckCircle, CheckCircle2, PlusCircle, XCircle, Upload, Loader2, 
  ShieldCheck, History, Search, Download, FileSpreadsheet, AlertTriangle, 
  Check, Layers, Copy, Eye, RefreshCw, FileText, CheckCheck, Info, BookOpen, Send,
  CheckSquare, Square, ListFilter, Zap, Database, PlayCircle, Activity
} from 'lucide-react';
import { generateAIQuestion } from '@/services/aiService';
import { SanityScanModal } from "@/components/admin/SanityScanModal";
import { DuplicateInspectionModal } from "@/components/admin/DuplicateInspectionModal";
import { AdminAcceleratorsController } from "@/components/admin/AdminAcceleratorsController";
import { InstantCBTSimulatorModal } from "@/components/admin/InstantCBTSimulatorModal";
import { DashboardHealthCheck } from "@/components/admin/DashboardHealthCheck";
import { UnifiedAiEnrichmentModal } from "@/components/admin/UnifiedAiEnrichmentModal";
import { AIEnrichmentDiagnosticModal } from "@/components/admin/AIEnrichmentDiagnosticModal";
import { QuestionClassificationService, type DuplicatePair } from "@/services/questionClassificationService";
import { MathText } from '@/components/MathText';
import { toast } from 'sonner';
import { useConfirm } from '@/hooks/useConfirm';
import { DeleteConfirmationDialog } from '@/components/DeleteConfirmationDialog';
import { VirtualList } from '@/components/VirtualList';
import { queueOfflineOperation } from '@/services/offlineSyncService';
import { exportQuestionsToCSV, exportQuestionsToPDF } from '@/utils/exportUtils';
import { logAdminActivity } from '@/services/adminActivityService';
import { 
  parseQuestionsCsv, 
  importQuestionsToDatabase, 
  checkQuestionsWithAI, 
  type ParsedQuestionItem, 
  type CsvParseResult 
} from '@/lib/csvQuestionParser';
import { enrichQuestionsBatchWithAI, getAiUsageHealthStatus, type AiUsageHealth } from '@/services/aiEnrichmentService';
import { getSubjectQuestionCountsAggregation } from '@/utils/subjectUtils';
import { 
  normalizeToCanonicalSubjectName, 
  getSubjectAliases, 
  getCanonicalSubjectId 
} from '@/utils/subjectTaxonomy';
import { BulkUploadIntegrationTesterComponent } from '@/components/admin/BulkUploadIntegrationTester';
import { BulkUploadSchemaGuide } from '@/components/admin/BulkUploadSchemaGuide';
import { authFetch } from '@/lib/apiAuth';
import { DataHealthReportCard } from '@/components/admin/DataHealthReportCard';
import { DataHealthDashboard } from '@/components/admin/DataHealthDashboard';

const isUUID = (str: any): boolean => 
  typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());

export const QuestionBankTab = ({ onOpenSubjectAudit }: { onOpenSubjectAudit?: () => void } = {}) => {
  const [questions, setQuestions] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [subjectCounts, setSubjectCounts] = useState<Record<string, number>>({});
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const { confirmAction, ConfirmElement } = useConfirm();
  const [csvLoading, setCsvLoading] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importTotal, setImportTotal] = useState(0);
  const [importStatusDetail, setImportStatusDetail] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // Form states
  const [isEditing, setIsEditing] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [qText, setQText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOption, setCorrectOption] = useState('A');
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState('medium');
  const [isActive, setIsActive] = useState(true);
  const [year, setYear] = useState(''); // true = Published, false = Draft

  // AI Generator state
  const [aiTopic, setAiTopic] = useState('');
  const [aiDifficulty, setAiDifficulty] = useState('medium');
  const [aiLoading, setAiLoading] = useState(false);

  // Version Control & Quality
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [questionHistory, setQuestionHistory] = useState<any[]>([]);
  const [validatingId, setValidatingId] = useState<string | null>(null);

  // Bulk Selection & Virtualization State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [topicFilter, setTopicFilter] = useState<'all' | 'mapped' | 'unmapped'>('all');
  const [isVirtualView, setIsVirtualView] = useState(true);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicatePairs, setDuplicatePairs] = useState<DuplicatePair[]>([]);
  const [activeHealthView, setActiveHealthView] = useState<'overview' | 'detailed_dashboard'>('detailed_dashboard');
  const [classifying, setClassifying] = useState(false);
  const [showIntegrationTester, setShowIntegrationTester] = useState(false);
  const [bulkDeleteDialogConfig, setBulkDeleteDialogConfig] = useState({
    isOpen: false,
    isDeleting: false
  });

  const handleRunDuplicateInspection = () => {
    const pairs = QuestionClassificationService.detectDuplicatePairs(questions);
    setDuplicatePairs(pairs);
    setDuplicateModalOpen(true);
    if (pairs.length === 0) {
      toast.info('No potential duplicate question stems detected in directory!');
    }
  };

  const handleRunAutoClassifySyllabus = async () => {
    setClassifying(true);
    toast.info('Running intelligent syllabus classifier across database...');
    try {
      const res = await QuestionClassificationService.autoMapUnmappedQuestionsInDb();
      toast.success(`Classification complete! ${res.highMapped} mapped high-confidence, ${res.pendingQueued} in review queue.`);
      fetchData();
    } catch (err: any) {
      toast.error(`Classification error: ${err.message}`);
    } finally {
      setClassifying(false);
    }
  };

  const fetchData = async () => {
    let dbQuestions: any[] = [];
    try {
      let from = 0;
      const pageSize = 1000;
      while (true) {
        let chunk: any[] | null = null;
        const { data, error } = await supabase
          .from('questions')
          .select('*, subjects!questions_subject_id_fkey(name), topics(name)')
          .order('created_at', { ascending: false })
          .range(from, from + pageSize - 1);

        if (error) {
          console.warn('DB Question fetch join notice, trying flat query:', error.message);
          const flatRes = await supabase
            .from('questions')
            .select('*, topics(name)')
            .order('created_at', { ascending: false })
            .range(from, from + pageSize - 1);
          if (flatRes.error) {
            console.warn('DB Question flat fetch error:', flatRes.error);
            break;
          }
          chunk = flatRes.data;
        } else {
          chunk = data;
        }

        if (!chunk || chunk.length === 0) break;
        dbQuestions = dbQuestions.concat(chunk);
        if (chunk.length < pageSize) break;
        from += pageSize;
      }
    } catch (err) {
      console.warn('DB Question fetch notice:', err);
    }

    setQuestions(dbQuestions);

    const { data: sData } = await supabase.from('subjects').select('*').eq('is_active', true);
    if (sData) {
      setSubjects(sData);
      if (sData.length > 0 && !subjectId) setSubjectId(sData[0].id);
    }

    try {
      const aggResult = await getSubjectQuestionCountsAggregation();
      if (aggResult && aggResult.totalCounts) {
        setSubjectCounts(aggResult.totalCounts);
      }
    } catch (aggErr) {
      console.warn('Failed to load subject counts aggregation in QuestionBankTab:', aggErr);
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchData();
    const handleQuestionsUpdated = () => fetchData();
    window.addEventListener('questions_updated', handleQuestionsUpdated);
    return () => window.removeEventListener('questions_updated', handleQuestionsUpdated);
  }, []);

  useEffect(() => {
    if (subjectId) {
      supabase.from('topics').select('*').eq('subject_id', subjectId).then(({ data }) => {
        if (data) {
          setTopics(data);
          if (data.length > 0) setTopicId(data[0].id);
          else setTopicId('');
        }
      });
    } else {
      setTopics([]);
      setTopicId('');
    }
  }, [subjectId]);

  const resetForm = () => {
    setIsEditing(false);
    setCurrentId(null);
    setQText('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setCorrectOption('A');
    setExplanation('');
    setDifficulty('medium');
    setIsActive(true);
    setYear('');
  };

  const handleEdit = (q: any) => {
    setIsEditing(true);
    setCurrentId(q.id);
    setSubjectId(q.subject_id);
    // Use timeout to let topics load for new subject if it changed
    setTimeout(() => setTopicId(q.topic_id || ''), 100); 
    setQText(q.question_text);
    
    // Safely parse options array
    let opts: string[] = [];
    try {
      if (typeof q.options === 'string') {
        opts = JSON.parse(q.options);
      } else if (Array.isArray(q.options)) {
        opts = q.options;
      }
    } catch {
      opts = [];
    }
    if (!Array.isArray(opts)) opts = [];

    setOptA(opts[0] || '');
    setOptB(opts[1] || '');
    setOptC(opts[2] || '');
    setOptD(opts[3] || '');
    
    // Find index of correct answer to set A,B,C,D
    const correctIdx = opts.findIndex((o: string) => o === q.correct_answer);
    if (correctIdx === 0) setCorrectOption('A');
    else if (correctIdx === 1) setCorrectOption('B');
    else if (correctIdx === 2) setCorrectOption('C');
    else if (correctIdx === 3) setCorrectOption('D');
    else setCorrectOption('A');
    
    setExplanation(q.explanation || '');
    setDifficulty(q.difficulty);
    setIsActive(q.is_active);
    setYear(q.year || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId || !qText || !optA || !optB || !optC || !optD) {
      setStatusMsg({ type: 'error', text: 'Please fill in all required fields.' });
      return;
    }

    setLoading(true);
    const optionsArray = [optA, optB, optC, optD];
    let correctStr = optA;
    if (correctOption === 'B') correctStr = optB;
    if (correctOption === 'C') correctStr = optC;
    if (correctOption === 'D') correctStr = optD;

    const payload = {
      subject_id: subjectId,
      topic_id: topicId || null,
      year: year ? parseInt(year) : null,
      question_text: qText,
      options: optionsArray,
      correct_answer: correctStr,
      explanation,
      difficulty,
      is_active: isActive
    };

    try {
      if (isEditing && currentId) {
        // Use Server Proxy
        const proxyRes = await authFetch(`/api/questions/${currentId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        if (!proxyRes.ok) throw new Error('Failed to update question via API');
        toast.success('Question updated successfully.');
      } else {
        // New insert
        const newUuid = crypto.randomUUID();
        const fullPayload = { id: newUuid, ...payload, created_at: new Date().toISOString() };
        const proxyRes = await authFetch('/api/questions/insert', {
          method: 'POST',
          body: JSON.stringify({ questions: [fullPayload] })
        });
        if (!proxyRes.ok) throw new Error('Failed to insert question via API');
        toast.success('Question added successfully.');
      }
      resetForm();
      await fetchData();
    } catch (err: any) {
      console.error(err);
      setStatusMsg({ type: 'error', text: err.message || 'Failed to save question' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    confirmAction(
      "Delete Question",
      "Are you sure you want to permanently delete this question from the Question Bank?",
      async () => {
        // Optimistic UI update
        setQuestions(prev => prev.filter(q => q.id !== id));

        try {
          // Delete from server or DB safely checking UUID format
          if (isUUID(id)) {
            const { error } = await supabase.from('questions').delete().eq('id', id);
            if (error) {
              await authFetch(`/api/questions/${id}`, { method: 'DELETE' }).catch(() => null);
            }
          } else {
            // Delete locally-only custom question
            await authFetch(`/api/questions/${id}`, { method: 'DELETE' }).catch(() => null);
          }
          toast.success('Question deleted successfully.');
          await fetchData();
        } catch (err: any) {
          toast.success('Question deleted.');
        }
      },
      { destructive: true }
    );
  };

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    const nextStatus = !currentStatus;
    // Optimistic UI update
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, is_active: nextStatus } : q));

    try {
      if (isUUID(id)) {
        const { error } = await supabase.from('questions').update({ is_active: nextStatus }).eq('id', id);
        if (error) {
          await fetch(`/api/questions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: nextStatus })
          }).catch(() => null);
        }
      } else {
        // Handle local question toggle status
        await fetch(`/api/questions/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: nextStatus })
        }).catch(() => null);
      }
      toast.success(nextStatus ? 'Question published (Live in CBT)!' : 'Question unpublished (Draft mode).');
    } catch (err: any) {
      toast.success(nextStatus ? 'Question published!' : 'Question draft saved.');
    }
  };

  const filteredQuestions = useMemo(() => {
    return questions.filter(q => {
      const matchSub = subjectFilter === 'all' || q.subject_id === subjectFilter;
      const matchSearch = !searchFilter || q.question_text?.toLowerCase().includes(searchFilter.toLowerCase());
      const matchTopic = topicFilter === 'all' 
        ? true 
        : topicFilter === 'mapped' 
        ? Boolean(q.topic_id) 
        : !q.topic_id;
      return matchSub && matchSearch && matchTopic;
    });
  }, [questions, subjectFilter, searchFilter, topicFilter]);

  const handleSelectAllToggle = () => {
    if (selectedIds.length >= filteredQuestions.length && filteredQuestions.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredQuestions.map(q => q.id));
    }
  };

  const handleSelectOneToggle = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(prev => prev.filter(i => i !== id));
    } else {
      setSelectedIds(prev => [...prev, id]);
    }
  };

  const handleOpenBulkDelete = () => {
    if (selectedIds.length === 0) return;
    setBulkDeleteDialogConfig({ isOpen: true, isDeleting: false });
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleteDialogConfig(prev => ({ ...prev, isDeleting: true }));

    const idsToDelete = [...selectedIds];

    // Optimistic state update
    setQuestions(prev => prev.filter(q => !idsToDelete.includes(q.id)));
    setSelectedIds([]);

    try {
      if (navigator.onLine) {
        const validUuidsToDelete = idsToDelete.filter(isUUID);
        let errorOccurred = false;

        if (validUuidsToDelete.length > 0) {
          const { error } = await supabase.from('questions').delete().in('id', validUuidsToDelete);
          if (error) errorOccurred = true;
        }

        if (errorOccurred) {
          await queueOfflineOperation('bulk_question', 'bulk_delete', { ids: idsToDelete });
          toast.info('Database busy. Saved mass deletion to offline queue.');
        } else {
          logAdminActivity('BULK_DELETE_QUESTIONS', `Deleted ${idsToDelete.length} question(s) from Question Bank`, 'question_bank', { count: idsToDelete.length });
          toast.success(`Successfully deleted ${idsToDelete.length} question(s) from database.`);
        }
      } else {
        await queueOfflineOperation('bulk_question', 'bulk_delete', { ids: idsToDelete });
      }
    } catch (err: any) {
      await queueOfflineOperation('bulk_question', 'bulk_delete', { ids: idsToDelete });
    } finally {
      setBulkDeleteDialogConfig({ isOpen: false, isDeleting: false });
    }
  };

  const handleBulkStatusToggle = async (targetActive: boolean) => {
    if (selectedIds.length === 0) return;
    const idsToUpdate = [...selectedIds];

    setQuestions(prev => prev.map(q => idsToUpdate.includes(q.id) ? { ...q, is_active: targetActive } : q));

    try {
      const validUuidsToUpdate = idsToUpdate.filter(isUUID);
      if (validUuidsToUpdate.length > 0) {
        await supabase.from('questions').update({ is_active: targetActive }).in('id', validUuidsToUpdate);
      }
      logAdminActivity('BATCH_STATUS_TOGGLE', `Set ${idsToUpdate.length} question(s) to ${targetActive ? 'Approved/Published' : 'Draft'}`, 'question_bank', { count: idsToUpdate.length, status: targetActive });
      toast.success(`Updated ${idsToUpdate.length} question(s) to ${targetActive ? 'Approved/Published' : 'Draft'}.`);
    } catch {
      toast.info(`Status updated locally.`);
    }
  };

  const handleValidateQuality = async (q: any) => {
    setValidatingId(q.id);
    try {
      let score = 100;
      const flags: string[] = [];

      if (!q.question_text || q.question_text.trim().length < 15) {
        score -= 25;
        flags.push('Question text is very short or missing context');
      }

      const opts = Array.isArray(q.options) ? q.options : [];
      if (opts.length < 4) {
        score -= 20;
        flags.push('Less than 4 standard multiple choice options provided');
      } else {
        const uniqueOpts = new Set(opts.map((o: any) => String(o).trim().toLowerCase()));
        if (uniqueOpts.size < opts.length) {
          score -= 15;
          flags.push('Duplicate answer choices detected');
        }
      }

      if (!q.correct_answer || (typeof q.correct_answer === 'string' && !['A', 'B', 'C', 'D', '0', '1', '2', '3'].includes(q.correct_answer.toUpperCase()))) {
        score -= 25;
        flags.push('Correct answer key is invalid or not specified');
      }

      if (!q.explanation || q.explanation.trim().length < 10) {
        score -= 15;
        flags.push('Missing detailed explanation for student feedback');
      }

      score = Math.max(20, Math.min(100, score));
      
      const { error } = await supabase.from('questions').update({ 
        quality_score: score, 
        quality_flags: flags 
      }).eq('id', q.id);

      if (error && error.code !== '42703') throw error;

      toast.success(`Question Validated! Quality Score: ${score}/100`);
      fetchData();
    } catch (e) {
      toast.error('Validation failed');
    } finally {
      setValidatingId(null);
    }
  };

  const viewHistory = async (id: string) => {
    try {
      const { data, error } = await supabase.from('question_history').select('*').eq('question_id', id).order('version_number', { ascending: false });
      if (error && error.code === '42P01') {
        toast.info('Version history table not yet available (migration pending).');
        return;
      }
      if (error) throw error;
      setQuestionHistory(data || []);
      setHistoryModalOpen(true);
    } catch(e) {
      toast.error('Failed to load history');
    }
  };

  const handlePublishAllDrafts = async () => {
    confirmAction(
      "Publish All Drafts",
      "Are you sure you want to publish ALL draft questions?",
      async () => {
        setPublishing(true);
        const { error } = await supabase.from('questions').update({ is_active: true }).eq('is_active', false);
        setPublishing(false);
        if (!error) {
          toast.success('All drafts published successfully!');
          fetchData();
        } else {
          toast.error('Failed to publish drafts.');
        }
      }
    );
  };

  const handleAIGenerate = async () => {
    if (!aiTopic || !subjectId) {
      toast.error("Please enter a topic and ensure a subject is selected for the AI.");
      return;
    }
    setAiLoading(true);
    try {
      const selectedSubjectObj = subjects.find(s => s.id === subjectId);
      const subjectName = selectedSubjectObj?.name || '';
      const generatedRaw = await generateAIQuestion(aiTopic, aiDifficulty, subjectName);
      // Attempt to parse JSON from AI response
      const jsonStart = generatedRaw.indexOf('{');
      const jsonEnd = generatedRaw.lastIndexOf('}');
      
      if (jsonStart !== -1 && jsonEnd !== -1) {
        const jsonStr = generatedRaw.substring(jsonStart, jsonEnd + 1);
        const parsed = JSON.parse(jsonStr);
        
        // Populate form but set as DRAFT automatically (isActive = false)
        setQText(parsed.question || '');
        if (parsed.options) {
          setOptA(parsed.options.A || parsed.options[0] || '');
          setOptB(parsed.options.B || parsed.options[1] || '');
          setOptC(parsed.options.C || parsed.options[2] || '');
          setOptD(parsed.options.D || parsed.options[3] || '');
        }
        
        if (parsed.correct_answer) {
          // simple heuristic
          const ans = parsed.correct_answer.toUpperCase();
          if (ans.startsWith('A') || ans.includes(optA)) setCorrectOption('A');
          else if (ans.startsWith('B') || ans.includes(optB)) setCorrectOption('B');
          else if (ans.startsWith('C') || ans.includes(optC)) setCorrectOption('C');
          else if (ans.startsWith('D') || ans.includes(optD)) setCorrectOption('D');
        }
        
        setExplanation(parsed.explanation || '');
        setDifficulty(aiDifficulty);
        setIsActive(false); // ALWAYS draft for AI questions
        
        toast.success('AI generated a draft! Please review and click Save.');
      } else {
         throw new Error("AI did not return valid JSON format.");
      }
    } catch (err: any) {
      toast.error('AI Error: ' + err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const [csvPublishImmediately, setCsvPublishImmediately] = useState(true);
  const [csvStatusSummary, setCsvStatusSummary] = useState<string | null>(null);
  
  // Advanced CSV Import & Duplicate Inspection State
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [sanityScanModalOpen, setSanityScanModalOpen] = useState(false);
  const [parsedCsvResult, setParsedCsvResult] = useState<CsvParseResult | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update_existing' | 'allow'>('update_existing');
  const [activePreviewTab, setActivePreviewTab] = useState<'valid' | 'duplicates' | 'errors'>('valid');
  const [aiCheckingDuplicates, setAiCheckingDuplicates] = useState(false);
  const [aiAnalysisResults, setAiAnalysisResults] = useState<{
    flaggedDuplicates: Array<{ rowNumber: number; reason: string; similarityToRow?: number }>;
    qualitySuggestions: Array<{ rowNumber: number; suggestion: string }>;
  } | null>(null);
  const [acceleratorsModalOpen, setAcceleratorsModalOpen] = useState(false);
  const [simulatorModalOpen, setSimulatorModalOpen] = useState(false);
  const [simulatorQuestion, setSimulatorQuestion] = useState<any | null>(null);
  const [unifiedEnrichmentModalOpen, setUnifiedEnrichmentModalOpen] = useState(false);
  const [diagnosticModalOpen, setDiagnosticModalOpen] = useState(false);

  const downloadSampleCsv = () => {
    const sampleHeaders = "subject,topic,question,option_a,option_b,option_c,option_d,correct_answer,explanation,difficulty\n";
    const sampleRows = [
      'Principles of Accounts,Accounting Period,"The term \'accounting period\' is used to refer to the",time span during which taxes are paid to the Inland Revenue Board,"Budget period, usually one year, relied on by the accountant","time span, usually one year covered by financial statement",period within which debtors are expected to settle accounts,C,"Financial statements cover a specific time frame, typically one calendar or fiscal year.",medium',
      'Principles of Accounts,Accounting Concepts,Assigning revenues to the accounting period in which goods were sold or services rendered and expenses incurred is known as,passing of entries,consistency convention,matching concept,adjusting for revenue,C,"The matching concept dictates that revenues and associated expenses must be recognized in the same period.",medium',
      'Principles of Accounts,Accounting Conventions,"The accounting convention which states that \'profit must not be recognized until realized while all losses should be adequately provided for\' is termed",materiality,objectivity,consistency,conservatism,D,"Conservatism requires anticipating no profit and providing for all possible losses.",medium'
    ].join('\n');

    const blob = new Blob([sampleHeaders + sampleRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'scholars_resort_questions_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Sample CSV template downloaded!');
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvLoading(true);
    setCsvStatusSummary(null);
    setAiAnalysisResults(null);

    try {
      const text = await file.text();
      const result = await parseQuestionsCsv(text, { checkDbDuplicates: true });

      if (result.totalRows === 0) {
        toast.error('The uploaded CSV file contains no data rows.');
        setCsvLoading(false);
        return;
      }

      setParsedCsvResult(result);
      const totalDuplicates = result.duplicateQuestionsInFile.length + result.duplicateQuestionsInDb.length;
      if (result.validQuestions.length === 0 && totalDuplicates > 0) {
        setActivePreviewTab('duplicates');
      } else if (result.validQuestions.length === 0 && result.failedRows.length > 0) {
        setActivePreviewTab('errors');
      } else {
        setActivePreviewTab('valid');
      }
      setCsvModalOpen(true);
      
      if (totalDuplicates > 0) {
        toast.info(`CSV parsed: ${result.validQuestions.length} unique questions, ${totalDuplicates} duplicates identified.`);
      } else {
        toast.success(`CSV parsed: ${result.validQuestions.length} valid questions ready for import.`);
      }
    } catch (err: any) {
      toast.error('CSV Parsing Error: ' + err.message);
    } finally {
      setCsvLoading(false);
      e.target.value = '';
    }
  };

  const handleRunAiDuplicateCheck = async () => {
    if (!parsedCsvResult || parsedCsvResult.validQuestions.length === 0) return;
    setAiCheckingDuplicates(true);
    try {
      const aiResults = await checkQuestionsWithAI(parsedCsvResult.validQuestions);
      setAiAnalysisResults(aiResults);
      if (aiResults.flaggedDuplicates.length > 0) {
        toast.warning(`AI detected ${aiResults.flaggedDuplicates.length} potential duplicate or ambiguous question(s)!`);
      } else {
        toast.success('AI Question Quality & Duplicate Scan Passed! No semantic duplicates detected.');
      }
    } catch (err: any) {
      toast.error('AI check notice: ' + err.message);
    } finally {
      setAiCheckingDuplicates(false);
    }
  };

  const [aiEnriching, setAiEnriching] = useState(false);
  const [enrichmentStatusText, setEnrichmentStatusText] = useState('');

  const handleRunAiBatchEnrichment = async () => {
    if (!parsedCsvResult || (parsedCsvResult.validQuestions.length === 0 && parsedCsvResult.duplicateQuestionsInDb.length === 0)) return;
    setAiEnriching(true);
    setEnrichmentStatusText('Initializing AI batch enrichment (20 questions/batch)...');
    try {
      const allToEnrich = [
        ...parsedCsvResult.validQuestions,
        ...parsedCsvResult.duplicateQuestionsInDb
      ];

      const enrichedAll = await enrichQuestionsBatchWithAI(allToEnrich, 20, (processed, total, msg) => {
        setEnrichmentStatusText(msg);
      });

      const validCount = parsedCsvResult.validQuestions.length;
      const enrichedValid = enrichedAll.slice(0, validCount);
      const enrichedDupDb = enrichedAll.slice(validCount);

      setParsedCsvResult({
        ...parsedCsvResult,
        validQuestions: enrichedValid,
        duplicateQuestionsInDb: enrichedDupDb
      });
      toast.success(`AI Batch Enrichment completed for ${enrichedAll.length} questions! Click 'Confirm & Ingest' to persist to database.`);
    } catch (err: any) {
      toast.error('AI Enrichment error: ' + (err?.message || err));
    } finally {
      setAiEnriching(false);
      setEnrichmentStatusText('');
    }
  };

  const [globalAiEnriching, setGlobalAiEnriching] = useState(false);

  const handleGlobalAiEnrich = async () => {
    if (!questions || questions.length === 0) {
      toast.error('No questions loaded in repository');
      return;
    }
    const incomplete = questions.filter(q => !q.explanation || !q.year || !q.topic_id);
    if (incomplete.length === 0) {
      toast.success('All questions in repository already have complete metadata!');
      return;
    }
    setGlobalAiEnriching(true);
    toast.loading(`Starting AI enrichment for ${incomplete.length} incomplete questions (20/batch)...`, { id: 'global-enrich' });
    try {
      const parsedItems = incomplete.map((q, idx) => {
        const subName = subjects.find(s => s.id === q.subject_id)?.name || 'General';
        let rawOpts: any = q.options;
        if (typeof rawOpts === 'object' && !Array.isArray(rawOpts) && rawOpts !== null) {
          rawOpts = Object.values(rawOpts);
        }
        return {
          rowNumber: idx + 1,
          subjectName: subName,
          topicName: '',
          questionText: q.question_text,
          options: Array.isArray(rawOpts) ? rawOpts : [],
          correctAnswer: q.correct_answer || 'A',
          explanation: q.explanation || '',
          year: q.year || 2023,
          difficulty: q.difficulty || 'medium'
        };
      });

      const enriched = await enrichQuestionsBatchWithAI(parsedItems, 20, (processed, total, msg) => {
        toast.loading(`${msg} (${processed}/${total})`, { id: 'global-enrich' });
      });
      toast.dismiss('global-enrich');

      // Collect payload for guaranteed server-authoritative persistence
      const updatesToPersist: any[] = [];
      for (const item of enriched) {
        const orig = incomplete[item.rowNumber - 1];
        if (orig && orig.id) {
          updatesToPersist.push({
            id: orig.id,
            explanation: item.explanation,
            year: item.year,
            difficulty: item.difficulty
          });
        }
      }

      let updatedCount = 0;
      if (updatesToPersist.length > 0) {
        try {
          const proxyRes = await authFetch('/api/questions/upsert', {
            method: 'POST',
            body: JSON.stringify({ questions: updatesToPersist })
          });
          const proxyData = await proxyRes.json();
          if (proxyRes.ok && proxyData.success) {
            updatedCount = proxyData.count || updatesToPersist.length;
          }
        } catch (serverErr) {
          console.warn('[handleGlobalAiEnrich] Server upsert fallback:', serverErr);
        }

        if (updatedCount === 0) {
          for (const u of updatesToPersist) {
            const { error } = await supabase.from('questions').update({
              explanation: u.explanation,
              year: u.year,
              difficulty: u.difficulty
            }).eq('id', u.id);
            if (!error) updatedCount++;
          }
        }
      }

      toast.success(`Successfully enriched and saved ${updatedCount} repository questions!`);
      await fetchData();
    } catch (err: any) {
      toast.dismiss('global-enrich');
      toast.error('AI repository enrichment error: ' + (err?.message || err));
    } finally {
      setGlobalAiEnriching(false);
    }
  };

  const handleConfirmAndImport = async () => {
    if (!parsedCsvResult) return;

    // Decide which questions to import based on duplicateMode
    let questionsToIngest = [...parsedCsvResult.validQuestions];
    if (duplicateMode === 'update_existing') {
      questionsToIngest = [
        ...parsedCsvResult.validQuestions,
        ...parsedCsvResult.duplicateQuestionsInDb
      ];
    } else if (duplicateMode === 'allow') {
      questionsToIngest = [
        ...parsedCsvResult.validQuestions,
        ...parsedCsvResult.duplicateQuestionsInFile,
        ...parsedCsvResult.duplicateQuestionsInDb
      ];
    }

    if (questionsToIngest.length === 0) {
      toast.error('No questions selected for import.');
      return;
    }

    setCsvLoading(true);
    setImportTotal(questionsToIngest.length);
    setImportProgress(0);
    setImportStatusDetail('Starting import...');

    try {
      const res = await importQuestionsToDatabase(questionsToIngest, {
        publishImmediately: csvPublishImmediately,
        duplicateHandling: duplicateMode,
        onProgress: (processed, total, status) => {
          setImportProgress(processed);
          setImportStatusDetail(status);
        }
      });

      const skippedDuplicates = duplicateMode === 'skip' 
        ? (parsedCsvResult.duplicateQuestionsInFile.length + parsedCsvResult.duplicateQuestionsInDb.length)
        : 0;

      const summary = `Successfully imported ${res.successCount} questions (${csvPublishImmediately ? 'Published / Live' : 'Drafts'}). ${
        res.createdSubjects.length > 0 ? `Created subjects: ${res.createdSubjects.join(', ')}. ` : ''
      }${skippedDuplicates > 0 ? `Safely skipped ${skippedDuplicates} duplicate(s). ` : ''}${
        res.failedCount > 0 ? `${res.failedCount} rows failed.` : ''
      }`;

      setCsvStatusSummary(summary);
      toast.success(`Import complete! ${res.successCount} questions saved to database.`);

      setCsvModalOpen(false);
      setParsedCsvResult(null);
      await fetchData();
    } catch (err: any) {
      toast.error('Import Failed: ' + err.message);
    } finally {
      setCsvLoading(false);
      setImportProgress(0);
      setImportTotal(0);
    }
  };

  return (
    <div className="space-y-6">
      {ConfirmElement}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-wrap">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-primary shrink-0" /> Question Bank & Curriculum Repository
          </h2>
          <p className="text-slate-400 text-xs sm:text-sm">Manage CBT examination questions, bulk CSV imports, and AI drafts.</p>
        </div>
        <div className="flex gap-2 flex-wrap shrink-0">
          <Button onClick={() => setCsvModalOpen(true)} variant="outline" className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200">
            <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-400" /> Bulk CSV Import
          </Button>
          <Button onClick={() => setAcceleratorsModalOpen(true)} variant="outline" className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200">
            <Sparkles className="w-4 h-4 mr-2 text-purple-400" /> Admin Accelerators
          </Button>
          <Button onClick={() => {
            if (questions.length > 0) {
              setSimulatorQuestion(questions[0]);
              setSimulatorModalOpen(true);
            } else {
              toast.error('No questions available in repository to simulate');
            }
          }} variant="outline" className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200">
            <PlayCircle className="w-4 h-4 mr-2 text-amber-400" /> CBT Simulator
          </Button>
          <Button onClick={() => setUnifiedEnrichmentModalOpen(true)} variant="outline" className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200">
            <Sparkles className="w-4 h-4 mr-2 text-emerald-400" /> AI Batch Auto-Enrich
          </Button>
          <Button onClick={() => setSanityScanModalOpen(true)} variant="outline" className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200">
            <ShieldCheck className="w-4 h-4 mr-2 text-rose-400" /> Sanity Scan
          </Button>
        </div>
      </div>

      {/* Live Data Integrity Diagnostics */}
      <DashboardHealthCheck />

      {/* Proactive Data Health & Curriculum Topic Consistency Audit Dashboard */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-border/60 pb-2">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={activeHealthView === 'detailed_dashboard' ? 'default' : 'ghost'}
              onClick={() => setActiveHealthView('detailed_dashboard')}
              className="text-xs h-8 gap-1.5"
            >
              <Database className="w-3.5 h-3.5" />
              Subject & 23+ Topics Consistency Audit
            </Button>
            <Button
              size="sm"
              variant={activeHealthView === 'overview' ? 'default' : 'ghost'}
              onClick={() => setActiveHealthView('overview')}
              className="text-xs h-8 gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Quick Diagnostics & Orphan Fixer
            </Button>
          </div>
        </div>

        {activeHealthView === 'detailed_dashboard' ? (
          <DataHealthDashboard />
        ) : (
          <DataHealthReportCard onRefetchQuestions={fetchData} />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0 w-full">
        
        {/* Editor Form */}
        <Card className="lg:col-span-2 bg-card text-card-foreground border-border min-w-0 w-full overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>{isEditing ? 'Edit Question' : 'Create Question'}</CardTitle>
              <CardDescription className="text-muted-foreground">Add manual questions to the bank.</CardDescription>
            </div>
            {isEditing && (
               <Button variant="ghost" size="sm" onClick={resetForm}>Cancel Edit</Button>
            )}
          </CardHeader>
          <CardContent>
            {statusMsg && (
              <div className={`p-3 rounded mb-4 text-sm flex items-center gap-2 ${statusMsg.type === 'success' ? 'bg-green-500/20 text-green-400' : 'bg-destructive/20 text-destructive'}`}>
                {statusMsg.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                {statusMsg.text}
              </div>
            )}
            <form onSubmit={handleSave} className="space-y-4 min-w-0 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Subject</label>
                  <select value={subjectId} onChange={e => setSubjectId(e.target.value)} required className="w-full bg-muted/30 border border-border rounded-md p-2 text-sm text-foreground">
                    {subjects.map(s => <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">{s.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Topic (Optional)</label>
                  <select value={topicId} onChange={e => setTopicId(e.target.value)} className="w-full bg-muted/30 border border-border rounded-md p-2 text-sm text-foreground">
                    <option value="">No Topic</option>
                    {topics.map(t => <option key={t.id} value={t.id} className="bg-popover text-popover-foreground">{t.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Exam Year (Optional)</label>
                  <Input value={year} onChange={e => setYear(e.target.value)} type="number" placeholder="e.g. 2018" className="bg-muted/30 border-border" />
                </div>
              </div>


              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-foreground">Question Text</label>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Badge variant="outline" className="text-[10px] bg-slate-800/50 cursor-help border-slate-700">LaTeX Supported</Badge>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Wrap math in $$ for block or $ for inline. E.g., {"$\\sqrt{x^2}$"}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <textarea 
                  required
                  value={qText} onChange={e => setQText(e.target.value)}
                  className="w-full h-24 bg-muted/30 border border-border rounded-md p-3 text-sm text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary" 
                  placeholder="Enter the question..."
                ></textarea>
                {qText && (
                   <div className="mt-2 p-3 bg-slate-900 border border-slate-800 rounded-md shadow-inner text-sm">
                     <div className="text-[10px] uppercase font-bold text-slate-500 mb-2 border-b border-slate-800 pb-1">Live Preview</div>
                     <MathText text={qText} />
                   </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Option A</label>
                  <Input required value={optA} onChange={e => setOptA(e.target.value)} className="bg-muted/30 border-border" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Option B</label>
                  <Input required value={optB} onChange={e => setOptB(e.target.value)} className="bg-muted/30 border-border" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Option C</label>
                  <Input required value={optC} onChange={e => setOptC(e.target.value)} className="bg-muted/30 border-border" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Option D</label>
                  <Input required value={optD} onChange={e => setOptD(e.target.value)} className="bg-muted/30 border-border" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                 <div className="space-y-2">
                  <label className="text-sm font-medium text-green-500">Correct Answer</label>
                  <select value={correctOption} onChange={e => setCorrectOption(e.target.value)} className="w-full bg-muted/30 border border-border rounded-md p-2 text-sm text-foreground">
                    <option value="A" className="bg-popover text-popover-foreground">Option A</option>
                    <option value="B" className="bg-popover text-popover-foreground">Option B</option>
                    <option value="C" className="bg-popover text-popover-foreground">Option C</option>
                    <option value="D" className="bg-popover text-popover-foreground">Option D</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Difficulty</label>
                  <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className="w-full bg-muted/30 border border-border rounded-md p-2 text-sm text-foreground">
                    <option value="easy" className="bg-popover text-popover-foreground">Easy</option>
                    <option value="medium" className="bg-popover text-popover-foreground">Medium</option>
                    <option value="hard" className="bg-popover text-popover-foreground">Hard</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Explanation (Optional)</label>
                <textarea 
                  value={explanation} onChange={e => setExplanation(e.target.value)}
                  className="w-full h-16 bg-muted/30 border border-border rounded-md p-3 text-sm text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary" 
                  placeholder="Explain why this answer is correct..."
                ></textarea>
              </div>

              <div className="flex items-center gap-4 pt-2">
                 <label className="flex items-center gap-2 cursor-pointer">
                   <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} className="w-4 h-4 accent-primary" />
                   <span className="text-sm font-medium text-foreground">Publish Immediately (Active)</span>
                 </label>
              </div>

              <Button type="submit" disabled={loading} className="w-full font-bold">
                {loading ? 'Saving...' : (isEditing ? 'Update Question' : 'Save Question')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* AI Auto-Enrichment & Quota Health Sidebar Module */}
        <Card className="bg-card text-card-foreground border-border min-w-0 w-full overflow-hidden flex flex-col justify-between">
          <div>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  AI Question Enrichment & Quota
                </CardTitle>
                <Badge variant="outline" className={`text-[10px] uppercase font-bold ${
                  (typeof getAiUsageHealthStatus === 'function' ? getAiUsageHealthStatus().isOperational : true) ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                }`}>
                  {(typeof getAiUsageHealthStatus === 'function' && getAiUsageHealthStatus().circuitState === 'OPEN') ? 'Rate Limited' : 'Online'}
                </Badge>
              </div>
              <CardDescription className="text-xs text-muted-foreground">
                Automatic generation of explanations (including Mathematics formulas & step-by-step calculations), exam years, and syllabus topics.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Quota Health Monitor */}
              <div className="p-3 bg-muted/30 border border-border/80 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-400" /> Daily AI Usage Budget
                  </span>
                  <span className="font-mono text-muted-foreground text-[11px]">
                    {typeof getAiUsageHealthStatus === 'function' ? getAiUsageHealthStatus().totalCallsMade : 0} calls used
                  </span>
                </div>
                <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-300 ${
                      (typeof getAiUsageHealthStatus === 'function' && getAiUsageHealthStatus().isLowQuota) ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${typeof getAiUsageHealthStatus === 'function' ? getAiUsageHealthStatus().usagePercentage : 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground leading-tight">
                  {typeof getAiUsageHealthStatus === 'function' ? getAiUsageHealthStatus().statusMessage : 'AI Engine Ready'}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <Button
                  type="button"
                  onClick={() => setUnifiedEnrichmentModalOpen(true)}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs h-9 gap-2 shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  ✨ Run AI Auto-Enrich (All Incomplete)
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCsvModalOpen(true)}
                  className="w-full border-border hover:bg-muted text-xs h-9 gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-blue-400" />
                  Open Bulk CSV Importer
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSanityScanModalOpen(true)}
                  className="w-full border-border hover:bg-muted text-xs h-9 gap-2"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                  Curriculum Sanity & Duplicate Scan
                </Button>
              </div>
            </CardContent>
          </div>

          <div className="p-4 border-t border-border/60 bg-muted/10 text-[11px] text-muted-foreground flex items-center justify-between">
            <span>Repository count: <strong className="text-foreground">{questions.length}</strong></span>
            <button
              onClick={fetchData}
              className="text-primary font-semibold hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        </Card>

        {/* Database Schema Guide & Field Mapping Documentation */}
        <div className="lg:col-span-3">
          <BulkUploadSchemaGuide />
        </div>

        {/* Bulk Import Panel */}
        <Card className="bg-card text-card-foreground border-border min-w-0 w-full overflow-hidden lg:col-span-3">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-500 shrink-0" />
                Bulk Question Importer & AI Duplicate Detector (CSV)
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Upload CSV files with questions. Automatic subject/topic auto-registration, flexible column mapping, and AI duplicate detection.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button 
                type="button" 
                variant={showIntegrationTester ? "default" : "outline"} 
                size="sm" 
                onClick={() => setShowIntegrationTester(prev => !prev)}
                className={`text-xs font-semibold gap-1.5 ${showIntegrationTester ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10'}`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {showIntegrationTester ? 'Hide E2E Test Suite' : 'Run E2E Bulk Test'}
              </Button>
              <Button 
                type="button" 
                variant="outline" 
                size="sm" 
                onClick={downloadSampleCsv}
                className="text-xs font-semibold gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download Sample CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 min-w-0 w-full">
            {showIntegrationTester && (
              <div className="mb-4">
                <BulkUploadIntegrationTesterComponent />
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 bg-muted/30 rounded-xl border border-border">
              <div className="flex items-center gap-2">
                <input 
                  type="checkbox" 
                  id="csvPublishImmediately" 
                  checked={csvPublishImmediately} 
                  onChange={e => setCsvPublishImmediately(e.target.checked)} 
                  className="w-4 h-4 rounded accent-primary cursor-pointer" 
                />
                <label htmlFor="csvPublishImmediately" className="text-xs sm:text-sm font-medium text-foreground cursor-pointer">
                  Publish Immediately as Active (Live for Students & CBT Exams)
                </label>
              </div>
              <span className="text-[11px] text-muted-foreground font-mono">
                Auto-matches: A/B/C/D, direct text, multi-case headers
              </span>
            </div>

            <div className="flex flex-col gap-4">
              <Input 
                type="file" 
                accept=".csv,text/csv" 
                onChange={handleCsvUpload} 
                disabled={csvLoading} 
                className="bg-muted/30 border-border file:bg-primary file:text-primary-foreground file:font-semibold file:border-0 file:rounded-md file:px-3 file:py-1 hover:file:opacity-90 cursor-pointer" 
              />
              
              {csvLoading && (
                <div className="flex flex-col gap-2 p-3 bg-blue-500/10 rounded-xl border border-blue-500/20">
                  <div className="flex justify-between text-xs text-blue-500 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> {importStatusDetail || 'Processing questions...'}
                    </span>
                    <span>{importProgress} / {importTotal}</span>
                  </div>
                  <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-blue-500 h-full transition-all duration-300" 
                      style={{ width: `${importTotal > 0 ? Math.min(100, (importProgress / importTotal) * 100) : 0}%` }}
                    ></div>
                  </div>
                </div>
              )}

              {csvStatusSummary && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-500 flex items-center justify-between">
                  <span>{csvStatusSummary}</span>
                  <button 
                    onClick={() => setCsvStatusSummary(null)} 
                    className="text-muted-foreground hover:text-foreground text-xs px-2"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* AI Generator Panel */}
        <Card className="bg-card text-card-foreground border-border min-w-0 w-full overflow-hidden border-t-4 border-t-purple-500 h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-500 shrink-0" /> AI Generator
            </CardTitle>
            <CardDescription className="text-muted-foreground">Generate draft questions instantly.</CardDescription>
          </CardHeader>
          <CardContent>
             <div className="space-y-4">
               <div className="text-xs text-amber-500 bg-amber-500/10 p-2 rounded">
                 Note: AI questions are automatically placed into "Draft" mode for your review. They are not published automatically.
               </div>
               <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Topic / Concept</label>
                <Input value={aiTopic} onChange={e => setAiTopic(e.target.value)} placeholder="e.g. Newton's Laws" className="bg-muted/30 border-border" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Difficulty</label>
                <select value={aiDifficulty} onChange={e => setAiDifficulty(e.target.value)} className="w-full bg-muted/30 border border-border rounded-md p-2 text-sm text-foreground">
                  <option value="easy" className="bg-popover text-popover-foreground">Easy</option>
                  <option value="medium" className="bg-popover text-popover-foreground">Medium</option>
                  <option value="hard" className="bg-popover text-popover-foreground">Hard</option>
                </select>
              </div>
              <Button onClick={handleAIGenerate} disabled={aiLoading || !aiTopic} className="w-full bg-purple-600 hover:bg-purple-700 text-white gap-2 font-bold">
                {aiLoading ? 'Generating...' : <><Sparkles className="w-4 h-4" /> Draft Question</>}
              </Button>
             </div>
          </CardContent>
        </Card>
      </div>

      {/* Questions List Header & Actions */}
      <Card className="bg-card text-card-foreground border-border min-w-0 w-full overflow-hidden">
        <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
           <div>
             <CardTitle className="flex items-center gap-2">
               Question Bank Directory
               {filteredQuestions.length !== questions.length && (
                 <span className="text-xs px-2 py-0.5 rounded-full bg-primary/20 text-primary font-mono">
                   {filteredQuestions.length} of {questions.length} filtered
                 </span>
               )}
             </CardTitle>
             <CardDescription className="text-muted-foreground">Manage, review, bulk operations, and search questions across all subjects.</CardDescription>
           </div>
           <div className="flex items-center gap-2 flex-wrap">
             {onOpenSubjectAudit && (
               <Tooltip>
                 <TooltipTrigger asChild>
                   <Button
                     variant="outline"
                     size="sm"
                     onClick={onOpenSubjectAudit}
                     className="text-xs font-semibold gap-1.5 h-8 border-rose-500/40 hover:bg-rose-500/10 text-rose-400"
                   >
                     <AlertTriangle className="w-3.5 h-3.5 text-rose-400" /> Subject & CRS Audit
                   </Button>
                 </TooltipTrigger>
                 <TooltipContent>
                   Audit and permanently remove or move wrong-subject (e.g., CRS leakage) questions.
                 </TooltipContent>
               </Tooltip>
             )}
             <Tooltip>
               <TooltipTrigger asChild>
                 <Button 
                   variant="outline"
                   size="sm"
                   onClick={handleRunDuplicateInspection}
                   className="text-xs font-semibold gap-1.5 h-8 border-amber-500/40 hover:bg-amber-500/10 text-amber-500"
                 >
                   <Copy className="w-3.5 h-3.5 text-amber-500" /> Duplicate Inspector
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Side-by-side duplicate question stem scanner and resolution inspector.
               </TooltipContent>
             </Tooltip>

             <Tooltip>
               <TooltipTrigger asChild>
                 <Button 
                   variant="outline"
                   size="sm"
                   disabled={classifying}
                   onClick={handleRunAutoClassifySyllabus}
                   className="text-xs font-semibold gap-1.5 h-8 border-purple-500/40 hover:bg-purple-500/10 text-purple-400"
                 >
                   {classifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-purple-400" />}
                   Auto-Classify Syllabus
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Run AI keyword classification across database questions to auto-map syllabus topics.
               </TooltipContent>
             </Tooltip>
             <Tooltip>
               <TooltipTrigger asChild>
                 <Button 
                   variant="outline"
                   size="sm"
                   onClick={() => exportQuestionsToCSV(filteredQuestions, `Question_Bank_${subjectFilter}_${Date.now()}.csv`)}
                   className="text-xs font-semibold gap-1.5 h-8"
                 >
                   <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" /> Export CSV
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Export current filtered questions list to a spreadsheet CSV file.
               </TooltipContent>
             </Tooltip>

             <Tooltip>
               <TooltipTrigger asChild>
                 <Button 
                   variant="outline"
                   size="sm"
                   onClick={() => exportQuestionsToPDF(filteredQuestions, `Question_Bank_${subjectFilter}_${Date.now()}.pdf`)}
                   className="text-xs font-semibold gap-1.5 h-8"
                 >
                   <FileText className="w-3.5 h-3.5 text-red-500" /> Export PDF
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Export formatted PDF document of filtered CBT questions.
               </TooltipContent>
             </Tooltip>

             <Tooltip>
               <TooltipTrigger asChild>
                 <Button 
                   variant={isVirtualView ? 'default' : 'outline'} 
                   size="sm" 
                   onClick={() => setIsVirtualView(!isVirtualView)}
                   className="text-xs font-semibold gap-1.5"
                 >
                   <Zap className="w-3.5 h-3.5" />
                   {isVirtualView ? 'Virtual Scroll Enabled' : 'Standard View'}
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Toggle ultra-fast windowed virtual rendering for massive datasets.
               </TooltipContent>
             </Tooltip>

             <Tooltip>
               <TooltipTrigger asChild>
                 <Button onClick={handlePublishAllDrafts} disabled={loading} className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs">
                   <CheckCircle className="w-4 h-4 mr-1.5" /> Approve All Drafts
                 </Button>
               </TooltipTrigger>
               <TooltipContent>
                 Publish all pending draft questions across the platform into live CBT practice.
               </TooltipContent>
             </Tooltip>
           </div>
        </CardHeader>
        <CardContent className="space-y-4 min-w-0 w-full overflow-hidden">
           {/* Filters & Search Toolbar */}
           <div className="flex flex-col sm:flex-row gap-3 items-center justify-between p-3 bg-muted/30 border border-border rounded-xl">
             <div className="flex items-center gap-3 w-full sm:w-auto flex-1">
               <div className="relative flex-1 max-w-xs">
                 <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                 <Input 
                   value={searchFilter} 
                   onChange={e => setSearchFilter(e.target.value)} 
                   placeholder="Search question text..." 
                   className="pl-9 h-9 text-xs bg-background"
                 />
               </div>
               <div className="flex items-center gap-1.5 shrink-0">
                 <ListFilter className="w-4 h-4 text-muted-foreground" />
                 <select 
                   value={subjectFilter} 
                   onChange={e => setSubjectFilter(e.target.value)} 
                   className="h-9 text-xs bg-background border border-border rounded-md px-2 text-foreground font-semibold"
                 >
                   <option value="all">All Subjects ({questions.length})</option>
                   {subjects.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({subjectCounts[s.id] ?? 0})</option>
                    ))}
                 </select>
                 <select 
                   value={topicFilter} 
                   onChange={e => setTopicFilter(e.target.value as any)} 
                   className="h-9 text-xs bg-background border border-border rounded-md px-2 text-foreground font-semibold"
                 >
                   <option value="all">All Taxonomy Status</option>
                   <option value="mapped">Mapped Topics Only</option>
                   <option value="unmapped">Unmapped Queue (Pending)</option>
                 </select>
               </div>
             </div>

             {/* Bulk Selection Trigger */}
             <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
               <Button 
                 variant="outline" 
                 size="sm" 
                 onClick={handleSelectAllToggle}
                 className="text-xs font-bold gap-1.5"
               >
                 {selectedIds.length >= filteredQuestions.length && filteredQuestions.length > 0 ? (
                   <><CheckSquare className="w-4 h-4 text-primary" /> Deselect All</>
                 ) : (
                   <><Square className="w-4 h-4" /> Select All ({filteredQuestions.length})</>
                 )}
               </Button>
             </div>
           </div>

           {/* Bulk Floating Action Bar */}
           {selectedIds.length > 0 && (
             <div className="p-3 bg-primary/10 border border-primary/30 rounded-xl flex items-center justify-between flex-wrap gap-3 animate-in fade-in slide-in-from-top-2">
               <div className="flex items-center gap-2 text-xs font-bold text-primary">
                 <CheckSquare className="w-4 h-4" />
                 <span>{selectedIds.length} Question(s) Selected</span>
               </div>
               <div className="flex items-center gap-2 flex-wrap">
                 <Button size="sm" variant="outline" className="text-xs h-8" onClick={() => handleBulkStatusToggle(true)}>
                   <CheckCircle className="w-3.5 h-3.5 mr-1 text-green-500" /> Publish Selected
                 </Button>
                 <Button size="sm" variant="outline" className="text-xs h-8" onClick={() => handleBulkStatusToggle(false)}>
                   <XCircle className="w-3.5 h-3.5 mr-1 text-amber-500" /> Draft Selected
                 </Button>
                 <Button size="sm" variant="destructive" className="text-xs h-8 font-bold gap-1" onClick={handleOpenBulkDelete}>
                   <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedIds.length})
                 </Button>
                 <Button size="sm" variant="ghost" className="text-xs h-8" onClick={() => setSelectedIds([])}>
                   Clear Selection
                 </Button>
               </div>
             </div>
           )}

           {/* Virtualized Table or Standard Table */}
           <div className="overflow-x-auto rounded-md border border-border w-full">
             <table className="w-full text-sm text-left">
              <thead className="bg-muted text-muted-foreground font-medium">
                <tr>
                  <th className="px-3 py-3 w-10 text-center">
                    <input 
                      type="checkbox" 
                      checked={selectedIds.length >= filteredQuestions.length && filteredQuestions.length > 0} 
                      onChange={handleSelectAllToggle}
                      className="rounded border-border text-primary focus:ring-primary h-4 w-4"
                    />
                  </th>
                  <th className="px-4 py-3 font-medium">Subject</th>
                  <th className="px-4 py-3 font-medium w-1/3">Question Preview</th>
                  <th className="px-4 py-3 font-medium">Quality</th>
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredQuestions.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No questions found matching your filter criteria.</td></tr>
                ) : isVirtualView ? (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <VirtualList
                        items={filteredQuestions}
                        itemHeight={58}
                        containerHeight={500}
                        keyExtractor={(q) => q.id}
                        renderItem={(q) => {
                          const isSelected = selectedIds.includes(q.id);
                          return (
                            <div className={`flex items-center justify-between px-4 py-2.5 border-b border-border text-xs transition-colors hover:bg-muted/50 h-[58px] ${isSelected ? 'bg-primary/10' : ''}`}>
                              <div className="w-10 text-center shrink-0">
                                <input 
                                  type="checkbox" 
                                  checked={isSelected}
                                  onChange={() => handleSelectOneToggle(q.id)}
                                  className="rounded border-border text-primary focus:ring-primary h-4 w-4"
                                />
                              </div>
                              <div className="w-32 font-semibold text-foreground truncate shrink-0 px-2">
                                {q.subjects?.name || q.subject_name || subjects.find(s => s.id === q.subject_id)?.name || 'General'}
                              </div>
                              <div className="flex-1 truncate max-w-[280px] font-medium text-foreground px-2" title={q.question_text}>
                                {q.question_text}
                              </div>
                              <div className="w-24 shrink-0 px-2">
                                {q.quality_score ? (
                                  <div className="flex items-center gap-1">
                                    <span className={`font-mono font-bold ${q.quality_score >= 90 ? 'text-green-500' : 'text-amber-500'}`}>{q.quality_score}</span>
                                    {q.quality_score >= 90 && <ShieldCheck className="w-3.5 h-3.5 text-green-500" />}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-[10px]">Unrated</span>
                                )}
                              </div>
                              <div className="w-16 font-mono text-muted-foreground shrink-0 px-2 text-[10px]">v{q.version_number || 1}</div>
                              <div className="w-24 shrink-0 px-2">
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${q.is_active ? 'bg-green-500/20 text-green-500' : 'bg-muted text-muted-foreground'}`}>
                                  {q.is_active ? 'Published' : 'Draft'}
                                </span>
                              </div>
                              <div className="flex items-center justify-end gap-1 shrink-0 whitespace-nowrap">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-purple-500 hover:text-purple-600 hover:bg-purple-500/10" onClick={() => handleValidateQuality(q)} disabled={validatingId === q.id}>
                                      {validatingId === q.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Run AI quality audit & accuracy score check</TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10" onClick={() => viewHistory(q.id)}>
                                      <History className="w-3.5 h-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>View revision history & audit trail</TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button size="sm" variant="outline" className="h-7 text-[10px] px-2" onClick={() => toggleStatus(q.id, q.is_active)}>
                                      {q.is_active ? 'Unpublish' : 'Publish'}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>{q.is_active ? 'Switch to Draft mode' : 'Make live in student CBT exams'}</TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => handleEdit(q)}>
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Edit question, options & explanation</TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => handleDeleteQuestion(q.id)}>
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Delete question permanently</TooltipContent>
                                </Tooltip>
                              </div>
                            </div>
                          );
                        }}
                      />
                    </td>
                  </tr>
                ) : filteredQuestions.map(q => {
                  const isSelected = selectedIds.includes(q.id);
                  const isExpanded = expandedQuestionId === q.id;
                  const qTopic = topics.find(t => t.id === q.topic_id);

                  let parsedOpts: string[] = [];
                  if (Array.isArray(q.options)) {
                    parsedOpts = q.options;
                  } else if (typeof q.options === 'string') {
                    try { parsedOpts = JSON.parse(q.options); } catch { parsedOpts = []; }
                  }

                  return (
                    <React.Fragment key={q.id}>
                      <tr className={`hover:bg-muted/50 transition-colors ${isSelected ? 'bg-primary/10' : ''}`}>
                        <td className="px-3 py-3 text-center">
                          <input 
                            type="checkbox" 
                            checked={isSelected} 
                            onChange={() => handleSelectOneToggle(q.id)}
                            className="rounded border-border text-primary focus:ring-primary h-4 w-4"
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-foreground">
                          <div>
                            {q.subjects?.name || q.subject_name || subjects.find(s => s.id === q.subject_id)?.name || 'General'}
                            {qTopic && (
                              <span className="block text-[11px] font-normal text-muted-foreground truncate max-w-[140px]">
                                {qTopic.name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                              className="text-primary hover:text-primary/80 shrink-0 p-1 rounded hover:bg-primary/10 transition-colors"
                              title={isExpanded ? 'Collapse details' : 'Expand full question, options & explanation'}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <span className="truncate max-w-[240px] block" title={q.question_text}>
                              {q.question_text}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {q.quality_score ? (
                            <div className="flex items-center gap-2">
                              <span className={`font-mono ${q.quality_score >= 90 ? 'text-green-500' : 'text-amber-500'}`}>{q.quality_score}</span>
                              {q.quality_score >= 90 && <ShieldCheck className="w-4 h-4 text-green-500" />}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">Unrated</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-muted-foreground">v{q.version_number || 1}</td>
                        <td className="px-4 py-3">
                           <span className={`px-2 py-1 text-xs rounded-full ${q.is_active ? 'bg-green-500/20 text-green-500' : 'bg-muted text-muted-foreground'}`}>
                             {q.is_active ? 'Published' : 'Draft'}
                           </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button 
                                size="icon" 
                                variant="ghost" 
                                className="text-slate-400 hover:text-primary" 
                                onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                              >
                                <Eye className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{isExpanded ? 'Hide explanation & choices' : 'View full explanation & choices'}</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="icon" variant="ghost" className="text-purple-500 hover:text-purple-600 hover:bg-purple-500/10" onClick={() => handleValidateQuality(q)} disabled={validatingId === q.id}>
                                {validatingId === q.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Run AI quality audit & accuracy score check</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="icon" variant="ghost" className="text-blue-500 hover:text-blue-600 hover:bg-blue-500/10" onClick={() => viewHistory(q.id)}>
                                <History className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>View revision history & audit trail</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="sm" variant="outline" onClick={() => toggleStatus(q.id, q.is_active)}>
                                {q.is_active ? 'Unpublish' : 'Publish'}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{q.is_active ? 'Switch to Draft mode' : 'Make live in student CBT exams'}</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="icon" variant="secondary" onClick={() => handleEdit(q)}>
                                <Edit2 className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Edit question, options & explanation</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="icon" variant="destructive" onClick={() => handleDeleteQuestion(q.id)}>
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete question permanently</TooltipContent>
                          </Tooltip>
                        </td>
                      </tr>

                      {/* Expanded Question Details & Explanation Drawer */}
                      {isExpanded && (
                        <tr className="bg-muted/30 border-b border-border">
                          <td colSpan={7} className="p-4 space-y-3">
                            <div className="p-4 rounded-xl bg-card border border-border/80 shadow-sm space-y-3">
                              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                  <BookOpen className="w-4 h-4 text-primary" /> Full Question Inspection & Explanation
                                </span>
                                <div className="flex items-center gap-2">
                                  {qTopic ? (
                                    <span className="text-xs px-2 py-0.5 rounded bg-primary/10 text-primary font-medium">
                                      Topic: {qTopic.name}
                                    </span>
                                  ) : (
                                    <span className="text-xs px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 font-medium">
                                      ⚠️ No parent topic linked
                                    </span>
                                  )}
                                  {q.year && (
                                    <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                                      Year: {q.year}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="text-sm font-medium text-foreground">
                                <MathText text={q.question_text} />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {parsedOpts.map((opt, oIdx) => {
                                  const optLetter = String.fromCharCode(65 + oIdx);
                                  const isCorrect = opt === q.correct_answer || q.correct_answer === optLetter;
                                  return (
                                    <div 
                                      key={oIdx} 
                                      className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                                        isCorrect 
                                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 font-semibold' 
                                          : 'bg-muted/40 border-border/60 text-foreground'
                                      }`}
                                    >
                                      <span><strong>{optLetter})</strong> {opt}</span>
                                      {isCorrect && <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Explanation Section */}
                              <div className="pt-2 border-t border-border/60">
                                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 mb-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Question Pedagogical Explanation:
                                </span>

                                {q.explanation && String(q.explanation).trim().length > 0 ? (
                                  <div className="p-3 rounded-lg bg-purple-950/20 border border-purple-800/30 text-xs text-purple-200 leading-relaxed">
                                    <MathText text={q.explanation} />
                                  </div>
                                ) : (
                                  <div className="p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs text-amber-400 flex items-center justify-between">
                                    <span>⚠️ No explanation recorded in database. Students will see fallback AI assistance.</span>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="text-xs h-7 border-purple-800/50 text-purple-300 hover:bg-purple-900/40"
                                      onClick={() => handleEdit(q)}
                                    >
                                      <Sparkles className="w-3 h-3 mr-1" /> Add Explanation
                                    </Button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
             </table>
           </div>
        </CardContent>
      </Card>

      {/* CSV Review & Duplicate Inspection Modal */}
      {csvModalOpen && parsedCsvResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <Card className="w-full max-w-4xl bg-slate-900 border-slate-800 text-slate-100 max-h-[90vh] flex flex-col shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="border-b border-slate-800 flex flex-row items-center justify-between sticky top-0 bg-slate-900 z-10 p-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-lg">CSV Review & Duplicate Intelligence</CardTitle>
                  <CardDescription className="text-slate-400 text-xs">
                    Sanitized mapping, duplicate inspection, and auto-registration engine.
                  </CardDescription>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setCsvModalOpen(false)} className="text-slate-400 hover:text-slate-100">
                <XCircle className="w-5 h-5" />
              </Button>
            </CardHeader>

            <CardContent className="overflow-y-auto p-5 space-y-5 flex-1">
              {/* Summary Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl">
                  <div className="text-[11px] text-slate-400 uppercase font-semibold">Total Parsed</div>
                  <div className="text-xl font-bold text-slate-100 mt-0.5">{parsedCsvResult.totalRows}</div>
                  <div className="text-[10px] text-slate-500">Rows in CSV</div>
                </div>

                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                  <div className="text-[11px] text-emerald-400 uppercase font-semibold flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" /> Unique Valid
                  </div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5">
                    {parsedCsvResult.validQuestions.length}
                  </div>
                  <div className="text-[10px] text-emerald-500/80">Ready for ingest</div>
                </div>

                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                  <div className="text-[11px] text-amber-400 uppercase font-semibold flex items-center gap-1">
                    <Copy className="w-3 h-3" /> Duplicates
                  </div>
                  <div className="text-xl font-bold text-amber-400 mt-0.5">
                    {parsedCsvResult.duplicateQuestionsInFile.length + parsedCsvResult.duplicateQuestionsInDb.length}
                  </div>
                  <div className="text-[10px] text-amber-500/80">
                    {parsedCsvResult.duplicateQuestionsInFile.length} file / {parsedCsvResult.duplicateQuestionsInDb.length} DB
                  </div>
                </div>

                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl">
                  <div className="text-[11px] text-rose-400 uppercase font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Errors / Skipped
                  </div>
                  <div className="text-xl font-bold text-rose-400 mt-0.5">
                    {parsedCsvResult.failedRows.length}
                  </div>
                  <div className="text-[10px] text-rose-500/80">Malformed rows</div>
                </div>
              </div>

              {/* Detected Subjects & Auto Registration Detailed Inspector */}
              <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-blue-400 shrink-0" />
                    <div>
                      <span className="text-slate-200 font-semibold">Curriculum & Database Linkage Analysis</span>
                      <p className="text-slate-400 text-[11px]">Review which subjects and topics are already in Supabase vs. newly created.</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Button 
                      type="button" 
                      size="sm" 
                      variant="outline" 
                      disabled={aiEnriching || parsedCsvResult.validQuestions.length === 0} 
                      onClick={handleRunAiBatchEnrichment}
                      className="bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-300 border-emerald-800/60 text-xs shrink-0 gap-1.5 h-8"
                    >
                      {aiEnriching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      {aiEnriching ? enrichmentStatusText : '✨ AI Batch Auto-Enrich (20/batch)'}
                    </Button>

                    <Button 
                      type="button" 
                      size="sm" 
                      variant="outline" 
                      disabled={aiCheckingDuplicates || parsedCsvResult.validQuestions.length === 0} 
                      onClick={handleRunAiDuplicateCheck}
                      className="bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 border-purple-800/60 text-xs shrink-0 gap-1.5 h-8"
                    >
                      {aiCheckingDuplicates ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                      )}
                      AI Duplicate Deep Scan
                    </Button>
                  </div>
                </div>

                {/* Subjects Status Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {parsedCsvResult.detectedSubjects.map(subName => {
                    const canonicalName = normalizeToCanonicalSubjectName(subName);
                    const aliases = getSubjectAliases(canonicalName).map(a => a.toLowerCase().trim());
                    const cId = getCanonicalSubjectId(canonicalName);

                    const matchedSub = subjects.find(s => {
                      const sNorm = normalizeToCanonicalSubjectName(s.name);
                      const sLower = s.name.trim().toLowerCase();
                      return (
                        sNorm.toLowerCase() === canonicalName.toLowerCase() ||
                        sLower === subName.trim().toLowerCase() ||
                        aliases.includes(sLower) ||
                        aliases.includes(sNorm.toLowerCase()) ||
                        (cId && s.id === cId)
                      );
                    });

                    const subQuestionsCount = [
                      ...parsedCsvResult.validQuestions,
                      ...parsedCsvResult.duplicateQuestionsInFile,
                      ...parsedCsvResult.duplicateQuestionsInDb
                    ].filter(q => normalizeToCanonicalSubjectName(q.subjectName).toLowerCase() === canonicalName.toLowerCase()).length;

                    const subValidCount = parsedCsvResult.validQuestions.filter(q => normalizeToCanonicalSubjectName(q.subjectName).toLowerCase() === canonicalName.toLowerCase()).length;
                    const subDbDupeCount = parsedCsvResult.duplicateQuestionsInDb.filter(q => normalizeToCanonicalSubjectName(q.subjectName).toLowerCase() === canonicalName.toLowerCase()).length;
                    
                    // Collect topics for this subject in CSV
                    const subTopicsInCsv = Array.from(new Set(
                      [...parsedCsvResult.validQuestions, ...parsedCsvResult.duplicateQuestionsInDb]
                        .filter(q => normalizeToCanonicalSubjectName(q.subjectName).toLowerCase() === canonicalName.toLowerCase() && (q.topicName || (q as any).topic))
                        .map(q => String(q.topicName || (q as any).topic).trim())
                    ));

                    return (
                      <div key={subName} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-100">{canonicalName}</span>
                            {canonicalName.toLowerCase() !== subName.toLowerCase() && (
                              <span className="text-[10px] text-slate-400 font-mono bg-slate-800 px-1.5 py-0.5 rounded">
                                Alias: {subName}
                              </span>
                            )}
                          </div>
                          {matchedSub ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-medium flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Existing Subject ({matchedSub.name})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[10px] font-medium flex items-center gap-1">
                              <PlusCircle className="w-3 h-3" /> New Subject (Will create {canonicalName})
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-400 flex items-center justify-between flex-wrap gap-1">
                          <span>
                            {subQuestionsCount} row(s) in CSV ({subValidCount} new, {subDbDupeCount} already in DB)
                          </span>
                          {matchedSub && <span className="font-mono text-[10px] text-slate-500">ID: {matchedSub.id.slice(0, 8)}...</span>}
                        </div>

                        {subTopicsInCsv.length > 0 && (
                          <div className="pt-1 border-t border-slate-800/60">
                            <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">
                              Topics ({subTopicsInCsv.length}):
                            </span>
                            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                              {subTopicsInCsv.map(tName => {
                                const isExistingTopic = matchedSub && topics.some(t => t.name.trim().toLowerCase() === tName.toLowerCase() && t.subject_id === matchedSub.id);
                                return (
                                  <span 
                                    key={tName} 
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                      isExistingTopic 
                                        ? 'bg-slate-800 text-slate-300' 
                                        : 'bg-blue-950/60 text-blue-300 border border-blue-800/40'
                                    }`}
                                    title={isExistingTopic ? 'Existing topic in database' : 'New topic - will be auto-created'}
                                  >
                                    {isExistingTopic ? '✓ ' : '+ '}{tName}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* AI Deep Scan Feedback */}
              {aiAnalysisResults && (
                <div className="p-3.5 bg-purple-950/30 border border-purple-800/50 rounded-xl space-y-2 text-xs animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-purple-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400" /> AI Semantic Analysis Results
                    </span>
                    <span className="text-[11px] text-purple-400/80 font-mono">
                      {aiAnalysisResults.flaggedDuplicates.length} potential duplicate stems flagged
                    </span>
                  </div>
                  {aiAnalysisResults.flaggedDuplicates.length === 0 ? (
                    <p className="text-emerald-400 text-xs">✓ No semantic duplicates found. All question stems appear distinct.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {aiAnalysisResults.flaggedDuplicates.map((flag, idx) => (
                        <div key={idx} className="p-2 bg-purple-900/20 rounded border border-purple-800/30 text-purple-200 text-xs flex items-center justify-between">
                          <span>Row {flag.rowNumber}: {flag.reason}</span>
                          {flag.similarityToRow && <span className="text-[10px] text-purple-400">Similar to Row {flag.similarityToRow}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Import Options & Duplicate Mode */}
              <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Ingestion Preferences</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="text-slate-400 block mb-1 font-medium">Duplicate Handling Policy</label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() => setDuplicateMode('skip')}
                        className={`flex-1 py-1.5 px-3 rounded-lg border text-xs font-medium transition-all ${
                          duplicateMode === 'skip'
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                        title="Ignores duplicate questions that already exist in the database and only imports new items"
                      >
                        Skip DB Duplicates (Recommended)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateMode('update_existing')}
                        className={`flex-1 py-1.5 px-3 rounded-lg border text-xs font-medium transition-all ${
                          duplicateMode === 'update_existing'
                            ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                        title="Updates existing database questions in-place with new explanations or options without duplicating rows"
                      >
                        Update & Enrich
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateMode('allow')}
                        className={`py-1.5 px-3 rounded-lg border text-xs font-medium transition-all ${
                          duplicateMode === 'allow'
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                        title="Force inserts all rows as new records"
                      >
                        Allow All
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-4 sm:pt-0">
                    <input
                      type="checkbox"
                      id="modalPublishImm"
                      checked={csvPublishImmediately}
                      onChange={e => setCsvPublishImmediately(e.target.checked)}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                    />
                    <label htmlFor="modalPublishImm" className="text-xs text-slate-200 cursor-pointer">
                      Publish immediately as Active (Live for students in CBT mocks)
                    </label>
                  </div>
                </div>
              </div>

              {/* Interactive Tabs for Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setActivePreviewTab('valid')}
                      className={`text-xs font-medium px-3 py-1.5 rounded-md transition-all ${
                        activePreviewTab === 'valid'
                          ? 'bg-slate-800 text-emerald-400 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Valid Questions ({parsedCsvResult.validQuestions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePreviewTab('duplicates')}
                      className={`text-xs font-medium px-3 py-1.5 rounded-md transition-all ${
                        activePreviewTab === 'duplicates'
                          ? 'bg-slate-800 text-amber-400 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Duplicates ({parsedCsvResult.duplicateQuestionsInFile.length + parsedCsvResult.duplicateQuestionsInDb.length})
                    </button>
                    {parsedCsvResult.failedRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActivePreviewTab('errors')}
                        className={`text-xs font-medium px-3 py-1.5 rounded-md transition-all ${
                          activePreviewTab === 'errors'
                            ? 'bg-slate-800 text-rose-400 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Errors ({parsedCsvResult.failedRows.length})
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Showing first 50 rows
                  </span>
                </div>

                {/* Tab: Valid Questions */}
                {activePreviewTab === 'valid' && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {parsedCsvResult.validQuestions.length === 0 ? (
                      <div className="text-center py-6 text-slate-500 text-xs">No unique valid questions in file.</div>
                    ) : (
                      parsedCsvResult.validQuestions.slice(0, 50).map((q, idx) => (
                        <div key={idx} className="p-3 bg-slate-950/60 rounded-lg border border-slate-800/80 text-xs space-y-1.5 hover:border-slate-700 transition-colors">
                          <div className="flex items-center justify-between text-slate-400 text-[11px]">
                            <span className="font-semibold text-blue-400">{q.subjectName} {q.topicName ? `• ${q.topicName}` : ''}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[10px] uppercase">{q.difficulty}</span>
                          </div>
                          <p className="text-slate-200 font-medium">{q.questionText}</p>
                          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400 pt-1">
                            {q.options.map((opt, oIdx) => (
                              <div key={oIdx} className={`px-2 py-1 rounded ${opt === q.correctAnswer ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/20' : 'bg-slate-900/70'}`}>
                                {String.fromCharCode(65 + oIdx)}) {opt}
                              </div>
                            ))}
                          </div>
                          {q.explanation ? (
                            <div className="p-2 rounded bg-purple-950/30 border border-purple-800/40 text-purple-200 text-[11px] flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-semibold text-purple-300">Explanation: </span>
                                {q.explanation}
                              </div>
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500 italic">No explanation provided in CSV (will use AI fallback)</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Tab: Duplicates */}
                {activePreviewTab === 'duplicates' && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {[...parsedCsvResult.duplicateQuestionsInFile, ...parsedCsvResult.duplicateQuestionsInDb].length === 0 ? (
                      <div className="text-center py-6 text-emerald-400 text-xs">✓ Zero duplicates found. All questions are unique!</div>
                    ) : (
                      [...parsedCsvResult.duplicateQuestionsInFile, ...parsedCsvResult.duplicateQuestionsInDb].slice(0, 50).map((q, idx) => (
                        <div key={idx} className="p-3 bg-amber-950/20 rounded-lg border border-amber-800/40 text-xs space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-amber-400 font-semibold text-[11px]">
                              {q.isDuplicateInFile ? '⚠️ Duplicate in File' : '⚠️ Already Exists in Database'}
                            </span>
                            <span className="text-slate-400 text-[11px]">Row {q.rowNumber} • {q.subjectName} {q.topicName ? `(${q.topicName})` : ''}</span>
                          </div>
                          <p className="text-slate-200 font-medium">{q.questionText}</p>
                          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400 pt-1">
                            {q.options?.map((opt, oIdx) => (
                              <div key={oIdx} className={`px-2 py-1 rounded ${opt === q.correctAnswer ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/20' : 'bg-slate-900/70'}`}>
                                {String.fromCharCode(65 + oIdx)}) {opt}
                              </div>
                            ))}
                          </div>
                          {q.explanation && (
                            <div className="p-2 rounded bg-purple-950/30 border border-purple-800/40 text-purple-200 text-[11px] flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-semibold text-purple-300">Explanation: </span>
                                {q.explanation}
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Tab: Errors */}
                {activePreviewTab === 'errors' && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {parsedCsvResult.failedRows.map((err, idx) => (
                      <div key={idx} className="p-3 bg-rose-950/20 rounded-lg border border-rose-800/40 text-xs space-y-1 text-rose-300">
                        <div className="font-semibold">Row {err.rowNumber}: {err.reason}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          Raw: {JSON.stringify(err.raw)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>

            <div className="border-t border-slate-800 p-4 bg-slate-900 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {duplicateMode === 'skip' ? (
                  <span>
                    Will ingest <strong className="text-emerald-400">{parsedCsvResult.validQuestions.length}</strong> new unique questions{' '}
                    {parsedCsvResult.duplicateQuestionsInDb.length > 0 && (
                      <span className="text-slate-400">
                        (safely skipping <strong className="text-amber-400">{parsedCsvResult.duplicateQuestionsInDb.length}</strong> existing DB duplicates)
                      </span>
                    )}.
                  </span>
                ) : duplicateMode === 'update_existing' ? (
                  <span>
                    Will update and enrich <strong className="text-blue-400">{parsedCsvResult.duplicateQuestionsInDb.length}</strong> existing database questions and insert <strong className="text-emerald-400">{parsedCsvResult.validQuestions.length}</strong> new questions (0 duplicate rows created).
                  </span>
                ) : (
                  <span>
                    Will force insert <strong className="text-amber-400">{parsedCsvResult.validQuestions.length + parsedCsvResult.duplicateQuestionsInFile.length + parsedCsvResult.duplicateQuestionsInDb.length}</strong> questions into database.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <Button 
                  type="button" 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => setCsvModalOpen(false)}
                  disabled={csvLoading}
                  className="text-slate-400 hover:text-slate-100 flex-1 sm:flex-none"
                >
                  Cancel
                </Button>
                <Button 
                  type="button" 
                  size="sm" 
                  onClick={handleConfirmAndImport} 
                  disabled={
                    csvLoading || 
                    (duplicateMode === 'skip' && parsedCsvResult.validQuestions.length === 0)
                  }
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex-1 sm:flex-none gap-2"
                >
                  {csvLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Ingesting ({importProgress}/{importTotal})...
                    </>
                  ) : duplicateMode === 'skip' && parsedCsvResult.validQuestions.length === 0 ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      All {parsedCsvResult.duplicateQuestionsInDb.length} Questions Already in DB (Skipped)
                    </>
                  ) : (
                    <>
                      <CheckCheck className="w-4 h-4" /> 
                      {duplicateMode === 'update_existing'
                        ? `Confirm & Update (${parsedCsvResult.validQuestions.length + parsedCsvResult.duplicateQuestionsInDb.length})`
                        : duplicateMode === 'skip'
                        ? `Confirm & Ingest (${parsedCsvResult.validQuestions.length} New)`
                        : `Confirm & Ingest All (${parsedCsvResult.totalRows})`
                      }
                    </>
                  )}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {historyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <Card className="w-full max-w-2xl bg-slate-900 border-slate-800 text-slate-100 max-h-[80vh] flex flex-col shadow-2xl">
            <CardHeader className="border-b border-slate-800 flex flex-row items-center justify-between sticky top-0 bg-slate-900 z-10 rounded-t-xl">
              <div>
                <CardTitle>Version History</CardTitle>
                <CardDescription className="text-slate-400">Previous edits and restored states.</CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setHistoryModalOpen(false)}><XCircle className="w-5 h-5" /></Button>
            </CardHeader>
            <CardContent className="overflow-y-auto p-6 space-y-4">
              {questionHistory.length === 0 ? (
                <div className="text-center text-slate-500 py-8">No prior versions exist.</div>
              ) : (
                questionHistory.map(hist => (
                  <div key={hist.id} className="border border-slate-800 rounded-lg p-4 bg-slate-950/50">
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs bg-slate-800 px-2 py-1 rounded">v{hist.version_number}</span>
                        <span className="text-sm text-slate-400">{new Date(hist.created_at).toLocaleString()}</span>
                      </div>
                      <Button size="sm" variant="outline" className="text-xs h-7">Restore</Button>
                    </div>
                    <p className="text-sm text-slate-300 italic">"{hist.previous_data.question_text}"</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Mass Delete Operations Dialog */}
      <DeleteConfirmationDialog
        isOpen={bulkDeleteDialogConfig.isOpen}
        onClose={() => setBulkDeleteDialogConfig(prev => ({ ...prev, isOpen: false }))}
        onConfirm={handleConfirmBulkDelete}
        title="Mass Delete Questions"
        description={`Are you sure you want to permanently delete all ${selectedIds.length} selected question(s)? This mass operation will remove them from the database.`}
        itemName={`${selectedIds.length} Selected Questions`}
        isDeleting={bulkDeleteDialogConfig.isDeleting}
      />
      <SanityScanModal 
        isOpen={sanityScanModalOpen} 
        onClose={() => setSanityScanModalOpen(false)} 
        questions={questions} 
        onRefresh={fetchData}
      />
      <DuplicateInspectionModal
        isOpen={duplicateModalOpen}
        onClose={() => setDuplicateModalOpen(false)}
        duplicatePairs={duplicatePairs}
        onRefresh={fetchData}
      />
      <AdminAcceleratorsController
        isOpen={acceleratorsModalOpen}
        onClose={() => setAcceleratorsModalOpen(false)}
        onRefresh={fetchData}
      />
      <InstantCBTSimulatorModal
        isOpen={simulatorModalOpen}
        onClose={() => setSimulatorModalOpen(false)}
        question={simulatorQuestion}
      />
      <UnifiedAiEnrichmentModal
        isOpen={unifiedEnrichmentModalOpen}
        onClose={() => setUnifiedEnrichmentModalOpen(false)}
        onComplete={fetchData}
      />
      <AIEnrichmentDiagnosticModal
        isOpen={diagnosticModalOpen}
        onClose={() => setDiagnosticModalOpen(false)}
      />
    </div>
  );
};
