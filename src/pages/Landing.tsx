import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { Footer } from '../components/Footer';
import {
  ArrowRight,
  BrainCircuit,
  LayoutDashboard,
  BarChart,
  Users,
  Trophy,
  Lock,
  Timer,
  WifiOff,
  CheckCircle2,
  BookOpen,
  Star,
  Laptop,
  Tablet,
  Smartphone,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { supabase } from '@/lib/supabase';
import { motion } from 'framer-motion';
import { TestimonialsShowcaseSection } from '@/components/TestimonialsShowcaseSection';
import { useAuth } from '@/context/AuthContext';
import { detectStandaloneMode } from '@/hooks/usePWAInstall';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import {
  DEVICE_MODE_META,
  type DeviceMode,
  detectHardwareDeviceMode,
  getStoredDeviceMode,
  setStoredDeviceMode,
} from '@/utils/deviceMode';

export default function Landing() {
  const { user, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const forceWebOverview = searchParams.get('web') === '1';
  const isStandaloneApp = detectStandaloneMode() && !forceWebOverview;

  const [stats, setStats] = useState({ students: 1250, exams: 25400 });
  const [daysToJamb, setDaysToJamb] = useState(0);
  const [selectedDeviceMode, setSelectedDeviceMode] = useState<DeviceMode>(
    () => getStoredDeviceMode() || detectHardwareDeviceMode()
  );
  const [telegramSupport, setTelegramSupport] = useState('https://t.me/+6dtsZgQpwrNhZDM8');
  const [telegramAnnouncements, setTelegramAnnouncements] = useState('https://t.me/+9WU6HrQE6DJhYTRk');

  const handleSelectDeviceMode = (mode: DeviceMode) => {
    setSelectedDeviceMode(mode);
    setStoredDeviceMode(mode);
  };

  // Dynamic Landing Page Feature Cards
  const [card1, setCard1] = useState({
    title: 'AI Personal Tutor',
    desc: 'Stuck on a Physics equation or Chemistry reaction? Get clear step-by-step explanations broken down for SS3 & UTME standards.',
  });
  const [card2, setCard2] = useState({
    title: 'Exact CBT Replica',
    desc: 'Mirrors the official JAMB UTME environment with timer controls, question grid navigation, calculator, and 8-key shortcuts.',
  });
  const [card3, setCard3] = useState({
    title: 'Weakness Analytics',
    desc: 'Measures your speed and accuracy per topic and points you directly to the areas costing you marks.',
  });
  const [card4, setCard4] = useState({
    title: 'National Mocks & Battles',
    desc: 'Compete against fellow Nigerian UTME candidates in weekly tournaments and track your percentile.',
  });
  const [card5, setCard5] = useState({
    title: 'Adaptive Revision & Offline Packs',
    desc: 'Download past question packs for zero-data practice and review missed questions without internet interruptions.',
  });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: settings } = await supabase
          .from('admin_settings')
          .select('setting_value')
          .eq('setting_key', 'global_config')
          .single();
        const targetDate = settings?.setting_value?.jamb_date
          ? new Date(settings.setting_value.jamb_date)
          : new Date('2027-04-19T08:00:00');

        const diff = Math.floor((targetDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
        setDaysToJamb(diff > 0 ? diff : 0);

        if (settings?.setting_value?.telegram_support_link) {
          setTelegramSupport(settings.setting_value.telegram_support_link);
        }
        if (settings?.setting_value?.telegram_announcement_link) {
          setTelegramAnnouncements(settings.setting_value.telegram_announcement_link);
        }

        const { data: landingSettings } = await supabase
          .from('admin_settings')
          .select('setting_value')
          .eq('setting_key', 'landing_config')
          .maybeSingle();
        if (landingSettings?.setting_value) {
          const lConf = landingSettings.setting_value;
          if (lConf.card1_title) setCard1((prev) => ({ ...prev, title: lConf.card1_title }));
          if (lConf.card1_desc) setCard1((prev) => ({ ...prev, desc: lConf.card1_desc }));
          if (lConf.card2_title) setCard2((prev) => ({ ...prev, title: lConf.card2_title }));
          if (lConf.card2_desc) setCard2((prev) => ({ ...prev, desc: lConf.card2_desc }));
          if (lConf.card3_title) setCard3((prev) => ({ ...prev, title: lConf.card3_title }));
          if (lConf.card3_desc) setCard3((prev) => ({ ...prev, desc: lConf.card3_desc }));
          if (lConf.card4_title) setCard4((prev) => ({ ...prev, title: lConf.card4_title }));
          if (lConf.card4_desc) setCard4((prev) => ({ ...prev, desc: lConf.card4_desc }));
          if (lConf.card5_title) setCard5((prev) => ({ ...prev, title: lConf.card5_title }));
          if (lConf.card5_desc) setCard5((prev) => ({ ...prev, desc: lConf.card5_desc }));
        }

        const { count: studentsCount } = await supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'student');
        if (studentsCount) setStats((s) => ({ ...s, students: Math.max(1245, studentsCount) }));
      } catch (e) {
        console.error(e);
      }
    };
    fetchData();
  }, []);

  // Installed PWA / Standalone Mode:
  // Signed-in students land directly inside the CBT & Practice workspace — never a marketing page.
  if (isStandaloneApp && !authLoading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  // Signed-out Installed App Entry Screen: looks and feels like a real mobile/desktop app shell.
  if (isStandaloneApp && !authLoading && !user) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:font-semibold"
        >
          Skip to main content
        </a>

        <header className="px-4 sm:px-6 h-16 flex items-center justify-between border-b border-border bg-card/80 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <img src="/icon-192.png" alt="Scholars CBT" className="w-8 h-8 rounded-lg border border-border" />
            <span className="font-display font-bold text-base tracking-tight">Scholars CBT</span>
          </div>
          <ThemeToggle />
        </header>

        <main id="main-content" className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <section className="lg:col-span-7 bg-card border border-border rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/icon-192.png"
                    alt="Scholars Resort"
                    className="w-14 h-14 rounded-2xl border border-border shadow-xs shrink-0"
                  />
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-foreground leading-tight">
                      Scholars Resort CBT
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                      JAMB UTME Exam Simulator &amp; Offline Practice App
                    </p>
                  </div>
                </div>

                <p className="text-sm sm:text-base text-foreground/85 leading-relaxed">
                  Sign in to resume your timed 4-subject UTME mocks, download past questions for zero-data practice, and review missed topics.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3.5 rounded-xl bg-muted/50 border border-border flex items-start gap-3">
                    <Timer className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-bold text-foreground">Realistic CBT Timer</div>
                      <div className="text-xs text-muted-foreground">8-Key &amp; touch exam controls</div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-muted/50 border border-border flex items-start gap-3">
                    <WifiOff className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-bold text-foreground">Works Offline</div>
                      <div className="text-xs text-muted-foreground">Saved packs sync automatically</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <Button asChild size="lg" className="w-full min-h-[48px] text-base font-bold rounded-xl">
                  <Link to="/login">
                    Sign In to Start Practice
                    <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="w-full min-h-[48px] text-base font-semibold rounded-xl">
                  <Link to="/signup">Create Free Student Account</Link>
                </Button>
              </div>
            </section>

            <aside className="lg:col-span-5 bg-muted/30 border border-border rounded-3xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h2 className="text-base font-display font-bold text-foreground">Quick App Links</h2>
                <div className="space-y-2">
                  <Link
                    to="/testimonials"
                    className="flex items-center justify-between p-3.5 min-h-[48px] rounded-xl bg-card border border-border hover:border-primary/40 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                      <Star className="w-4 h-4 text-amber-500" aria-hidden="true" />
                      Student Testimonies
                    </span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/features"
                    className="flex items-center justify-between p-3.5 min-h-[48px] rounded-xl bg-card border border-border hover:border-primary/40 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                      <BookOpen className="w-4 h-4 text-primary" aria-hidden="true" />
                      Study &amp; CBT Features
                    </span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/pricing"
                    className="flex items-center justify-between p-3.5 min-h-[48px] rounded-xl bg-card border border-border hover:border-primary/40 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      Plans &amp; Upgrades
                    </span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span className="tabular-nums font-medium">{daysToJamb} days to UTME</span>
                <Link to="/?web=1" className="text-primary font-semibold hover:underline">
                  Full Website Overview
                </Link>
              </div>
            </aside>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden font-sans selection:bg-primary/30 transition-colors duration-300">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:font-semibold"
      >
        Skip to main content
      </a>

      <Navbar />

      <main id="main-content">
        {/* 1. Calm, Accessible Hero Section */}
        <section className="relative py-16 sm:py-24 container mx-auto px-4 sm:px-6 text-center">
          <div className="max-w-4xl mx-auto flex flex-col items-center">
            <p className="text-xs sm:text-sm font-semibold tracking-wide text-primary uppercase mb-4">
              Smart JAMB UTME &amp; CBT Practice Platform
            </p>

            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="text-4xl sm:text-5xl md:text-6xl font-display font-extrabold leading-[1.1] tracking-tight mb-5 text-foreground"
            >
              The smart way to{' '}
              <span className="text-primary">crush your JAMB score.</span>
            </motion.h1>

            <p className="text-base sm:text-lg text-muted-foreground mb-8 max-w-2xl font-medium leading-relaxed">
              Stop guessing and practice with purpose. Scholars Resort pinpoints your weak topics, builds a clear study schedule, and replicates the exact JAMB CBT interface.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto">
              <Button asChild size="lg" className="min-h-[48px] px-7 text-base rounded-xl font-bold bg-primary text-primary-foreground">
                <Link to={user ? '/dashboard' : '/signup'}>
                  {user ? 'Open Student App' : 'Start Practicing Free'}
                  <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="min-h-[48px] px-7 text-base rounded-xl border-border bg-card text-foreground hover:bg-accent font-semibold">
                <Link to="/pricing">View Pricing Plans</Link>
              </Button>
              <PWAInstallButton variant="compact" className="min-h-[48px] px-5 text-sm" />
            </div>

            {/* Clean, unboxed metrics with tabular figures (no static pill capsules) */}
            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-muted-foreground tabular-nums">
              <span className="inline-flex items-center gap-2 text-foreground">
                <Users className="w-4 h-4 text-primary" aria-hidden="true" />
                {stats.students.toLocaleString()}+ Active UTME Candidates
              </span>
              <span aria-hidden="true" className="text-border hidden sm:inline">·</span>
              <span className="inline-flex items-center gap-2 text-foreground">
                <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                {stats.exams.toLocaleString()}+ CBT Exams Completed
              </span>
            </div>
          </div>
        </section>

        {/* 2. Authentic Interactive Workspace Preview (No broken external image dependencies) */}
        <section className="pb-16 md:pb-24">
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <div className="rounded-2xl overflow-hidden border border-border bg-card shadow-lg">
              <div className="h-11 border-b border-border flex items-center justify-between px-4 bg-muted/60">
                <div className="flex items-center gap-2">
                  <img src="/icon-192.png" alt="" className="w-5 h-5 rounded" aria-hidden="true" />
                  <span className="text-xs font-bold text-foreground">Scholars CBT Engine</span>
                </div>
                <div className="text-xs text-muted-foreground font-mono flex items-center gap-1.5 font-medium">
                  <Lock className="w-3 h-3 text-primary" aria-hidden="true" />
                  <span>scholarsresort.com/cbt</span>
                </div>
                <span className="text-xs font-mono font-bold text-primary tabular-nums">
                  01:48:20
                </span>
              </div>

              <div className="p-5 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 bg-background/60">
                <div className="md:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                    <span className="text-primary font-bold">Use of English · Question 14 of 180</span>
                    <span>A / B / C / D Keyboard Ready</span>
                  </div>
                  <p className="text-sm sm:text-base font-medium text-foreground leading-relaxed">
                    Choose the option opposite in meaning to the underlined word: The principal commended the student for his <span className="underline decoration-primary decoration-2">diligence</span> during the science exhibition.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                    <div className="p-3 rounded-xl border border-border bg-card flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full border border-border flex items-center justify-center text-xs font-bold">A</span>
                      <span>Perseverance</span>
                    </div>
                    <div className="p-3 rounded-xl border-2 border-primary bg-primary/10 text-foreground font-semibold flex items-center justify-between">
                      <span className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">B</span>
                        <span>Indolence</span>
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-card flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full border border-border flex items-center justify-center text-xs font-bold">C</span>
                      <span>Brilliance</span>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-card flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full border border-border flex items-center justify-center text-xs font-bold">D</span>
                      <span>Confidence</span>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-4 rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-foreground mb-2">Question Navigator</div>
                    <div className="grid grid-cols-5 gap-1.5 text-[11px] font-mono tabular-nums">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((num) => {
                        const isCurrent = num === 14;
                        const isAnswered = num < 14 && num !== 9;
                        const isFlagged = num === 9;
                        return (
                          <div
                            key={num}
                            className={`h-7 rounded-md border flex items-center justify-center font-bold ${
                              isCurrent
                                ? 'bg-primary text-primary-foreground border-primary'
                                : isFlagged
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                                  : isAnswered
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                    : 'bg-muted/40 text-muted-foreground border-border'
                            }`}
                          >
                            {isAnswered ? `✓${num}` : isFlagged ? `⚑${num}` : num}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground leading-snug">
                    Paired icon + shape indicators ensure clear tracking for all learners, including color-blind students.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2B. Choose Your Primary Device & One-Account Policy (Desktop Recommended) */}
        <section className="pb-16 md:pb-20">
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <div className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-5">
                <div className="space-y-1.5 max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">
                    One Account · One Paired Device
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-foreground">
                    Choose the device you want to pay for
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    We recommend using <strong className="text-foreground">Desktop / Laptop (System)</strong> for the closest JAMB exam-hall simulation, while Tablet and Phone modes are cleanly fitted for mobile study. Once activated, your account locks strictly to <strong className="text-foreground">one device &amp; chosen mode</strong>.
                  </p>
                </div>
                <div className="shrink-0 flex flex-col sm:flex-row gap-2.5">
                  <Button asChild size="lg" className="min-h-[46px] font-bold rounded-xl">
                    <Link to={`/pricing?device=${selectedDeviceMode}`}>
                      Pay for {DEVICE_MODE_META[selectedDeviceMode].shortLabel}
                      <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4" role="radiogroup" aria-label="Primary Device Mode">
                {(['desktop', 'tablet', 'phone'] as DeviceMode[]).map((modeKey) => {
                  const meta = DEVICE_MODE_META[modeKey];
                  const isSelected = selectedDeviceMode === modeKey;
                  const Icon = modeKey === 'desktop' ? Laptop : modeKey === 'tablet' ? Tablet : Smartphone;

                  return (
                    <button
                      key={modeKey}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectDeviceMode(modeKey)}
                      className={`text-left p-5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-4 min-h-[168px] ${
                        isSelected
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm'
                          : 'border-border bg-muted/20 hover:border-primary/40 hover:bg-muted/40'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                          }`}>
                            <Icon className="w-5 h-5" aria-hidden="true" />
                          </div>
                          {meta.recommended && (
                            <span className="text-[11px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              Recommended
                            </span>
                          )}
                        </div>
                        <h3 className="font-display font-bold text-base sm:text-lg text-foreground">
                          {meta.label}
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {meta.summary}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs font-semibold">
                        <span className={isSelected ? 'text-primary' : 'text-muted-foreground'}>
                          {meta.lockNote}
                        </span>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Verified Student Testimonies */}
        <TestimonialsShowcaseSection />

        {/* 4. Features Grid */}
        <section className="py-20 relative z-10 bg-muted/30 border-y border-border">
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
            <div className="max-w-3xl mb-12">
              <h2 className="text-3xl md:text-4xl font-display font-extrabold mb-4 text-foreground">
                Everything you need to <span className="text-primary">excel.</span>
              </h2>
              <p className="text-base sm:text-lg text-muted-foreground font-medium leading-relaxed">
                Focused exam simulation, clear explanations, and practical progress tracking without distractions.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="md:col-span-2 bg-card border border-border rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div>
                  <BrainCircuit className="w-10 h-10 text-primary mb-4" aria-hidden="true" />
                  <h3 className="text-xl sm:text-2xl font-bold mb-2 text-card-foreground">{card1.title}</h3>
                  <p className="text-muted-foreground text-sm sm:text-base max-w-xl leading-relaxed">{card1.desc}</p>
                </div>

                <div className="bg-muted/60 border border-border rounded-xl p-4 w-full max-w-md space-y-2.5">
                  <div className="text-xs font-semibold text-muted-foreground">Student question</div>
                  <div className="bg-background text-foreground border border-border p-3 rounded-lg text-xs font-medium">
                    Explain Newton&apos;s second law simply for JAMB.
                  </div>
                  <div className="bg-primary/10 border border-primary/20 text-foreground p-3 rounded-lg text-xs leading-relaxed font-medium">
                    Force = mass × acceleration (F = ma). Larger force or smaller mass means faster acceleration.
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border rounded-2xl p-6 sm:p-8">
                <LayoutDashboard className="w-9 h-9 text-primary mb-4" aria-hidden="true" />
                <h3 className="text-xl font-bold mb-2 text-card-foreground">{card2.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{card2.desc}</p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-6 sm:p-8">
                <BarChart className="w-9 h-9 text-amber-500 mb-4" aria-hidden="true" />
                <h3 className="text-xl font-bold mb-2 text-card-foreground">{card3.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{card3.desc}</p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-6 sm:p-8">
                <Trophy className="w-9 h-9 text-purple-500 mb-4" aria-hidden="true" />
                <h3 className="text-xl font-bold mb-2 text-card-foreground">{card4.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{card4.desc}</p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-6 sm:p-8">
                <WifiOff className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mb-4" aria-hidden="true" />
                <h3 className="text-xl font-bold mb-2 text-card-foreground">{card5.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{card5.desc}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. JAMB Exam Countdown Section */}
        <section className="py-20 relative z-10">
          <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
            <div className="bg-primary text-primary-foreground rounded-3xl p-6 sm:p-10 md:p-12 text-center shadow-lg">
              <h2 className="text-2xl md:text-4xl font-display font-extrabold text-white mb-6">
                JAMB UTME is approaching fast
              </h2>

              <div className="flex justify-center gap-4 md:gap-8 mb-8 tabular-nums">
                <div className="flex flex-col items-center">
                  <div className="w-20 h-24 md:w-28 md:h-32 bg-black/30 rounded-2xl flex items-center justify-center text-4xl md:text-6xl font-bold text-white font-mono border border-white/20">
                    {Math.floor(daysToJamb / 30)}
                  </div>
                  <span className="text-white/90 mt-2.5 font-semibold uppercase tracking-widest text-xs">
                    Months
                  </span>
                </div>
                <div className="text-4xl md:text-6xl font-bold text-white/60 self-center pb-6" aria-hidden="true">
                  :
                </div>
                <div className="flex flex-col items-center">
                  <div className="w-20 h-24 md:w-28 md:h-32 bg-black/30 rounded-2xl flex items-center justify-center text-4xl md:text-6xl font-bold text-white font-mono border border-white/20">
                    {daysToJamb % 30}
                  </div>
                  <span className="text-white/90 mt-2.5 font-semibold uppercase tracking-widest text-xs">
                    Days
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-center gap-6">
                <Button
                  asChild
                  size="lg"
                  className="bg-white text-slate-900 hover:bg-slate-100 min-h-[48px] px-8 text-base rounded-xl font-extrabold shadow-md"
                >
                  <Link to="/signup">Start Your Preparation Now</Link>
                </Button>

                <div className="w-full max-w-2xl mt-4 pt-6 border-t border-white/20">
                  <h3 className="text-base md:text-lg font-bold text-white mb-4">
                    Join Our Official Telegram Platforms
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <a
                      href={telegramSupport}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-3 min-h-[56px] bg-black/30 hover:bg-black/45 border border-white/25 rounded-2xl px-4 py-3 text-white font-bold transition-colors text-sm"
                    >
                      <div className="text-left">
                        <div className="font-extrabold text-white text-sm">Join Support System</div>
                        <div className="text-xs text-white/80 font-normal">Direct help &amp; setup support</div>
                      </div>
                    </a>

                    <a
                      href={telegramAnnouncements}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-3 min-h-[56px] bg-black/30 hover:bg-black/45 border border-white/25 rounded-2xl px-4 py-3 text-white font-bold transition-colors text-sm"
                    >
                      <div className="text-left">
                        <div className="font-extrabold text-white text-sm">Join Announcements</div>
                        <div className="text-xs text-white/80 font-normal">Exam updates &amp; study keys</div>
                      </div>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
