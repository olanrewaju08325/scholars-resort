import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, ArrowRight, Quote, MessageSquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getApiUrl } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';

export interface PublicTestimonial {
  id: string;
  author_name: string;
  author_role: string;
  target_course: string | null;
  rating: number;
  headline: string;
  experience: string;
  featured?: boolean;
  created_at: string;
}

export function TestimonialsShowcaseSection() {
  const { user } = useAuth();
  const [items, setItems] = useState<PublicTestimonial[]>([]);
  const [stats, setStats] = useState({ totalApproved: 0, averageRating: 5.0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(getApiUrl('/api/testimonials?limit=6'));
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.success) {
          setItems(Array.isArray(json.testimonials) ? json.testimonials : []);
          if (json.stats) {
            setStats({
              totalApproved: Number(json.stats.totalApproved || 0),
              averageRating: Number(json.stats.averageRating || 5.0)
            });
          }
        }
      } catch {
        // Keep silent fallback state
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  return (
    <section id="testimonials" className="py-24 relative z-10 border-b border-border bg-background">
      <div className="container mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-3">
              Student Testimonies
            </p>
            <h2 className="text-3xl md:text-5xl font-display font-extrabold text-foreground tracking-tight text-balance">
              What registered scholars say about studying here.
            </h2>
            <p className="text-base md:text-lg text-muted-foreground mt-4 leading-relaxed">
              Verified reviews from JAMB UTME candidates practicing with our CBT simulator, past questions, and study guides.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {stats.totalApproved > 0 && (
              <div className="px-4 py-2.5 rounded-xl border border-border bg-card flex items-center gap-3">
                <div className="flex items-center gap-1 text-amber-500">
                  <Star className="w-4 h-4 fill-amber-500" />
                  <span className="font-bold text-foreground font-mono tabular-nums">
                    {stats.averageRating.toFixed(1)}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground font-mono tabular-nums">
                  {stats.totalApproved} verified {stats.totalApproved === 1 ? 'review' : 'reviews'}
                </span>
              </div>
            )}
            <Button asChild variant="outline" className="rounded-xl font-semibold border-border">
              <Link to="/testimonials">
                {user ? 'Write or View Reviews' : 'All Testimonies'} <ArrowRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="h-56 rounded-2xl border border-border bg-card/60 animate-pulse p-6"
              />
            ))}
          </div>
        ) : items.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item) => {
              const dateLabel = new Date(item.created_at).toLocaleDateString('en-NG', {
                month: 'short',
                year: 'numeric'
              });
              return (
                <article
                  key={item.id}
                  className="bg-card border border-border rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors hover:border-primary/40"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1 text-amber-500" aria-label={`${item.rating} out of 5 stars`}>
                        {Array.from({ length: 5 }).map((_, starIdx) => (
                          <Star
                            key={starIdx}
                            className={`w-4 h-4 ${starIdx < item.rating ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/30'}`}
                          />
                        ))}
                      </div>
                      <Quote className="w-4 h-4 text-muted-foreground/40 shrink-0" />
                    </div>

                    <h3 className="text-base font-bold text-card-foreground leading-snug">
                      {item.headline}
                    </h3>

                    <p className="text-sm text-muted-foreground leading-relaxed line-clamp-4">
                      "{item.experience}"
                    </p>
                  </div>

                  <div className="pt-4 border-t border-border/80 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">
                        {item.author_name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {item.author_role}
                        {item.target_course ? ` · ${item.target_course}` : ''}
                        {` · ${dateLabel}`}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-8 md:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h3 className="text-xl font-bold text-card-foreground">
                Be among the first registered scholars to share your review
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Registered students can write a testimony on how Scholars Resort helps their JAMB UTME preparation and send private suggestions on areas we can improve.
              </p>
            </div>
            <Button asChild className="rounded-xl font-semibold shrink-0 px-6">
              <Link to={user ? '/testimonials' : '/signup'}>
                <MessageSquarePlus className="w-4 h-4 mr-2" />
                {user ? 'Write Your Testimony' : 'Register & Share Review'}
              </Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
