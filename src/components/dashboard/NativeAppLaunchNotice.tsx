import { useEffect, useState } from 'react';
import { Timer, PlayCircle, BookOpen, Smartphone, Sparkles, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function NativeAppLaunchNotice() {
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const isStandaloneMode = 
      window.matchMedia('(display-mode: standalone)').matches || 
      (window.navigator as any).standalone === true ||
      document.referrer.includes('android-app://');
    
    setIsStandalone(isStandaloneMode);

    const seen = sessionStorage.getItem('scholars_native_banner_dismissed');
    if (seen) setDismissed(true);
  }, []);

  if (!isStandalone || dismissed) return null;

  return (
    <div className="bg-primary text-primary-foreground px-4 py-3 shadow-md flex items-center justify-between gap-3 text-xs font-semibold">
      <div className="flex items-center gap-2.5 truncate">
        <Smartphone className="w-4 h-4 shrink-0 text-amber-300" />
        <span className="truncate">Scholars Resort CBT Engine running in Native App Mode</span>
      </div>
      <button 
        onClick={() => {
          setDismissed(true);
          sessionStorage.setItem('scholars_native_banner_dismissed', 'true');
        }}
        className="text-primary-foreground/80 hover:text-primary-foreground underline text-[11px] shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}
