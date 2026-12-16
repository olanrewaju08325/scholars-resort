import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useStudentStats } from '@/hooks/useStudentStats';
import { Link } from 'react-router-dom';
import { WelcomeHero } from '@/components/dashboard/WelcomeHero';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { AIRecommendations } from '@/components/AIRecommendations';
import { WeeklyChallenge } from '@/components/dashboard/WeeklyChallenge';
import { JambScorePredictorCard } from '@/components/dashboard/JambScorePredictorCard';
import { DailyStudyTip } from '@/components/dashboard/DailyStudyTip';
import { DailyGoalTracker } from '@/components/dashboard/DailyGoalTracker';
import { StudyStreakCalendar } from '@/components/dashboard/StudyStreakCalendar';
import { DashboardSkeleton } from '@/components/dashboard/skeletons/DashboardSkeleton';
import { usePerfMonitoring } from '@/hooks/usePerfMonitoring';
import { Timer, TrendingUp, Users, CalendarDays, Zap } from 'lucide-react';
import { DailyFiveQuestionDrill } from '@/components/dashboard/DailyFiveQuestionDrill';
import { CbtHubGrid } from '@/components/dashboard/CbtHubGrid';
import { UserSubjectsQuickGrid } from '@/components/dashboard/UserSubjectsQuickGrid';
import { LearningProgressDashboard } from '@/components/dashboard/LearningProgressDashboard';
import { MistakeBankQuickCard } from '@/components/dashboard/MistakeBankQuickCard';
import { PeerStudyRoomWidget } from '@/components/dashboard/PeerStudyRoomWidget';
import { OfflineModeWidget } from '@/components/dashboard/OfflineModeWidget';
import { ReferralWalletCard } from '@/components/dashboard/ReferralWalletCard';

type DashboardTab = 'study' | 'progress' | 'community';

export default function Dashboard() {
  usePerfMonitoring('Dashboard');
  const { profile, loading } = useAuth();
  const { examsTaken, averageScore, streak, history, statsLoading } = useStudentStats();
  const [activeTab, setActiveTab] = useState<DashboardTab>('study');
  const stats = { examsTaken, averageScore, streak, history };

  if (statsLoading || loading || !profile) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground w-full overflow-x-hidden">
      <div className="container max-w-7xl mx-auto p-3 sm:p-6 space-y-6">
        <AnnouncementBanner />

        {/* Calm, unboxed section title bar (avoids duplicate sticky headers over AppLayout) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              JAMB / UTME Portal
            </p>
            <p className="text-sm text-muted-foreground">
              Everything organized around your mock exams and daily practice.
            </p>
          </div>
          <Link
            to="/plan"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <CalendarDays className="w-4 h-4 text-primary" aria-hidden="true" />
            Open Study Plan
          </Link>
        </div>

        {/* 1. Primary Action Focus: Start CBT Mock / Practice + Score Target */}
        <WelcomeHero profile={profile} stats={stats} />

        {/* 2. 1-Tap Launch Into Your 4 UTME Subjects */}
        <UserSubjectsQuickGrid />

        {/* 3. Progressive Disclosure Workspace Tabs (Zero lost features, zero endless scroll) */}
        <div className="space-y-5 pt-1">
          <div
            role="tablist"
            aria-label="Dashboard sections"
            className="grid grid-cols-3 sm:inline-flex gap-1.5 p-1.5 bg-muted/70 border border-border rounded-2xl w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'study'}
              onClick={() => setActiveTab('study')}
              className={`min-h-[44px] px-3 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'study'
                  ? 'bg-card text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Timer className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>Practice &amp; CBT</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'progress'}
              onClick={() => setActiveTab('progress')}
              className={`min-h-[44px] px-3 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'progress'
                  ? 'bg-card text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Progress</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'community'}
              onClick={() => setActiveTab('community')}
              className={`min-h-[44px] px-3 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                activeTab === 'community'
                  ? 'bg-card text-foreground shadow-xs border border-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Users className="w-4 h-4 text-purple-500 shrink-0" aria-hidden="true" />
              <span>Community</span>
            </button>
          </div>

          {activeTab === 'study' && (
            <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-6 min-w-0">
                <DailyFiveQuestionDrill userId={profile.id} />
                <CbtHubGrid />
              </div>
              <div className="lg:col-span-4 space-y-6 min-w-0">
                <OfflineModeWidget />
                <MistakeBankQuickCard />
              </div>
            </div>
          )}

          {activeTab === 'progress' && (
            <div role="tabpanel" className="space-y-6">
              <LearningProgressDashboard />
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-6 min-w-0">
                  <div className="space-y-3">
                    <h2 className="text-lg font-bold font-display text-foreground flex items-center gap-2">
                      <Zap className="w-5 h-5 text-primary" aria-hidden="true" />
                      <span>Recommended Study Steps</span>
                    </h2>
                    <AIRecommendations profileId={profile.id} examsData={stats.history} />
                  </div>
                  <MistakeBankQuickCard />
                </div>
                <div className="lg:col-span-4 space-y-6 min-w-0">
                  <JambScorePredictorCard history={stats.history} />
                  <DailyGoalTracker />
                  <StudyStreakCalendar />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'community' && (
            <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6 min-w-0">
                <PeerStudyRoomWidget />
                <WeeklyChallenge />
              </div>
              <div className="lg:col-span-5 space-y-6 min-w-0">
                <ReferralWalletCard profile={profile} />
                <DailyStudyTip />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
