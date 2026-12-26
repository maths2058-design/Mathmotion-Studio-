import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onNewLesson?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ onNewLesson }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState<'android' | 'ios' | null>(null);
  const isDevPreviewHost =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  // Native Chromium / Android / Desktop install sheet
  if (!isDevPreviewHost && isInstallable && !isInstalled) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  // Android / iOS guided install modal when browser hasn't fired beforeinstallprompt
  if (!isInstalled && (isAndroid || isIOS)) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(isIOS ? 'ios' : 'android')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4" />
          Install App
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <h3 className="text-lg font-semibold text-slate-900">
                {showGuide === 'ios' ? 'Install on iPhone / iPad' : 'Install on Android'}
              </h3>
              {showGuide === 'ios' ? (
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-600">
                  {isDevPreviewHost && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      Open the published / shared app URL directly in Chrome on Android (outside the preview frame) to install it as a standalone app.
                    </p>
                  )}
                  <p>
                    1. Tap the <strong>⋮ menu</strong> (top-right) in Chrome on Android.<br />
                    2. Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).<br />
                    3. Confirm <strong>Install</strong> — MathMotion will open full-screen and keep your saved videos &amp; scripts locally on your phone.
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(null)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={onNewLesson}
      className="inline-flex min-h-[40px] items-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      New Animation
    </button>
  );
};
