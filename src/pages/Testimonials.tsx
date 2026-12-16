import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/apiAuth';
import { getApiUrl } from '@/lib/utils';
import { useConfirm } from '@/hooks/useConfirm';
import { toast } from 'sonner';
import {
  Star,
  Quote,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Search,
  Send,
  Trash2,
  ShieldCheck,
  Lightbulb
} from 'lucide-react';
import type { PublicTestimonial } from '@/components/TestimonialsShowcaseSection';

interface MyTestimonial extends PublicTestimonial {
  suggestions?: string | null;
  status: 'pending' | 'approved' | 'hidden';
  admin_note?: string | null;
  updated_at?: string;
}

const RATING_LABELS: Record<number, string> = {
  5: 'Excellent — Helped my prep a lot',
  4: 'Good — Useful study experience',
  3: 'Fair — Helpful with room to improve',
  2: 'Needs improvement',
  1: 'Poor experience'
};

const ROLE_OPTIONS = [
  'UTME Candidate',
  'Science Aspirant',
  'Medicine & Health Aspirant',
  'Engineering Aspirant',
  'Arts & Law Aspirant',
  'Commercial & Management Aspirant'
];

export default function Testimonials() {
  const { user, profile } = useAuth();
  const { confirmAction, ConfirmElement } = useConfirm();

  const [publicReviews, setPublicReviews] = useState<PublicTestimonial[]>([]);
  const [stats, setStats] = useState({ totalApproved: 0, averageRating: 5.0 });
  const [loadingPublic, setLoadingPublic] = useState(true);

  const [myReview, setMyReview] = useState<MyTestimonial | null>(null);
  const [loadingMine, setLoadingMine] = useState(false);

  const [ratingFilter, setRatingFilter] = useState<'all' | '5' | '4'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [authorName, setAuthorName] = useState('');
  const [authorRole, setAuthorRole] = useState('UTME Candidate');
  const [targetCourse, setTargetCourse] = useState('');
  const [rating, setRating] = useState(5);
  const [headline, setHeadline] = useState('');
  const [experience, setExperience] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(true);

  const loadPublic = async () => {
    setLoadingPublic(true);
    try {
      const res = await fetch(getApiUrl('/api/testimonials?limit=60'));
      if (res.ok) {
        const json = await res.json();
        if (json?.success) {
          setPublicReviews(Array.isArray(json.testimonials) ? json.testimonials : []);
          if (json.stats) {
            setStats({
              totalApproved: Number(json.stats.totalApproved || 0),
              averageRating: Number(json.stats.averageRating || 5.0)
            });
          }
          return;
        }
      }
      throw new Error('Fallback to Supabase');
    } catch {
      try {
        const { data, error } = await supabase
          .from('testimonials')
          .select('id, author_name, author_role, target_course, rating, headline, experience, featured, created_at')
          .eq('status', 'approved')
          .order('featured', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(60);
        if (error) throw error;
        const rows = (data || []) as PublicTestimonial[];
        setPublicReviews(rows);
        const avg = rows.length > 0
          ? Number((rows.reduce((sum, r) => sum + Number(r.rating || 5), 0) / rows.length).toFixed(1))
          : 5.0;
        setStats({ totalApproved: rows.length, averageRating: avg });
      } catch {
        toast.error('Unable to load testimonies right now.');
      }
    } finally {
      setLoadingPublic(false);
    }
  };

  const applyExistingMine = (existing?: MyTestimonial | null) => {
    if (existing) {
      setMyReview(existing);
      setAuthorName(existing.author_name || profile?.full_name || '');
      setAuthorRole(existing.author_role || 'UTME Candidate');
      setTargetCourse(existing.target_course || '');
      setRating(Number(existing.rating || 5));
      setHeadline(existing.headline || '');
      setExperience(existing.experience || '');
      setSuggestions(existing.suggestions || '');
      setShowForm(false);
    } else {
      setMyReview(null);
      setAuthorName(profile?.full_name || '');
      setTargetCourse(profile?.target_course || '');
      setShowForm(true);
    }
  };

  const loadMyReview = async () => {
    if (!user) {
      setMyReview(null);
      return;
    }
    setLoadingMine(true);
    try {
      const res = await authFetch(getApiUrl('/api/testimonials/mine'));
      if (res.ok) {
        const json = await res.json();
        if (json?.success) {
          applyExistingMine(json?.testimonials?.[0]);
          return;
        }
      }
      throw new Error('Fallback to Supabase');
    } catch {
      try {
        const { data } = await supabase
          .from('testimonials')
          .select('id, author_name, author_role, target_course, rating, headline, experience, suggestions, status, featured, admin_note, created_at, updated_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1);
        applyExistingMine((data?.[0] as MyTestimonial) || null);
      } catch {
        // Keep form available
      }
    } finally {
      setLoadingMine(false);
    }
  };

  useEffect(() => {
    loadPublic();
  }, []);

  useEffect(() => {
    if (profile?.full_name && !authorName) {
      setAuthorName(profile.full_name);
    }
    if (profile?.target_course && !targetCourse) {
      setTargetCourse(profile.target_course);
    }
    loadMyReview();
  }, [user?.id, profile?.full_name]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in first to submit a review.');
      return;
    }

    if (headline.trim().length < 4) {
      toast.error('Please add a short title for your review (at least 4 characters).');
      return;
    }
    if (experience.trim().length < 15) {
      toast.error('Please share at least 15 characters about how the platform helped your studies.');
      return;
    }

    const payload = {
      author_name: (authorName.trim() || profile?.full_name || user.email?.split('@')[0] || 'Verified Scholar').slice(0, 80),
      author_role: authorRole,
      target_course: targetCourse.trim() || null,
      rating,
      headline: headline.trim(),
      experience: experience.trim(),
      suggestions: suggestions.trim() || null
    };

    setSubmitting(true);
    try {
      const res = await authFetch(getApiUrl('/api/testimonials'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast.success(json.message || 'Review saved!');
        setMyReview(json.testimonial);
        setShowForm(false);
        loadPublic();
        return;
      }

      // If client-side validation error (400), show directly without falling back
      if (res.status === 400 && json?.error) {
        toast.error(json.error);
        return;
      }

      // Otherwise fallback cleanly to direct Supabase write (ensuring profiles row exists first)
      await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            full_name: payload.author_name,
            email: user.email || `${user.id}@scholarsresort.com`,
            role: 'student'
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );

      const { data: existingRows } = await supabase
        .from('testimonials')
        .select('id')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1);

      let savedDirect: any = null;
      if (existingRows && existingRows.length > 0) {
        const { data: updData, error: updErr } = await supabase
          .from('testimonials')
          .update({
            ...payload,
            status: 'pending',
            featured: false,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingRows[0].id)
          .eq('user_id', user.id)
          .select('id, author_name, author_role, target_course, rating, headline, experience, suggestions, status, featured, created_at, updated_at')
          .single();
        if (updErr) throw updErr;
        savedDirect = updData;
      } else {
        const { data: insData, error: insErr } = await supabase
          .from('testimonials')
          .insert({
            user_id: user.id,
            ...payload,
            status: 'pending',
            featured: false
          })
          .select('id, author_name, author_role, target_course, rating, headline, experience, suggestions, status, featured, created_at, updated_at')
          .single();
        if (insErr) throw insErr;
        savedDirect = insData;
      }

      toast.success('Thank you! Your testimony and suggestions were saved and queued for approval.');
      setMyReview(savedDirect);
      setShowForm(false);
      loadPublic();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save your review right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMine = () => {
    if (!myReview || !user) return;
    const reviewId = myReview.id;
    confirmAction(
      'Remove Your Testimony',
      'Remove your submitted review and suggestions from Scholars Resort?',
      async () => {
        try {
          const res = await authFetch(getApiUrl(`/api/testimonials/mine/${reviewId}`), {
            method: 'DELETE'
          });
          if (!res.ok) {
            const { error } = await supabase.from('testimonials').delete().eq('id', reviewId).eq('user_id', user.id);
            if (error) throw error;
          }
          toast.success('Your testimony has been removed.');
          setMyReview(null);
          setHeadline('');
          setExperience('');
          setSuggestions('');
          setRating(5);
          setShowForm(true);
          loadPublic();
        } catch {
          toast.error('Could not remove your review right now.');
        }
      },
      { confirmText: 'Remove', destructive: true }
    );
  };

  const filteredReviews = publicReviews.filter((item) => {
    if (ratingFilter === '5' && item.rating !== 5) return false;
    if (ratingFilter === '4' && item.rating < 4) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const haystack = `${item.author_name} ${item.author_role} ${item.target_course || ''} ${item.headline} ${item.experience}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 sm:px-6 pt-10 pb-20 max-w-6xl space-y-12">
        {/* Top Context Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-border">
          <div className="space-y-3 max-w-2xl">
            {user && (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Student Dashboard
              </Link>
            )}
            <h1 className="text-3xl sm:text-5xl font-display font-extrabold tracking-tight text-foreground text-balance">
              Student Testimonies & Feedback
            </h1>
            <p className="text-base text-muted-foreground leading-relaxed">
              Real study reviews from registered UTME candidates, plus a direct space to tell our team what improvements or limitations we can fix next.
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="px-5 py-3 rounded-2xl border border-border bg-card text-right">
              <div className="flex items-center justify-end gap-1.5 text-amber-500">
                <Star className="w-5 h-5 fill-amber-500" />
                <span className="text-2xl font-extrabold font-mono text-foreground tabular-nums">
                  {stats.averageRating.toFixed(1)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground font-mono tabular-nums mt-0.5">
                {stats.totalApproved} verified {stats.totalApproved === 1 ? 'review' : 'reviews'}
              </p>
            </div>
          </div>
        </div>

        {/* Registered Student Review Composer / Existing Status */}
        <section aria-label="Share your review">
          {!user ? (
            <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <span>Only registered scholars can submit a review</span>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Create your free account or sign in to share how Scholars Resort has helped your JAMB preparation and suggest any improvements for our team.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto">
                <Button asChild variant="outline" className="flex-1 sm:flex-initial">
                  <Link to="/login">Log In</Link>
                </Button>
                <Button asChild className="flex-1 sm:flex-initial">
                  <Link to="/signup">Create Account</Link>
                </Button>
              </div>
            </div>
          ) : loadingMine ? (
            <div className="h-40 rounded-2xl border border-border bg-card/50 animate-pulse" />
          ) : myReview && !showForm ? (
            <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                    {myReview.status === 'approved' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        <span>Your testimony is live on Scholars Resort</span>
                      </>
                    ) : myReview.status === 'pending' ? (
                      <>
                        <Clock className="w-4 h-4 text-amber-500" />
                        <span>Received — awaiting team review before publishing</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-muted-foreground" />
                        <span>Saved privately by our team</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    You can update your review or add new suggestions at any time.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
                    Edit Review
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleDeleteMine} className="text-destructive hover:text-destructive">
                    <Trash2 className="w-4 h-4 mr-1" /> Delete
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Public Testimony</p>
                  <div className="flex items-center gap-1 text-amber-500">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className={`w-4 h-4 ${i < myReview.rating ? 'fill-amber-500' : 'text-muted-foreground/30'}`} />
                    ))}
                  </div>
                  <h3 className="text-base font-bold text-foreground">{myReview.headline}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">"{myReview.experience}"</p>
                </div>

                <div className="space-y-2 rounded-xl bg-muted/40 border border-border p-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-primary" /> Private Note to Team
                  </p>
                  <p className="text-sm text-foreground/90 leading-relaxed">
                    {myReview.suggestions || 'No additional improvement notes added yet.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border">
                <div>
                  <h2 className="text-xl font-display font-bold text-card-foreground">
                    {myReview ? 'Update Your Testimony & Suggestions' : 'Share Your Study Experience'}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    Constructive reviews highlight your study progress publicly, while change requests go straight to our Admin team.
                  </p>
                </div>
                {myReview && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>
                    Cancel Edit
                  </Button>
                )}
              </div>

              {/* Star Rating */}
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-foreground">
                  How has your experience been overall?
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setRating(num)}
                        aria-label={`Rate ${num} stars`}
                        className="p-1.5 rounded-lg hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Star
                          className={`w-7 h-7 transition-colors ${
                            num <= rating ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/30 hover:text-amber-400'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">
                    {RATING_LABELS[rating]}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="author-name" className="block text-xs font-semibold text-foreground">
                    Display Name
                  </label>
                  <Input
                    id="author-name"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Your full name"
                    maxLength={80}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="author-role" className="block text-xs font-semibold text-foreground">
                    Study Track
                  </label>
                  <select
                    id="author-role"
                    value={authorRole}
                    onChange={(e) => setAuthorRole(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>{role}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="target-course" className="block text-xs font-semibold text-foreground">
                    Target Course or School (Optional)
                  </label>
                  <Input
                    id="target-course"
                    value={targetCourse}
                    onChange={(e) => setTargetCourse(e.target.value)}
                    placeholder="e.g. Medicine · UNILAG"
                    maxLength={80}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="review-headline" className="block text-xs font-semibold text-foreground">
                  Review Headline
                </label>
                <Input
                  id="review-headline"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g. Timed CBT mocks boosted my confidence and speed"
                  minLength={4}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="review-experience" className="block text-xs font-semibold text-foreground">
                    Your Testimony (Public Review)
                  </label>
                  <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                    {experience.length}/800
                  </span>
                </div>
                <Textarea
                  id="review-experience"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder="Share how Scholars Resort helps your JAMB study, what features you enjoy most, or how your mock scores improved..."
                  rows={4}
                  minLength={15}
                  maxLength={800}
                  required
                />
              </div>

              <div className="rounded-xl bg-muted/40 border border-border p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="review-suggestions" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-primary" />
                    Changes, Improvements, or Limitations to Reduce (Private to Admin Team)
                  </label>
                  <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                    {suggestions.length}/800
                  </span>
                </div>
                <Textarea
                  id="review-suggestions"
                  value={suggestions}
                  onChange={(e) => setSuggestions(e.target.value)}
                  placeholder="Optional: Tell our team any improvements you want to see, topics/diagrams to add, or slow areas we should fix. Only our team sees this section."
                  rows={3}
                  maxLength={800}
                  className="bg-background"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <p className="text-xs text-muted-foreground">
                  Keep public reviews constructive and helpful for fellow students. Spam or links are held for review.
                </p>
                <Button type="submit" disabled={submitting} className="font-semibold px-6 shrink-0">
                  <Send className="w-4 h-4 mr-2" />
                  {submitting ? 'Submitting...' : myReview ? 'Update Testimony' : 'Publish Testimony'}
                </Button>
              </div>
            </form>
          )}
        </section>

        {/* Filter & Search Bar for Approved Public Reviews */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-muted rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setRatingFilter('all')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  ratingFilter === 'all' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All Reviews
              </button>
              <button
                type="button"
                onClick={() => setRatingFilter('5')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  ratingFilter === '5' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                5 Stars
              </button>
              <button
                type="button"
                onClick={() => setRatingFilter('4')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  ratingFilter === '4' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                4+ Stars
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search reviews by subject or course..."
                className="pl-9"
              />
            </div>
          </div>

          {loadingPublic ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((s) => (
                <div key={s} className="h-52 rounded-2xl border border-border bg-card/60 animate-pulse p-6" />
              ))}
            </div>
          ) : filteredReviews.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredReviews.map((item) => {
                const dateLabel = new Date(item.created_at).toLocaleDateString('en-NG', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric'
                });
                return (
                  <article
                    key={item.id}
                    className="bg-card border border-border rounded-2xl p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 text-amber-500">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <Star
                              key={idx}
                              className={`w-4 h-4 ${idx < item.rating ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/30'}`}
                            />
                          ))}
                        </div>
                        <Quote className="w-4 h-4 text-muted-foreground/40 shrink-0" />
                      </div>
                      <h3 className="text-base font-bold text-card-foreground leading-snug">
                        {item.headline}
                      </h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        "{item.experience}"
                      </p>
                    </div>

                    <div className="pt-4 border-t border-border/80">
                      <p className="text-sm font-bold text-foreground truncate">{item.author_name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {item.author_role}
                        {item.target_course ? ` · ${item.target_course}` : ''}
                        {` · ${dateLabel}`}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
              <p className="text-base font-bold text-foreground">No matching reviews yet</p>
              <p className="text-sm text-muted-foreground">
                {searchQuery || ratingFilter !== 'all'
                  ? 'Try clearing your search or rating filter.'
                  : 'Be the first registered scholar to leave a review above!'}
              </p>
            </div>
          )}
        </section>
      </main>

      <Footer />
      {ConfirmElement}
    </div>
  );
}
