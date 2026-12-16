import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  // Never show install controls once running inside the installed PWA
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-primary/10 hover:bg-primary/20 border border-primary/25 text-primary font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
          variant === 'full' ? 'w-full px-4 py-2.5 text-sm' : 'px-3.5 py-2 text-xs'
        } ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card hover:bg-accent text-foreground font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
            variant === 'full' ? 'w-full px-4 py-2.5 text-sm' : 'px-3.5 py-2 text-xs'
          } ${className}`}
        >
          <Download className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
          <span>Add App to Home</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-card text-card-foreground border border-border p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/icon-192.png"
                    alt="Scholars CBT app icon"
                    className="w-11 h-11 rounded-xl border border-border shrink-0"
                  />
                  <div>
                    <h3 id="ios-install-title" className="text-base font-bold font-display text-foreground">
                      Install Scholars CBT
                    </h3>
                    <p className="text-xs text-muted-foreground">iPhone &amp; iPad Safari setup</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <ol className="space-y-3 text-sm text-foreground">
                <li className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 border border-border">
                  <Share className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 border border-border">
                  <PlusSquare className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
