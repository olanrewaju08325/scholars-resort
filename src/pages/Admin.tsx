import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { 
  LayoutDashboard, Users, BookOpen, FileQuestion, CreditCard, 
  Settings, Activity, ShieldAlert, LogOut, ChevronLeft, ChevronRight, 
  Search, Bell, Plus, MessageSquare, Menu, X, Sparkles, Trophy, Star,
  BarChart, List, Shield, DatabaseBackup, Megaphone, Mail, DollarSign, Gift, Calendar, Network, Globe, Brain, Swords, Key, Trash2, ShieldCheck, AlertTriangle, Video, FileText, RefreshCw
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { CorrectionQueueTab } from "./admin-tabs/CorrectionQueueTab";

// Sub-modules
import { DashboardTab } from './admin-tabs/DashboardTab';
import { StudentsTab } from './admin-tabs/StudentsTab';
import { PaymentsTab } from './admin-tabs/PaymentsTab';
import { SystemHealthTab } from './admin-tabs/SystemHealthTab';
import { SettingsTab } from './admin-tabs/SettingsTab';
import { SupportTab } from './admin-tabs/SupportTab';
import { AdminTournamentsTab } from './admin-tabs/AdminTournamentsTab';
import { AnalyticsTab } from './admin-tabs/AnalyticsTab';
import { LogsTab } from './admin-tabs/LogsTab';
import { BackupsTab } from './admin-tabs/BackupsTab';
import { AnnouncementsTab } from './admin-tabs/AnnouncementsTab';
import { TestimonialsTab } from './admin-tabs/TestimonialsTab';
import { BulkEmailTab } from './admin-tabs/BulkEmailTab';
import { RevenueReportingTab } from './admin-tabs/RevenueReportingTab';
import { StudentInsightsTab } from './admin-tabs/StudentInsightsTab';
import { ScholarshipTab } from './admin-tabs/ScholarshipTab';
import { ContentCalendarTab } from './admin-tabs/ContentCalendarTab';
import { ReferralTab } from './admin-tabs/ReferralTab';
import { SecurityTab } from './admin-tabs/SecurityTab';
import { WeeklyChallengesAdminTab } from './admin-tabs/WeeklyChallengesAdminTab';
import { AdminErrorBoundary } from '@/components/AdminErrorBoundary';
import { initAdminOfflineSync } from '@/services/offlineSyncService';
import { MaterialsTab } from './admin-tabs/MaterialsTab';
import { AdminLiteratureTab } from './admin-tabs/AdminLiteratureTab';
import { BadgesAdminTab } from './admin-tabs/BadgesAdminTab';
import { DatabaseDiagnosticsTab } from './admin-tabs/DatabaseDiagnosticsTab';
import { LeaderboardPrizesAdminTab } from './admin-tabs/LeaderboardPrizesAdminTab';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AdminNotificationSystem } from '@/components/admin/AdminNotificationSystem';
import { AdminThemeToggle } from '@/components/admin/AdminThemeToggle';
import { AdminSessionTimeout } from '@/components/admin/AdminSessionTimeout';

import { Sliders } from 'lucide-react';
import { AiMockConfigTab } from './admin-tabs/AiMockConfigTab';

// Consolidated Tab Modules
import { QuestionBankContentStudioTab } from './admin-tabs/QuestionBankContentStudioTab';
import { AcademicTaxonomyHubTab } from './admin-tabs/AcademicTaxonomyHubTab';
import { AICommandCenterTab } from './admin-tabs/AICommandCenterTab';
import { AdminPeerStudyRoomsTab } from './admin-tabs/AdminPeerStudyRoomsTab';
import { PdfVisualQuestionExtractor } from '@/components/admin/PdfVisualQuestionExtractor';
import { MissingDiagramAuditTab } from '@/components/admin/MissingDiagramAuditTab';

