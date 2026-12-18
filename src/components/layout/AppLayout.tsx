import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Home, PlayCircle, Trophy, BookOpen, CalendarDays, Search, WifiOff,
  Timer, GraduationCap, HardDrive, LogOut, ShieldAlert, CloudUpload,
  RefreshCw, Menu, X, Zap, HelpCircle,
  Layers, Swords, Sparkles, User, ChevronRight, CheckCircle2, Gift,
  Flame, Coins, Star
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { CommandPalette } from '@/components/CommandPalette';
import { NotificationBell } from '@/components/NotificationBell';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PageTransition } from '@/components/PageTransition';
import { StudentLogoutDialog } from '@/components/StudentLogoutDialog';
import { OfflineErrorHandler } from '@/components/OfflineErrorHandler';
import { StudentGuideModal } from '@/components/onboarding/StudentGuideModal';
import { SequenceRewardsModal } from '@/components/gamification/SequenceRewardsModal';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { useState, useEffect } from 'react';
import { useSync } from '@/hooks/useSync';
import { getPendingQueueCount, processSyncQueue } from '@/lib/syncQueue';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';

export const AppLayout = () => {
  const { profile, user } = useAuth();
  const location = useLocation();
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [offlineNoticeDismissed, setOfflineNoticeDismissed] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showRewardsModal, setShowRewardsModal] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncingPending, setIsSyncingPending] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useSync();

  // Auto-prompt first-time students with friendly guide
  useEffect(() => {
    if (user?.id) {
      const guideSeen = localStorage.getItem(`scholars_guide_seen_${user.id}`);
      if (!guideSeen) {
        const timer = setTimeout(() => {
          setShowGuideModal(true);
          localStorage.setItem(`scholars_guide_seen_${user.id}`, 'true');
        }, 1500);
        return () => clearTimeout(timer);
      }
    }
  }, [user?.id]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : 'unset';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [drawerOpen]);

  useEffect(() => {
    const handleOnline = () => { setIsOffline(false); setOfflineNoticeDismissed(false); };
    const handleOffline = () => { setIsOffline(true); setOfflineNoticeDismissed(false); };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const checkPendingQueue = async () => {
      const count = await getPendingQueueCount();
      setPendingSyncCount(count);
    };

    checkPendingQueue();
    const interval = setInterval(checkPendingQueue, 4000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleKeyDown);
      clearInterval(interval);
    };
  }, [drawerOpen]);

  const handleManualSync = async () => {
    if (isOffline) {
      toast.warning('You are currently offline. Connect to internet to sync pending records.');
      return;
    }
    setIsSyncingPending(true);
    toast.info('Saving your offline practice progress...');
    await processSyncQueue();
    const newCount = await getPendingQueueCount();
    setPendingSyncCount(newCount);
    setIsSyncingPending(false);
    if (newCount === 0) {
      toast.success('All offline practice progress is saved to your account!');
    }
  };

  const triggerSearch = () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
  };

  const AUTHORIZED_ADMIN_EMAILS = ['admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com'];
  const userEmail = (user?.email || profile?.email || '').toLowerCase().trim();
  const isAdmin = profile?.role === 'admin' || AUTHORIZED_ADMIN_EMAILS.includes(userEmail);

  const studentNavGroups = [
    {
      groupTitle: 'STUDY & CBT',
      items: [
        { label: 'Dashboard', icon: Home, path: '/dashboard' },
        { label: 'CBT Exam Center', icon: Timer, path: '/cbt' },
        { label: 'Practice Questions', icon: PlayCircle, path: '/practice' },
        { label: 'Study Plan', icon: CalendarDays, path: '/plan' },
      ]
    },
    {
      groupTitle: 'LIBRARY & SYLLABUS',
      items: [
        { label: 'Offline Question Packs', icon: HardDrive, path: '/offline-packs' },
        { label: 'Literature & Novels', icon: BookOpen, path: '/novel-hub' },
        { label: 'Weakness Practice', icon: Zap, path: '/weakness' },
        { label: 'Flashcards', icon: Layers, path: '/flashcards' },
      ]
    },
    {
      groupTitle: 'ARENA & REWARDS',
      items: [
        { label: 'Prize Tournaments', icon: Swords, path: '/tournaments' },
        { label: 'National Leaderboard', icon: Trophy, path: '/leaderboard' },
        { label: 'Refer & Earn (₦)', icon: Gift, path: '/referrals' },
        { label: 'Scholarships', icon: GraduationCap, path: '/scholarship' },
      ]
    },
    {
      groupTitle: 'MY ACCOUNT',
      items: [
        { label: 'My Profile', icon: User, path: '/profile' },
        { label: 'Testimonials & Reviews', icon: Star, path: '/testimonials' },
        { label: 'Help & Support', icon: HelpCircle, path: '/support' },
      ]
    }
  ];

  const isActive = (path: string) => location.pathname === path;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
      {/* WCAG Skip to main content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <CommandPalette />

      {/* ========================================================================= */}
      {/* Desktop Sidebar (Persistent >= md / 768px)                                */}
      {/* ========================================================================= */}
      <aside
        aria-label="Student portal navigation"
        className="w-64 border-r border-border bg-card hidden md:flex flex-col sticky top-0 h-screen z-40 shrink-0"
      >
        <div className="p-4 pb-2 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Link to="/dashboard" className="flex items-center gap-2.5 text-base font-bold font-display text-foreground min-w-0">
              <img src="/icon-192.png" alt="Scholars Resort" className="w-7 h-7 rounded-lg object-cover border border-border shrink-0" />
              <span className="truncate">Scholars Resort</span>
            </Link>

            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="px-2 py-1.5 rounded-lg text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 transition-colors text-xs font-bold flex items-center gap-1 shrink-0"
              title="Open Student Quick Guide"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="text-[11px]">Guide</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRewardsModal(true)}
            className="w-full flex items-center justify-between p-2.5 rounded-xl bg-muted/50 border border-border hover:border-primary/40 transition-colors text-left group"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-amber-500 text-slate-950 shrink-0">
                <Flame className="w-3.5 h-3.5 fill-slate-950" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-foreground truncate tabular-nums">
                  {profile?.streak_days || 0} Day Streak
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  Rewards &amp; Milestones
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 flex items-center gap-1 tabular-nums shrink-0">
              <Coins className="w-3.5 h-3.5" aria-hidden="true" /> {profile?.coins || 0}
            </span>
          </button>

          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncingPending}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition-colors"
            >
              <span className="flex items-center gap-2">
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                Save Progress ({pendingSyncCount})
              </span>
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPending ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={triggerSearch}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors border border-border bg-muted/30"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quick Search...</span>
            </span>
            <kbd className="hidden sm:inline-flex h-4 items-center rounded border border-border bg-background px-1 font-mono text-[10px] font-medium text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        </div>

        <nav aria-label="Sidebar links" className="flex-1 px-3 space-y-4 overflow-y-auto custom-scrollbar pb-4 pt-1">
          {isAdmin && (
            <div className="mb-2">
              <Link
                to="/scholarresortadmin@benedict"
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-colors border ${
                  isActive('/scholarresortadmin@benedict')
                    ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30'
                    : 'bg-red-500/5 text-red-600 dark:text-red-400 hover:bg-red-500/10 border-red-500/20'
                }`}
              >
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Admin Command Center</span>
              </Link>
            </div>
          )}

          {studentNavGroups.map((group) => (
            <div key={group.groupTitle} className="space-y-1">
              <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {group.groupTitle}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.path);
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                        active
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <div className="flex items-center gap-3 truncate">
                        <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-primary-foreground' : 'text-muted-foreground'}`} aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.path === '/offline-packs' && (
                        <span className={`text-[10px] font-semibold uppercase shrink-0 ${
                          active ? 'text-primary-foreground/90' : 'text-emerald-600 dark:text-emerald-400'
                        }`}>
                          Offline
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-border bg-card space-y-2">
          <PWAInstallButton variant="full" />

          <div className="flex items-center justify-between gap-1 px-1">
            <NotificationBell />
            <div className="flex items-center gap-1">
              <ThemeToggle />
              <button
                type="button"
                onClick={() => setShowLogoutDialog(true)}
                title="Log Out"
                aria-label="Student Account and Logout"
                className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowLogoutDialog(true)}
            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left hover:bg-muted transition-colors group"
          >
            <div className="w-8 h-8 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center font-bold text-primary text-xs uppercase shrink-0">
              {profile?.full_name?.substring(0, 2) || 'ST'}
            </div>
            <div className="flex flex-col overflow-hidden flex-1 min-w-0">
              <span className="text-xs font-bold truncate group-hover:text-primary transition-colors">{profile?.full_name || 'Scholar Student'}</span>
              <span className="text-[11px] text-muted-foreground truncate">{user?.email}</span>
            </div>
          </button>
        </div>
      </aside>

      {/* ========================================================================= */}
      {/* Compact Mobile Header (Sticky < md / 768px — <=56px height)               */}
      {/* ========================================================================= */}
      <header className="md:hidden sticky top-0 z-40 h-14 bg-card/95 backdrop-blur-md border-b border-border px-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-foreground hover:bg-muted rounded-xl transition-colors"
            aria-label="Open Navigation Drawer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link to="/dashboard" className="flex items-center gap-2 font-bold text-foreground text-sm font-display truncate">
            <img src="/icon-192.png" alt="" className="w-6 h-6 rounded-md object-cover border border-border shrink-0" aria-hidden="true" />
            <span className="truncate">Scholars Resort</span>
          </Link>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncingPending}
              aria-label={`Sync ${pendingSyncCount} pending offline items`}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center gap-1 px-2 text-amber-600 dark:text-amber-400 text-xs font-bold rounded-xl hover:bg-muted"
            >
              <CloudUpload className="w-4 h-4" />
              <span className="tabular-nums">{pendingSyncCount}</span>
            </button>
          )}

          <button
            type="button"
            onClick={triggerSearch}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-colors"
            aria-label="Quick Search"
          >
            <Search className="w-4 h-4" />
          </button>

          <NotificationBell />
          <ThemeToggle />
        </div>
      </header>

      {/* ========================================================================= */}
      {/* Mobile Slide-Over Drawer Navigation Menu                                   */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              aria-hidden="true"
            />

            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 280 }}
              aria-label="Mobile menu"
              className="relative w-[85%] max-w-[320px] bg-card border-r border-border h-full flex flex-col shadow-2xl z-10 overflow-hidden"
            >
              <div className="p-3.5 border-b border-border flex items-center justify-between bg-card">
                <Link to="/dashboard" onClick={() => setDrawerOpen(false)} className="flex items-center gap-2.5 font-bold text-foreground text-base font-display">
                  <img src="/icon-192.png" alt="Scholars Resort" className="w-7 h-7 rounded-lg object-cover border border-border" />
                  <span>Scholars Resort</span>
                </Link>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  aria-label="Close navigation drawer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 mx-3 mt-3 rounded-2xl bg-muted/40 border border-border flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center font-bold text-primary text-xs uppercase shrink-0">
                    {profile?.full_name?.substring(0, 2) || 'ST'}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold truncate">{profile?.full_name || 'Scholar Student'}</span>
                    <span className="text-[11px] text-muted-foreground truncate">{user?.email}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary mt-0.5">
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      {isAdmin ? 'Administrator' : 'UTME Candidate'}
                    </span>
                  </div>
                </div>

                <Link
                  to="/profile"
                  onClick={() => setDrawerOpen(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-background hover:bg-muted text-foreground border border-border transition-colors shrink-0"
                  aria-label="View profile"
                >
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="mx-3 mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setShowRewardsModal(true);
                  }}
                  className="min-h-[44px] flex items-center justify-between px-3 py-2 rounded-xl bg-muted/60 border border-border text-left"
                >
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5 tabular-nums">
                    <Flame className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                    {profile?.streak_days || 0}d Streak
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setShowGuideModal(true);
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 text-primary border border-primary/20 text-xs font-bold"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  <span>App Guide</span>
                </button>
              </div>

              <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto custom-scrollbar">
                {isAdmin && (
                  <Link
                    to="/scholarresortadmin@benedict"
                    onClick={() => setDrawerOpen(false)}
                    className={`min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-bold transition-colors border ${
                      isActive('/scholarresortadmin@benedict')
                        ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                        : 'bg-red-500/5 text-red-500 hover:bg-red-500/10 border-red-500/20'
                    }`}
                  >
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
                    <span className="truncate">Admin Command Center</span>
                  </Link>
                )}

                {studentNavGroups.map((group) => (
                  <div key={group.groupTitle} className="space-y-1">
                    <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {group.groupTitle}
                    </div>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const active = isActive(item.path);
                        return (
                          <Link
                            key={item.path}
                            to={item.path}
                            onClick={() => setDrawerOpen(false)}
                            aria-current={active ? 'page' : undefined}
                            className={`min-h-[44px] flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                              active
                                ? 'bg-primary text-primary-foreground font-semibold'
                                : 'text-foreground/85 hover:bg-muted hover:text-foreground'
                            }`}
                          >
                            <div className="flex items-center gap-3 truncate">
                              <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-primary-foreground' : 'text-muted-foreground'}`} aria-hidden="true" />
                              <span className="truncate">{item.label}</span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>

              <div className="p-3 border-t border-border bg-card space-y-2 pb-safe">
                <PWAInstallButton variant="full" />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <ThemeToggle />
                    <span className="text-xs text-muted-foreground font-medium">Theme</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setShowLogoutDialog(true);
                    }}
                    className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Log Out</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Main Content Area                                                         */}
      {/* ========================================================================= */}
      <main id="main-content" className="flex-1 w-full max-w-[1440px] mx-auto overflow-y-auto relative pb-20 md:pb-6">
        {isOffline && !offlineNoticeDismissed && (
          <div className="w-full bg-destructive text-destructive-foreground px-3 py-2 text-xs sm:text-sm font-medium flex items-center justify-between gap-2 z-20">
            <div className="flex items-center justify-center gap-2 flex-1 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Offline Mode — Downloaded packs and cached questions remain ready.</span>
            </div>
            <button
              type="button"
              onClick={() => setOfflineNoticeDismissed(true)}
              aria-label="Dismiss offline banner"
              className="p-1 rounded-md hover:bg-black/15 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <PageTransition key={location.pathname}>
          <Outlet />
        </PageTransition>
      </main>

      <StudentLogoutDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog} />
      <StudentGuideModal open={showGuideModal} onOpenChange={setShowGuideModal} />
      <SequenceRewardsModal open={showRewardsModal} onOpenChange={setShowRewardsModal} />

      {/* ========================================================================= */}
      {/* Mobile Bottom Navigation Bar (Compact 5-tab thumb zone <= 56px + safe)    */}
      {/* ========================================================================= */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-border grid grid-cols-5 items-center h-14 pb-safe shadow-lg"
      >
        <Link
          to="/dashboard"
          aria-current={isActive('/dashboard') ? 'page' : undefined}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            isActive('/dashboard') ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Home className="w-5 h-5" aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link
          to="/cbt"
          aria-current={isActive('/cbt') ? 'page' : undefined}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            isActive('/cbt') ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Timer className="w-5 h-5" aria-hidden="true" />
          <span>CBT</span>
        </Link>
        <Link
          to="/practice"
          aria-current={isActive('/practice') ? 'page' : undefined}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            isActive('/practice') ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <PlayCircle className="w-5 h-5" aria-hidden="true" />
          <span>Practice</span>
        </Link>
        <Link
          to="/weakness"
          aria-current={isActive('/weakness') ? 'page' : undefined}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            isActive('/weakness') ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Sparkles className="w-5 h-5" aria-hidden="true" />
          <span>Weakness</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-muted-foreground hover:text-foreground transition-colors"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
          <span>Menu</span>
        </button>
      </nav>

      <OfflineErrorHandler />
    </div>
  );
};
