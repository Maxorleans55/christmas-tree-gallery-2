import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { MEDIA_ACCEPT } from '../utils/convert';

/** Replace and Delete, under an opened photo or video of your own tree. App.tsx listens for the two events. */
const MediaActions: React.FC<{ id: string; onDone: () => void }> = ({ id, onDone }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [sure, setSure] = useState(false);

  // A second tap deletes, so nothing goes by accident
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 6000);
    return () => clearTimeout(timer);
  }, [sure]);

  const button = 'flex-1 flex items-center justify-center gap-2 h-11 rounded-full border text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2e24e]';
  return (
    <div className="flex gap-2 px-5 pb-4">
      <input
        ref={fileInput}
        type="file"
        accept={MEDIA_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          window.dispatchEvent(new CustomEvent('media-replace', { detail: { id, file } }));
          onDone();
        }}
      />
      <button onClick={() => fileInput.current?.click()} className={`${button} border-white/25 text-white hover:bg-white/10`}>
        <RefreshCw className="w-4 h-4" /> Replace
      </button>
      <button
        onClick={() => {
          if (!sure) { setSure(true); return; }
          window.dispatchEvent(new CustomEvent('media-delete', { detail: { id } }));
          onDone();
        }}
        className={`${button} ${sure ? 'border-red-500 bg-red-600 text-white' : 'border-red-400/50 text-red-300 hover:bg-red-500/15'}`}
      >
        <Trash2 className="w-4 h-4" /> {sure ? 'Sure? Delete' : 'Delete'}
      </button>
    </div>
  );
};

export default MediaActions;
