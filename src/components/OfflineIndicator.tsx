import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Wifi, WifiOff, Download, RefreshCw, CheckCircle2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { syncWithSupabase } from '@/lib/sync';
import { processSyncQueue } from '@/lib/syncQueue';

const DISMISS_KEY = 'scholars_offline_banner_dismissed';

export const OfflineIndicator = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [justReconnected, setJustReconnected] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [dismissedOffline, setDismissedOffline] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setDismissedOffline(false);
      try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
      setJustReconnected(true);
      toast.success('Back online! Reconnecting to Scholars Resort cloud...');
      syncWithSupabase().catch(() => {});
      processSyncQueue().catch(() => {});
      const timer = setTimeout(() => setJustReconnected(false), 5000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOffline(true);
      setJustReconnected(false);
      setDismissedOffline(false);
      try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleDismissOffline = () => {
    setDismissedOffline(true);
    try { sessionStorage.setItem(DISMISS_KEY, 'true'); } catch {}
  };

  const handleRetryConnection = async () => {
    setCheckingConnection(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('/api/health', { method: 'HEAD', signal: controller.signal }).catch(() => null);
      clearTimeout(timeoutId);

      if (res && res.ok) {
        setIsOffline(false);
        setDismissedOffline(false);
        try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
        setJustReconnected(true);
        toast.success('Internet restored! Synced platform state.');
        syncWithSupabase().catch(() => {});
        processSyncQueue().catch(() => {});
        setTimeout(() => setJustReconnected(false), 4500);
      } else {
        setIsOffline(true);
        toast.info('Still offline. Your downloaded subjects & mock exams remain accessible in Downloads!');
      }
    } catch {
      setIsOffline(true);
      toast.info('Connection still unavailable. You can continue practicing in Offline Downloads.');
    } finally {
      setCheckingConnection(false);
    }
  };

  const isAlreadyInDownloads =
    location.pathname.startsWith('/offline-packs') ||
    location.pathname.startsWith('/offline');

  // Immersive CBT / Practice / Tournament screens have fixed bottom Prev/Next/Submit bars:
  // Never cover the bottom tap zone on phones or tablets — show a tiny dismissible top pill instead.
  const isImmersiveStudyRoute =
    location.pathname.startsWith('/practice/session') ||
    location.pathname.startsWith('/exam') ||
    location.pathname.startsWith('/cbt/') ||
    location.pathname.startsWith('/offline-cbt') ||
    location.pathname.startsWith('/offline-engine') ||
    (location.pathname.startsWith('/tournaments/') && location.pathname !== '/tournaments');

  return (
    <AnimatePresence>
      {/* 1A. Compact Top Pill during Immersive Practice / CBT Exam (Never blocks Prev/Next/Grid/Options) */}
      {isOffline && !dismissedOffline && isImmersiveStudyRoute && (
        <motion.div
          key="offline-pill-immersive"
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -24, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed top-14 sm:top-16 right-3 z-20 max-w-[calc(100vw-1.5rem)]"
        >
          <div className="bg-slate-950/95 text-white border border-amber-500/70 rounded-full pl-2.5 pr-1.5 py-1 shadow-lg flex items-center gap-2 backdrop-blur-md">
            <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-bold text-amber-200 whitespace-nowrap">Offline Mode</span>
            <button
              type="button"
              onClick={handleRetryConnection}
              disabled={checkingConnection}
              className="px-2 py-1 rounded-full text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              title="Retry network connection"
            >
              <RefreshCw className={`w-3 h-3 inline mr-1 ${checkingConnection ? 'animate-spin text-amber-400' : ''}`} />
              Retry
            </button>
            <button
              type="button"
              onClick={handleDismissOffline}
              aria-label="Dismiss offline notice"
              title="Dismiss offline notice"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      )}

      {/* 1B. Standard Offline Bar (Sits cleanly above mobile bottom tab bar & below drawers/modals) */}
      {isOffline && !dismissedOffline && !isImmersiveStudyRoute && (
        <motion.div
          key="offline-card-standard"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ type: 'spring', damping: 22, stiffness: 240 }}
          className="fixed bottom-16 md:bottom-5 left-3 right-3 md:left-auto md:right-6 md:max-w-lg z-30"
        >
          <div className="bg-slate-950/95 text-white border-2 border-amber-500/80 rounded-2xl p-3 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 backdrop-blur-md">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30">
                <WifiOff className="w-4 h-4 animate-pulse" aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-extrabold text-white flex items-center flex-wrap gap-1.5">
                  <span>No Internet Connection</span>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">Offline Vault Active</span>
                </p>
                <p className="text-[11px] text-slate-300 line-clamp-1">
                  Downloaded subjects &amp; CBT packs remain ready.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismissOffline}
                aria-label="Dismiss offline banner"
                title="Close offline banner"
                className="sm:hidden min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
              {!isAlreadyInDownloads && (
                <button
                  type="button"
                  onClick={() => {
                    handleDismissOffline();
                    navigate('/offline-packs');
                  }}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Downloads Hub</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRetryConnection}
                disabled={checkingConnection}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                title="Retry network connection"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingConnection ? 'animate-spin text-amber-400' : ''}`} />
                <span>{checkingConnection ? 'Checking...' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={handleDismissOffline}
                aria-label="Dismiss offline banner"
                title="Close offline banner"
                className="hidden sm:flex min-w-[36px] min-h-[36px] rounded-xl items-center justify-center text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* 2. Reconnected Toast Bar */}
      {!isOffline && justReconnected && (
        <motion.div
          key="reconnected-bar"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          className="fixed bottom-16 md:bottom-5 left-3 right-3 md:left-auto md:right-6 md:max-w-md z-30"
        >
          <div className="bg-slate-950 text-white border border-emerald-500/60 rounded-2xl p-3 shadow-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="text-xs min-w-0">
                <p className="font-bold text-white flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" /> Back Online
                </p>
                <p className="text-[11px] text-slate-400 truncate">All offline practice progress synchronized.</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setJustReconnected(false)}
              aria-label="Dismiss online notification"
              className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
