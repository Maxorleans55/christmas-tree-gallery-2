import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** The public snow globe (github.com/AeroQuant-Labs/christmas-snow-globe). Messages sent from it open there. */
const GLOBE_URL = 'https://christmas-snow-globe-tau.vercel.app/';

/** Opens the snow globe over the tree. The tree, its music and Santa's song wait until it is closed. */
const GlobePanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    window.dispatchEvent(new Event('stop-music'));
    window.dispatchEvent(new Event('globe-open'));
    closeRef.current?.focus();
    return () => { window.dispatchEvent(new Event('globe-close')); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Snow globe" className="fixed inset-0 z-[130] bg-[#014259]">
      <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-sm text-white/70">
        {navigator.onLine ? 'Opening the snow globe…' : 'The snow globe needs the internet. Connect and try again.'}
      </p>
      {navigator.onLine && (
        <iframe
          src={GLOBE_URL}
          title="Snow globe: write a Christmas message and send it"
          allow="autoplay; clipboard-write; web-share; fullscreen"
          className="absolute inset-0 w-full h-full border-0"
        />
      )}
      <button
        ref={closeRef}
        onClick={onClose}
        aria-label="Back to the tree"
        className="absolute flex items-center gap-2 h-11 min-w-[44px] justify-center px-3 rounded-full bg-black/60 hover:bg-black/80 border border-[#f5cf6b]/50 text-[#fff1a1] text-sm font-semibold transition-colors"
        style={{ top: 'max(0.75rem, env(safe-area-inset-top))', left: 'max(0.75rem, env(safe-area-inset-left))' }}
      >
        <X className="w-5 h-5" />
        <span className="hidden md:inline">Back to the tree</span>
      </button>
    </div>
  );
};

export default GlobePanel;
