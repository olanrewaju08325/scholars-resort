import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ShieldAlert, RefreshCw, EyeOff, CheckCircle2, ArrowRightLeft,
  Trash2, Filter, BookOpen, AlertTriangle, Loader2, CheckSquare, Square
} from 'lucide-react';
import { authFetch } from '@/lib/apiAuth';
import { toast } from 'sonner';
import { DeleteConfirmationDialog } from '@/components/DeleteConfirmationDialog';

interface AuditItem {
  id: string;
  subject_id: string | null;
  assigned_subject: string;
  canonical_assigned_subject: string;
  detected_subject: string | null;
  detected_subject_id: string | null;
  confidence: 'high' | 'medium' | 'low';
  issue_type: 'wrong_subject' | 'unlinked_subject' | 'quarantined' | null;
  matched_terms: string[];
  is_active: boolean;
  question_text: string;
  options: any;
  correct_answer: string;
  year?: number | null;
  difficulty?: string | null;
}

interface SubjectOption {
  id: string;
  name: string;
}

export const SubjectMismatchAuditPanel: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [statusView, setStatusView] = useState<'all_issues' | 'active_flagged' | 'quarantined'>('all_issues');

  const [totalScanned, setTotalScanned] = useState(0);
  const [activeMismatchCount, setActiveMismatchCount] = useState(0);
  const [quarantinedCount, setQuarantinedCount] = useState(0);
  const [unlinkedCount, setUnlinkedCount] = useState(0);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [items, setItems] = useState<AuditItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetReassignMap, setTargetReassignMap] = useState<Record<string, string>>({});

  const [deleteDialogState, setDeleteDialogState] = useState<{
    isOpen: boolean;
    ids: string[];
    title: string;
    description: string;
    isDeleting: boolean;
  }>({
    isOpen: false,
    ids: [],
    title: '',
    description: '',
    isDeleting: false
  });

  const runAudit = useCallback(async (overrideSubject?: string) => {
    setLoading(true);
    try {
      const targetFilter = overrideSubject !== undefined ? overrideSubject : subjectFilter;
      const res = await authFetch('/api/admin/subject-mismatch-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectFilter: targetFilter,
          includeInactive: true,
          limit: 10000
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to run subject isolation audit');
      }
      setTotalScanned(data.totalScanned || 0);
      setActiveMismatchCount(data.activeMismatchCount || 0);
      setQuarantinedCount(data.quarantinedCount || 0);
      setUnlinkedCount(data.unlinkedCount || 0);
      setSubjects(Array.isArray(data.subjects) ? data.subjects : []);
      const fetchedItems: AuditItem[] = Array.isArray(data.items) ? data.items : [];
      setItems(fetchedItems);

      const initialReassign: Record<string, string> = {};
      fetchedItems.forEach((it) => {
        if (it.detected_subject_id) {
          initialReassign[it.id] = it.detected_subject_id;
        }
      });
      setTargetReassignMap(initialReassign);
      setSelectedIds([]);
    } catch (err: any) {
      toast.error(err.message || 'Audit failed');
    } finally {
      setLoading(false);
    }
  }, [subjectFilter]);

  useEffect(() => {
    runAudit();
  }, [runAudit]);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (statusView === 'active_flagged') return it.is_active && it.issue_type !== null;
      if (statusView === 'quarantined') return !it.is_active;
      return true;
    });
  }, [items, statusView]);

  const activeFlaggedIds = useMemo(
    () => items.filter((it) => it.is_active && it.issue_type !== null).map((it) => it.id),
    [items]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    if (selectedIds.length === filteredItems.length && filteredItems.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((it) => it.id));
    }
  };

  const executeResolve = async (
    action: 'quarantine' | 'approve' | 'reassign' | 'delete_permanent',
    questionIds: string[],
    targetSubjectId?: string
  ) => {
    if (questionIds.length === 0) return;
    setResolving(true);
    try {
      const res = await authFetch('/api/admin/subject-mismatch-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          questionIds,
          targetSubjectId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Resolution action failed');
      }
      toast.success(data.message || 'Updated successfully');
      await runAudit();
    } catch (err: any) {
      toast.error(err.message || 'Action failed');
    } finally {
      setResolving(false);
    }
  };

  const promptPermanentDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    setDeleteDialogState({
      isOpen: true,
      ids,
      title: `Permanently Delete ${ids.length} Question${ids.length > 1 ? 's' : ''}?`,
      description: 'This permanently deletes the selected question(s) from Supabase & PostgreSQL forever and cannot be undone.',
      isDeleting: false
    });
  };

  const confirmPermanentDelete = async () => {
    setDeleteDialogState((prev) => ({ ...prev, isDeleting: true }));
    await executeResolve('delete_permanent', deleteDialogState.ids);
    setDeleteDialogState({
      isOpen: false,
      ids: [],
      title: '',
      description: '',
      isDeleting: false
    });
  };

  return (
    <div className="space-y-5">
      <DeleteConfirmationDialog
        isOpen={deleteDialogState.isOpen}
        onClose={() => !deleteDialogState.isDeleting && setDeleteDialogState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmPermanentDelete}
        title={deleteDialogState.title}
        description={deleteDialogState.description}
        confirmText="Delete Permanently"
        isDeleting={deleteDialogState.isDeleting}
      />

      {/* Summary & Controls */}
      <Card className="bg-slate-900 border-slate-800 text-slate-100">
        <CardHeader className="pb-4 border-b border-slate-800">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg flex items-center gap-2 text-white">
                <ShieldAlert className="w-5 h-5 text-amber-400" /> Subject Isolation & CRS Mismatch Audit
              </CardTitle>
              <CardDescription className="text-slate-400 text-xs mt-1">
                Scans your question bank to catch CRS or other subject questions leaking into the wrong subject.
                Quarantine/hide suspected questions immediately, review them, then keep, move to the right subject, or delete permanently.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSubjectFilter('Christian Religious Studies');
                  runAudit('Christian Religious Studies');
                }}
                className={`text-xs h-8 gap-1.5 ${
                  subjectFilter === 'Christian Religious Studies'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-400" /> Focus on CRS
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => runAudit()}
                disabled={loading || resolving}
                className="text-xs h-8 gap-1.5 border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Rescan Bank
              </Button>
              {activeFlaggedIds.length > 0 && (
                <Button
                  size="sm"
                  disabled={loading || resolving}
                  onClick={() => executeResolve('quarantine', activeFlaggedIds)}
                  className="text-xs h-8 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  <EyeOff className="w-3.5 h-3.5" /> Hide / Quarantine All Flagged ({activeFlaggedIds.length})
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {/* Metrics Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-[11px] text-slate-400 uppercase font-semibold">Questions Scanned</div>
              <div className="text-xl font-bold font-mono text-white mt-0.5">{totalScanned.toLocaleString()}</div>
            </div>
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30">
              <div className="text-[11px] text-amber-300 uppercase font-semibold">Active Mismatches</div>
              <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">{activeMismatchCount}</div>
            </div>
            <div className="p-3 rounded-lg bg-purple-950/30 border border-purple-500/30">
              <div className="text-[11px] text-purple-300 uppercase font-semibold">Quarantined / Hidden</div>
              <div className="text-xl font-bold font-mono text-purple-400 mt-0.5">{quarantinedCount}</div>
            </div>
            <div className="p-3 rounded-lg bg-red-950/30 border border-red-500/30">
              <div className="text-[11px] text-red-300 uppercase font-semibold">Unlinked Subject</div>
              <div className="text-xl font-bold font-mono text-red-400 mt-0.5">{unlinkedCount}</div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-950/80 p-3 rounded-lg border border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Filter className="w-3.5 h-3.5" /> Subject:
              </div>
              <select
                value={subjectFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSubjectFilter(val);
                  runAudit(val);
                }}
                className="h-8 px-2.5 rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none"
              >
                <option value="all">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>

              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-md border border-slate-800 ml-1">
                <button
                  onClick={() => setStatusView('all_issues')}
                  className={`px-2.5 py-1 rounded text-xs font-medium ${statusView === 'all_issues' ? 'bg-primary text-primary-foreground' : 'text-slate-400 hover:text-white'}`}
                >
                  All ({items.length})
                </button>
                <button
                  onClick={() => setStatusView('active_flagged')}
                  className={`px-2.5 py-1 rounded text-xs font-medium ${statusView === 'active_flagged' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Flagged Active
                </button>
                <button
                  onClick={() => setStatusView('quarantined')}
                  className={`px-2.5 py-1 rounded text-xs font-medium ${statusView === 'quarantined' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Quarantined / Hidden
                </button>
              </div>
            </div>

            {/* Bulk Selection Actions */}
            {filteredItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={toggleSelectAllVisible}
                  className="h-8 text-xs text-slate-300 hover:text-white gap-1.5"
                >
                  {selectedIds.length === filteredItems.length && filteredItems.length > 0 ? (
                    <CheckSquare className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  Select All ({filteredItems.length})
                </Button>

                {selectedIds.length > 0 && (
                  <>
                    <Button
                      size="sm"
                      disabled={resolving}
                      onClick={() => executeResolve('quarantine', selectedIds)}
                      className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white gap-1"
                    >
                      <EyeOff className="w-3.5 h-3.5" /> Hide ({selectedIds.length})
                    </Button>
                    <Button
                      size="sm"
                      disabled={resolving}
                      onClick={() => executeResolve('approve', selectedIds)}
                      className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve ({selectedIds.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={resolving}
                      onClick={() => promptPermanentDelete(selectedIds)}
                      className="h-8 text-xs gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Permanently ({selectedIds.length})
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Results List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3 bg-slate-900/60 border border-slate-800 rounded-xl">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm">Scanning question bank for wrong-subject and unlinked questions...</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-center bg-slate-900/60 border border-slate-800 rounded-xl p-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mb-3" />
          <h3 className="text-base font-bold text-white">No Mismatches Found in This View</h3>
          <p className="text-xs text-slate-400 max-w-md mt-1">
            All scanned questions match their assigned subjects cleanly, or have already been resolved.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            const selectedTargetSub = targetReassignMap[item.id] || item.detected_subject_id || '';

            return (
              <Card
                key={item.id}
                className={`border transition-colors ${
                  !item.is_active
                    ? 'bg-purple-950/15 border-purple-500/30'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.id)}
                        className="text-slate-400 hover:text-white"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-primary" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>

                      <Badge variant="outline" className="text-[11px] border-red-500/40 text-red-300 bg-red-500/10">
                        Currently in: {item.assigned_subject}
                      </Badge>

                      {item.detected_subject && (
                        <Badge variant="outline" className="text-[11px] border-emerald-500/40 text-emerald-300 bg-emerald-500/10">
                          Looks like: {item.detected_subject} ({item.confidence})
                        </Badge>
                      )}

                      {!item.is_active ? (
                        <Badge className="text-[10px] bg-purple-600/30 text-purple-200 border border-purple-500/40">
                          Quarantined / Hidden from Students
                        </Badge>
                      ) : (
                        <Badge className="text-[10px] bg-amber-600/30 text-amber-200 border border-amber-500/40 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Active in Student Exams
                        </Badge>
                      )}
                    </div>

                    {item.matched_terms.length > 0 && (
                      <div className="text-[11px] text-slate-400 font-mono">
                        Matched cues: <span className="text-slate-200">{item.matched_terms.join(', ')}</span>
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 leading-relaxed">
                    {item.question_text}
                  </div>

                  {/* Action Row */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedTargetSub}
                        onChange={(e) =>
                          setTargetReassignMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="h-8 px-2.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 outline-none"
                      >
                        <option value="">Choose correct subject...</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={resolving || !selectedTargetSub}
                        onClick={() => executeResolve('reassign', [item.id], selectedTargetSub)}
                        className="h-8 text-xs gap-1.5 border-blue-500/40 text-blue-300 hover:bg-blue-500/10"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" /> Move to Subject
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.is_active ? (
                        <Button
                          size="sm"
                          disabled={resolving}
                          onClick={() => executeResolve('quarantine', [item.id])}
                          className="h-8 text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                        >
                          <EyeOff className="w-3.5 h-3.5" /> Hide / Quarantine
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          disabled={resolving}
                          onClick={() => executeResolve('approve', [item.id])}
                          className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Keep Active
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={resolving}
                        onClick={() => promptPermanentDelete([item.id])}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete Permanently
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