export default function Admin() {
  const { profile, user, signOut, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Read initial module from URL search query (?module=... or ?tab=...), fallback to sessionStorage, fallback to 'dashboard'
  const urlModule = searchParams.get('module') || searchParams.get('tab');
  const savedModule = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('scholar_admin_active_module') : null) ||
                      (typeof localStorage !== 'undefined' ? localStorage.getItem('scholar_admin_active_module') : null);
  const [activeModule, setActiveModuleState] = useState<string>(() => {
    return urlModule || savedModule || 'dashboard';
  });

  const setActiveModule = (moduleId: string) => {
    setActiveModuleState(moduleId);
    setSearchParams({ module: moduleId }, { replace: true });
    try {
      sessionStorage.setItem('scholar_admin_active_module', moduleId);
      localStorage.setItem('scholar_admin_active_module', moduleId);
    } catch {}
  };

  // Sync state if browser back/forward or external URL param changes
  useEffect(() => {
    const currentParam = searchParams.get('module') || searchParams.get('tab');
    if (currentParam && currentParam !== activeModule) {
      setActiveModuleState(currentParam);
      try {
        sessionStorage.setItem('scholar_admin_active_module', currentParam);
      } catch {}
    }
  }, [searchParams]);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  // Initialize offline sync queue listener
  useEffect(() => {
    initAdminOfflineSync();
  }, []);

  // Command Palette Simulation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'k') {
        e.preventDefault();
        document.getElementById('global-search')?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center p-4">
        <RefreshCw className="w-10 h-10 animate-spin text-primary mb-4" />
        <p className="text-sm text-muted-foreground font-semibold">Authenticating Admin OS Session...</p>
      </div>
    );
  }

  const AUTHORIZED_ADMIN_EMAILS = ['admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com'];
  const normalizedRole = (profile?.role || '').toLowerCase().trim();
  const isAdmin = normalizedRole === 'admin' ||
                  normalizedRole === 'super_admin' ||
                  normalizedRole === 'superadmin' ||
                  (profile?.email && AUTHORIZED_ADMIN_EMAILS.includes(profile.email.toLowerCase().trim())) || 
                  (user?.email && AUTHORIZED_ADMIN_EMAILS.includes(user.email.toLowerCase().trim()));

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center p-4">
        <ShieldAlert className="w-16 h-16 text-red-500 mb-6" />
        <h1 className="text-3xl font-bold mb-2">Access Denied</h1>
        <p className="text-muted-foreground mb-8">You require Enterprise Administrator privileges to access the Command Center.</p>
        <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
      </div>
    );
  }


  const navGroups = [
    {
      group: 'Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'analytics', label: 'Analytics', icon: BarChart },
        { id: 'insights', label: 'Student Insights', icon: Activity },
      ]
    },
    {
      group: 'Academic',
      items: [
        { id: 'question-bank-studio', label: 'Academic Content Studio', icon: FileQuestion },
        { id: 'academic-taxonomy', label: 'Academic Taxonomy Hub', icon: BookOpen },
        { id: 'literature', label: 'Literature & Novel Hub', icon: BookOpen },
        { id: 'materials', label: 'Resource Library', icon: BookOpen },
      ]
    },
    {
      group: 'Students',
      items: [
        { id: 'students', label: 'Users Directory', icon: Users },
        { id: 'peer-study-rooms', label: 'Peer Study Rooms', icon: Video },
        { id: 'support', label: 'Support Center', icon: MessageSquare },
        { id: 'correction-queue', label: 'Correction Queue', icon: AlertTriangle },
      ]
    },
    {
      group: 'Exams & Competitions',
      items: [
        { id: 'leaderboard-prizes', label: 'Leaderboard & Mock Prizes', icon: Gift },
        { id: 'tournaments', label: 'Tournaments', icon: Trophy },
        { id: 'weekly-challenges', label: 'Weekly Challenges', icon: Swords },
        { id: 'badges', label: 'Gamification Badges', icon: Trophy },
      ]
    },
    {
      group: 'AI',
      items: [
        { id: 'ai-command-center', label: 'AI Command Center', icon: Sparkles },
        { id: 'ai-mock-config', label: 'AI Mock Configurator', icon: Sliders },
      ]
    },
    {
      group: 'Business',
      items: [
        { id: 'revenue', label: 'Revenue & Sales', icon: DollarSign },
        { id: 'payments', label: 'Payment Transactions', icon: CreditCard },
        { id: 'scholarships', label: 'Scholarships', icon: Gift },
        { id: 'referrals', label: 'Referrals', icon: Network },
      ]
    },
    {
      group: 'Communication',
      items: [
        { id: 'announcements', label: 'Announcements', icon: Megaphone },
        { id: 'testimonials', label: 'Student Testimonies', icon: Star },
        { id: 'bulk-email', label: 'Bulk Email', icon: Mail },
        { id: 'calendar', label: 'Content Calendar', icon: Calendar },
      ]
    },
    {
      group: 'System',
      items: [
        { id: 'security', label: 'Security & Auth', icon: ShieldAlert },
        { id: 'logs', label: 'Audit Logs', icon: List },
        { id: 'health', label: 'System Health', icon: Activity },
        { id: 'db-diagnostics', label: 'Database Diagnostics', icon: Activity },
        { id: 'backups', label: 'Database Backups', icon: DatabaseBackup },
        { id: 'settings', label: 'Settings & Config', icon: Settings },
      ]
    }
  ];

  const allNavItems = navGroups.flatMap(g => g.items);
  const filteredNavItems = globalSearch.trim()
    ? allNavItems.filter(item =>
        item.label.toLowerCase().includes(globalSearch.trim().toLowerCase()) ||
        item.id.toLowerCase().includes(globalSearch.trim().toLowerCase())
      )
    : [];

  const renderModule = () => {
    switch(activeModule) {
      case 'dashboard': return <DashboardTab />;
      case 'analytics':
      case 'telemetry':
        return <AnalyticsTab />;
      case 'insights': return <StudentInsightsTab />;

      // Academic (Consolidated)
      case 'question-bank-studio':
      case 'questions':
      case 'image-questions':
      case 'content-studio': 
        return <QuestionBankContentStudioTab />;

      case 'academic-taxonomy':
      case 'subjects':
      case 'syllabus': 
        return <AcademicTaxonomyHubTab />;

      case 'pdf-visual-extractor': return <PdfVisualQuestionExtractor />;
      case 'missing-diagrams': return <MissingDiagramAuditTab />;
      case 'literature': return <AdminLiteratureTab />;
      case 'materials': return <MaterialsTab />;

      // Students
      case 'students': return <StudentsTab />;
      case 'peer-study-rooms': return <AdminPeerStudyRoomsTab />;
      case 'support': return <SupportTab />;
      case 'correction-queue': return <CorrectionQueueTab />;

      // Exams & Competitions
      case 'leaderboard-prizes': return <LeaderboardPrizesAdminTab />;
      case 'tournaments': return <AdminTournamentsTab />;
      case 'weekly-challenges': return <WeeklyChallengesAdminTab />;
      case 'badges': return <BadgesAdminTab />;

      // AI (Consolidated)
      case 'ai-command-center':
      case 'ai':
      case 'ai-studio':
      case 'ai-keys': 
        return <AICommandCenterTab />;
      case 'ai-mock-config':
        return <AiMockConfigTab />;

      // Business
      case 'revenue': return <RevenueReportingTab />;
      case 'payments': return <PaymentsTab />;
      case 'scholarships': return <ScholarshipTab />;
      case 'referrals': return <ReferralTab />;

      // Communication
      case 'announcements': return <AnnouncementsTab />;
      case 'testimonials': return <TestimonialsTab />;
      case 'bulk-email': return <BulkEmailTab />;
      case 'calendar': return <ContentCalendarTab />;

      // System
      case 'security': return <SecurityTab />;
      case 'logs': return <LogsTab />;
      case 'health':
      case 'platform-health':
        return <SystemHealthTab />;
      case 'db-diagnostics':
      case 'flow-validator':
      case 'env-cleanup':
        return <DatabaseDiagnosticsTab />;
      case 'backups': return <BackupsTab />;
      case 'settings':
      case 'smtp-health': 
        return <SettingsTab />;

      default: return <DashboardTab />;
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background flex flex-col md:flex-row overflow-hidden">
      
      {/* Sidebar - Desktop */}
      <aside className={`hidden md:flex flex-col border-r border-border bg-card transition-all duration-300 ${isSidebarCollapsed ? 'w-20' : 'w-72'}`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-border">
          {!isSidebarCollapsed && (
            <span className="font-display font-bold text-lg flex items-center gap-2 text-primary">
              <ShieldAlert className="w-5 h-5" /> Admin OS
            </span>
          )}
          {isSidebarCollapsed && <ShieldAlert className="w-6 h-6 text-primary mx-auto" />}
          <Button variant="ghost" size="icon" aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)} className="hidden md:flex">
            {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </Button>
        </div>
        
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4 custom-scrollbar">
          {navGroups.map((grp) => (
            <div key={grp.group} className="space-y-1">
              {!isSidebarCollapsed && (
                <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70">
                  {grp.group}
                </div>
              )}
              <div className="space-y-0.5">
                {grp.items.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setActiveModule(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl transition-all text-xs font-medium
                      ${activeModule === item.id 
                        ? 'bg-primary text-primary-foreground font-semibold shadow-xs' 
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }
                      ${isSidebarCollapsed ? 'justify-center' : 'justify-start'}
                    `}
                    title={isSidebarCollapsed ? `${grp.group}: ${item.label}` : undefined}
                  >
                    <item.icon className={`w-4 h-4 shrink-0 ${activeModule === item.id ? 'text-primary-foreground' : 'text-muted-foreground'}`} />
                    {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        
        <div className="p-4 border-t border-border">
          <Button variant="ghost" onClick={signOut} className={`w-full text-red-500 hover:text-red-600 hover:bg-red-500/10 ${isSidebarCollapsed ? 'justify-center px-0' : 'justify-start gap-3'}`}>
            <LogOut className="w-5 h-5" />
            {!isSidebarCollapsed && <span>Logout</span>}
          </Button>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="md:hidden sticky top-0 z-40 flex items-center justify-between h-16 px-4 border-b border-border bg-card">
        <span className="font-display font-bold text-lg text-primary flex items-center gap-2">
          <ShieldAlert className="w-5 h-5" /> Admin OS
        </span>
        <Button variant="ghost" size="icon" aria-label="Toggle mobile menu" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}>
          {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </Button>
      </div>

      {/* Mobile Menu Dropdown */}
      {isMobileMenuOpen && (
        <div className="md:hidden fixed top-16 inset-x-0 bottom-0 bg-background z-50 overflow-y-auto border-t border-border pb-safe">
          <nav className="p-4 space-y-4">
            {navGroups.map((grp) => (
              <div key={grp.group} className="space-y-1.5">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {grp.group}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {grp.items.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => { setActiveModule(item.id); setIsMobileMenuOpen(false); }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-xs font-medium
                        ${activeModule === item.id ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground bg-card border border-border'}
                      `}
                    >
                      <item.icon className="w-4 h-4" /> {item.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <Button variant="destructive" onClick={signOut} className="w-full mt-4 gap-2">
              <LogOut className="w-4 h-4" /> Logout
            </Button>
          </nav>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0 bg-muted/20">
        
        {/* Top Navbar */}
        <header className="h-16 flex items-center justify-between px-6 border-b border-border bg-background min-w-0">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <div className="relative w-full max-w-md hidden sm:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input 
                id="global-search"
                value={globalSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredNavItems.length > 0) {
                    setActiveModule(filteredNavItems[0].id);
                    setGlobalSearch('');
                    setSearchFocused(false);
                  } else if (e.key === 'Escape') {
                    setGlobalSearch('');
                    setSearchFocused(false);
                  }
                }}
                placeholder="Jump to admin tool... (Ctrl+K)" 
                className="pl-9 bg-muted/50 border-none focus-visible:ring-1" 
              />
              {searchFocused && globalSearch.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                  {filteredNavItems.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto py-1">
                      {filteredNavItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onMouseDown={() => {
                            setActiveModule(item.id);
                            setGlobalSearch('');
                            setSearchFocused(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-card-foreground hover:bg-muted transition-colors"
                        >
                          <item.icon className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="px-3 py-2.5 text-xs text-muted-foreground">
                      No matching admin module found.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          
          <div className="flex items-center gap-3 shrink-0">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => navigate('/dashboard')}
              className="hidden lg:flex items-center gap-2 text-xs font-semibold text-primary border-primary/30 hover:bg-primary/10"
            >
              <LayoutDashboard className="w-3.5 h-3.5" /> Student Dashboard
            </Button>
            <AdminSessionTimeout timeoutMinutes={15} warningSeconds={60} />
            <AdminThemeToggle />
            <AdminNotificationSystem onNavigate={(module) => setActiveModule(module)} />
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center font-bold text-primary text-sm uppercase ml-2 border border-primary/30" aria-label="User Profile">
              {profile?.full_name?.substring(0,2) || 'AD'}
            </div>
          </div>
        </header>
        
        {/* Module Content */}
        <div className="flex-1 overflow-y-auto overflow-x-auto min-w-0 w-full p-4 md:p-8">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-6">
            <span>Admin</span>
            <ChevronRight className="w-4 h-4" />
            <span className="text-foreground font-medium capitalize">{activeModule.replace('-', ' ')}</span>
          </div>
          
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 min-w-0 w-full">
            <AdminErrorBoundary key={activeModule} fallbackTitle={`Error rendering ${activeModule.replace('-', ' ')} module`}>
              {renderModule()}
            </AdminErrorBoundary>
          </div>
        </div>
      </main>
    </div>
    </TooltipProvider>
  );
}
