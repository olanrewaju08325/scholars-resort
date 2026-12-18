import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { usePWAInstall } from '@/hooks/usePWAInstall';

export const InstallPrompt = () => {
  const location = useLocation();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [hasDwelt, setHasDwelt] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      const ts = Number(localStorage.getItem('pwa_prompt_dismissed_at') || 0);
      // Cooldown of 7 days before ever showing again
      return ts > 0 && Date.now() - ts < 7 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isInstalled || dismissed) return;

    const timer = setTimeout(() => setHasDwelt(true), 12000);
    const markInteraction = () => setHasInteracted(true);

    window.addEventListener('scroll', markInteraction, { once: true, passive: true });
    window.addEventListener('pointerdown', markInteraction, { once: true, passive: true });

    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', markInteraction);
      window.removeEventListener('pointerdown', markInteraction);
    };
  }, [isInstalled, dismissed]);

  const isImmersiveOrAdminRoute =
    location.pathname.startsWith('/practice/session') ||
    location.pathname.startsWith('/exam') ||
    location.pathname.startsWith('/cbt/') ||
    location.pathname.startsWith('/offline-cbt') ||
    location.pathname.startsWith('/offline-engine') ||
    location.pathname.includes('scholarresortadmin') ||
    (location.pathname.startsWith('/tournaments/') && location.pathname !== '/tournaments');

  const showPrompt = !isImmersiveOrAdminRoute && !isInstalled && !dismissed && isInstallable && hasDwelt && hasInteracted;

  const handleInstall = async () => {
    const accepted = await install();
    if (!accepted) {
      handleDismiss();
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('pwa_prompt_dismissed_at', String(Date.now()));
    } catch {}
  };

  return (
    <AnimatePresence>
      {showPrompt && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          role="region"
          aria-label="Install Scholars CBT app"
          className="fixed bottom-16 md:bottom-4 left-3 right-3 md:left-auto md:right-4 md:w-96 bg-card border border-border shadow-xl rounded-2xl p-4 z-30 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon-192.png"
              alt="Scholars CBT"
              className="w-10 h-10 rounded-xl border border-border shrink-0"
            />
            <div className="min-w-0">
              <h4 className="font-bold font-display text-sm text-foreground truncate">
                Install Scholars CBT
              </h4>
              <p className="text-xs text-muted-foreground leading-snug">
                Fast home-screen launch &amp; offline past questions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              onClick={handleInstall}
              className="min-h-[44px] px-3.5 rounded-xl font-semibold whitespace-nowrap"
            >
              <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Install
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="min-w-[44px] min-h-[44px] rounded-xl text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
