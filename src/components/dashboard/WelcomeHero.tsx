import { Button } from '@/components/ui/button';
import { Target, CalendarDays, Zap, PlayCircle, Timer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { calculateLevel } from '@/lib/gamification';

interface WelcomeHeroProps {
  profile: any;
  stats?: any;
}

export const WelcomeHero = ({ profile, stats }: WelcomeHeroProps) => {
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 18) return 'Good Afternoon';
    return 'Good Evening';
  };

  const name = profile?.full_name?.split(' ')[0] || 'Scholar';
  const levelInfo = calculateLevel(profile?.xp || 0);
  const streakDays = profile?.streak_days || 0;

  const examDate = profile?.exam_date ? new Date(profile.exam_date) : new Date('2027-04-19');
  const daysLeft = Math.max(0, Math.ceil((examDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));

  return (
    <section
      aria-label="Student summary and primary actions"
      className="rounded-3xl bg-primary text-primary-foreground shadow-sm border border-primary/20 p-5 sm:p-8 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6"
    >
      <div className="space-y-4 max-w-xl">
        {/* Clean unboxed typographic metadata (no static capsule pill clutter) */}
        <p className="text-xs sm:text-sm font-medium text-primary-foreground/90 flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
          <span>Level {levelInfo.level}: {levelInfo.title}</span>
          <span aria-hidden="true">·</span>
          <span>{streakDays} day streak</span>
          <span aria-hidden="true">·</span>
          <span>{(profile?.xp || 0).toLocaleString()} XP</span>
        </p>

        <h1 className="text-2xl sm:text-4xl font-display font-extrabold tracking-tight text-primary-foreground">
          {getGreeting()}, {name}!
        </h1>

        <p className="text-sm sm:text-base text-primary-foreground/90 leading-relaxed max-w-md font-medium">
          Your next JAMB target is {daysLeft} days away. Pick up right where you left off with a timed mock exam or focused subject practice.
        </p>

        <div className="pt-1 flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <Button
            asChild
            size="lg"
            className="min-h-[48px] px-6 bg-white text-slate-900 hover:bg-slate-100 font-bold rounded-xl shadow-sm whitespace-nowrap"
          >
            <Link to="/cbt">
              <Timer className="w-4 h-4 mr-2" aria-hidden="true" />
              Start CBT Mock Exam
            </Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="min-h-[48px] px-6 border-primary-foreground/40 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/20 font-semibold rounded-xl whitespace-nowrap"
          >
            <Link to="/practice">
              <PlayCircle className="w-4 h-4 mr-2" aria-hidden="true" />
              Practice Subjects
            </Link>
          </Button>
        </div>
      </div>

      {/* 3 Crisp Tabular KPI Readouts */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 self-stretch lg:self-auto w-full lg:w-auto">
        <div className="bg-primary-foreground/10 border border-primary-foreground/20 rounded-2xl p-3 sm:p-4 flex flex-col items-center justify-center text-center min-w-[92px]">
          <CalendarDays className="w-5 h-5 text-primary-foreground mb-1" aria-hidden="true" />
          <div className="text-xl sm:text-2xl font-bold font-display tabular-nums">{daysLeft}</div>
          <div className="text-[11px] text-primary-foreground/85 font-semibold mt-0.5">Days left</div>
        </div>

        <div className="bg-primary-foreground/10 border border-primary-foreground/20 rounded-2xl p-3 sm:p-4 flex flex-col items-center justify-center text-center min-w-[92px]">
          <Target className="w-5 h-5 text-primary-foreground mb-1" aria-hidden="true" />
          <div className="text-xl sm:text-2xl font-bold font-display tabular-nums">{profile?.target_score || 300}</div>
          <div className="text-[11px] text-primary-foreground/85 font-semibold mt-0.5">Target UTME</div>
        </div>

        <div className="bg-primary-foreground/10 border border-primary-foreground/20 rounded-2xl p-3 sm:p-4 flex flex-col items-center justify-center text-center min-w-[92px]">
          <Zap className="w-5 h-5 text-primary-foreground mb-1" aria-hidden="true" />
          <div className="text-xl sm:text-2xl font-bold font-display tabular-nums">{stats?.examsTaken || 0}</div>
          <div className="text-[11px] text-primary-foreground/85 font-semibold mt-0.5">Mocks done</div>
        </div>
      </div>
    </section>
  );
};
