import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/apiAuth';
import { getApiUrl } from '@/lib/utils';
import { useConfirm } from '@/hooks/useConfirm';
import { toast } from 'sonner';
import {
  Star,
  CheckCircle2,
  EyeOff,
  Trash2,
  RefreshCw,
  Lightbulb,
  Sparkles,
  ShieldCheck,
  Clock
} from 'lucide-react';

interface AdminTestimonial {
  id: string;
  user_id: string;
  user_email?: string;
  author_name: string;
  author_role: string;
  target_course?: string | null;
  rating: number;
  headline: string;
  experience: string;
  suggestions?: string | null;
  status: 'pending' | 'approved' | 'hidden';
  featured: boolean;
  admin_note?: string | null;
  created_at: string;
}

export const TestimonialsTab = () => {
  const { confirmAction, ConfirmElement } = useConfirm();
  const [items, setItems] = useState<AdminTestimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'hidden' | 'suggestions'>('all');

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await authFetch(getApiUrl('/api/testimonials/admin/all'));
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setItems(Array.isArray(json.testimonials) ? json.testimonials : []);
        if (json.config) {
          setRequireApproval(Boolean(json.config.requireApproval));
        }
        return;
      }

      const [{ data: rows, error }, { data: settingRow }] = await Promise.all([
        supabase.from('testimonials').select('*').order('created_at', { ascending: false }),
        supabase.from('admin_settings').select('setting_value').eq('setting_key', 'testimonials_config').maybeSingle()
      ]);
      if (error) throw error;
      setItems((rows || []) as AdminTestimonial[]);
      if (settingRow?.setting_value) {
        const val = typeof settingRow.setting_value === 'string'
          ? JSON.parse(settingRow.setting_value)
          : settingRow.setting_value;
        setRequireApproval(Boolean(val?.requireApproval));
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not load student testimonials.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleToggleRequireApproval = async () => {
    const nextVal = !requireApproval;
    setSavingConfig(true);
    try {
      const res = await authFetch(getApiUrl('/api/testimonials/admin/settings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requireApproval: nextVal })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const { error } = await supabase.from('admin_settings').upsert({
          setting_key: 'testimonials_config',
          setting_value: { requireApproval: nextVal },
          updated_at: new Date().toISOString()
        }, { onConflict: 'setting_key' });
        if (error) throw error;
      }
      setRequireApproval(nextVal);
      toast.success(
        nextVal
          ? 'Manual moderation enabled: all new reviews wait for your approval first.'
          : 'Smart screening enabled: clean 4–5 star reviews publish right away while flagged reviews hold for review.'
      );
    } catch {
      toast.error('Failed to update setting.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUpdate = async (id: string, patch: { status?: string; featured?: boolean }) => {
    setBusyId(id);
    try {
      const res = await authFetch(getApiUrl(`/api/testimonials/admin/${id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const json = await res.json().catch(() => null);
      let updatedItem = json?.testimonial;
      if (!res.ok || !json?.success) {
        const { data, error } = await supabase
          .from('testimonials')
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        updatedItem = data;
      }
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updatedItem } : item)));
      toast.success('Testimonial updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (id: string) => {
    confirmAction(
      'Delete Testimonial',
      'Permanently delete this student review and any attached suggestion?',
      async () => {
        setBusyId(id);
        try {
          const res = await authFetch(getApiUrl(`/api/testimonials/admin/${id}`), {
            method: 'DELETE'
          });
          if (!res.ok) {
            const { error } = await supabase.from('testimonials').delete().eq('id', id);
            if (error) throw error;
          }
          setItems((prev) => prev.filter((item) => item.id !== id));
          toast.success('Testimonial deleted.');
        } catch {
          toast.error('Failed to delete testimonial.');
        } finally {
          setBusyId(null);
        }
      },
      { confirmText: 'Delete', destructive: true }
    );
  };

  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const approvedCount = items.filter((i) => i.status === 'approved').length;
  const hiddenCount = items.filter((i) => i.status === 'hidden').length;
  const suggestionCount = items.filter((i) => Boolean(i.suggestions && i.suggestions.trim())).length;

  const filtered = items.filter((item) => {
    if (filter === 'pending') return item.status === 'pending';
    if (filter === 'approved') return item.status === 'approved';
    if (filter === 'hidden') return item.status === 'hidden';
    if (filter === 'suggestions') return Boolean(item.suggestions && item.suggestions.trim());
    return true;
  });

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold font-display text-foreground">
            Student Testimonies & Suggestions
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Approve reviews shown on the landing page and read private improvement ideas submitted by scholars.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={requireApproval ? 'default' : 'outline'}
            size="sm"
            disabled={savingConfig}
            onClick={handleToggleRequireApproval}
            className="gap-1.5 text-xs"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {requireApproval ? 'Manual Approval Only: ON' : 'Auto-Publish Clean 4–5★ Reviews'}
          </Button>
          <Button variant="outline" size="sm" onClick={fetchAll} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Summary Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Published Live</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {approvedCount}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Awaiting Review</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {pendingCount}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Private Suggestions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono tabular-nums text-primary">
              {suggestionCount}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Hidden</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono tabular-nums text-muted-foreground">
              {hiddenCount}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-muted rounded-xl w-fit">
        {[
          { id: 'all', label: `All (${items.length})` },
          { id: 'pending', label: `Pending (${pendingCount})` },
          { id: 'approved', label: `Approved (${approvedCount})` },
          { id: 'suggestions', label: `With Suggestions (${suggestionCount})` },
          { id: 'hidden', label: `Hidden (${hiddenCount})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === tab.id ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Reviews List */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-44 rounded-xl border border-border bg-card/60 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No testimonies match this filter yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <Card key={item.id} className="bg-card border-border">
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-bold text-sm text-foreground">{item.author_name}</span>
                        <span>·</span>
                        <span>{item.author_role}</span>
                        {item.target_course && (
                          <>
                            <span>·</span>
                            <span>{item.target_course}</span>
                          </>
                        )}
                        {item.user_email && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{item.user_email}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-0.5 text-amber-500">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <Star key={idx} className={`w-3.5 h-3.5 ${idx < item.rating ? 'fill-amber-500' : 'text-muted-foreground/30'}`} />
                          ))}
                        </div>
                        <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                          {item.status === 'approved' && <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Approved</>}
                          {item.status === 'pending' && <><Clock className="w-3.5 h-3.5 text-amber-500" /> Pending Review</>}
                          {item.status === 'hidden' && <><EyeOff className="w-3.5 h-3.5 text-muted-foreground" /> Hidden</>}
                          {item.featured && ' · Featured on Landing Page'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.status !== 'approved' && (
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleUpdate(item.id, { status: 'approved' })}
                          className="h-8 text-xs gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </Button>
                      )}
                      {item.status === 'approved' && (
                        <Button
                          size="sm"
                          variant={item.featured ? 'default' : 'outline'}
                          disabled={isBusy}
                          onClick={() => handleUpdate(item.id, { featured: !item.featured })}
                          className="h-8 text-xs gap-1"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> {item.featured ? 'Featured' : 'Feature'}
                        </Button>
                      )}
                      {item.status !== 'hidden' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleUpdate(item.id, { status: 'hidden', featured: false })}
                          className="h-8 text-xs gap-1"
                        >
                          <EyeOff className="w-3.5 h-3.5" /> Hide
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => handleDelete(item.id)}
                        className="h-8 text-xs text-destructive hover:text-destructive gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div>
                    <h4 className="font-bold text-sm text-foreground">{item.headline}</h4>
                    <p className="text-sm text-muted-foreground mt-1 leading-relaxed">"{item.experience}"</p>
                  </div>

                  {item.suggestions && item.suggestions.trim() && (
                    <div className="rounded-xl bg-muted/50 border border-border p-3.5 space-y-1">
                      <CardDescription className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-primary" />
                        Private Student Suggestion / Limitation Feedback
                      </CardDescription>
                      <p className="text-xs text-foreground/90 leading-relaxed">{item.suggestions}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {ConfirmElement}
    </div>
  );
};
