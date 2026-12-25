import React, { useEffect, useRef, useState } from 'react';
import { Gift, ImagePlus, Play, Trash2, X } from 'lucide-react';
import { GiftContent, GiftItem } from '../types';
import { MEDIA_ACCEPT } from '../utils/convert';
import { isVideoFile } from '../utils/video';

export const GIFT_MESSAGE_LIMIT = 200;
const ITEMS: { id: GiftItem; label: string; icon: string }[] = [
  { id: 'heart', label: 'Heart', icon: '❤️' },
  { id: 'teddy', label: 'Teddy', icon: '🧸' },
  { id: 'ring', label: 'Ring', icon: '💍' },
  { id: 'rose', label: 'Rose', icon: '🌹' },
  { id: 'letter', label: 'Letter', icon: '💌' },
];

const useEscape = (onClose: () => void) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
};

const Dialog: React.FC<{ label: string; onClose: () => void; children: React.ReactNode }> = ({ label, onClose, children }) => {
  useEscape(onClose);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/75"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0b1a12] p-5 md:p-6 text-white shadow-2xl">
        <button onClick={onClose} aria-label="Close" className="absolute top-3 right-3 z-10 flex items-center justify-center w-10 h-10 rounded-full bg-black/40 text-white/80 hover:text-white hover:bg-white/10">
          <X className="w-5 h-5" />
        </button>
        {children}
      </div>
    </div>
  );
};

/** What the visitor sees after opening a box that someone filled. */
export const GiftCard: React.FC<{ gift: GiftContent; onClose: () => void; onEdit?: () => void }> = ({ gift, onClose, onEdit }) => (
  <Dialog label="Your present" onClose={onClose}>
    <div className="pt-8 text-center">
      {gift.url && gift.mediaType === 'image' && (
        <img src={gift.url} alt={gift.message || 'A photo from the box'} className="w-full max-h-[50vh] object-contain rounded-2xl bg-black" />
      )}
      {gift.url && gift.mediaType === 'video' && (
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('video-preview', { detail: { url: gift.url, caption: gift.message } }))}
          className="relative block w-full rounded-2xl overflow-hidden bg-black"
          aria-label="Play the video"
        >
          <video src={gift.url} muted playsInline preload="metadata" className="w-full max-h-[50vh] object-contain" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="flex items-center justify-center w-14 h-14 rounded-full bg-white text-black"><Play className="w-6 h-6 ml-1" /></span>
          </span>
        </button>
      )}
      {gift.message && (
        <p dir="auto" className="mt-4 text-3xl leading-snug text-[#fff1a1] break-words" style={{ fontFamily: "'Great Vibes', cursive" }}>{gift.message}</p>
      )}
      {!gift.message && !gift.url && (
        <p className="text-5xl py-4">{ITEMS.find((i) => i.id === gift.item)?.icon}</p>
      )}
      {onEdit && (
        <button onClick={onEdit} className="mt-5 px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold">
          Change what's inside
        </button>
      )}
    </div>
  </Dialog>
);

/** Shown to the tree's owner when they open a box that is still free. */
export const EmptyBoxPrompt: React.FC<{ onFill: () => void }> = ({ onFill }) => (
  <button
    onClick={onFill}
    className="fixed left-1/2 top-[56%] -translate-x-1/2 z-[90] flex items-center gap-2 px-5 py-3 rounded-full bg-[#1cbd62] hover:bg-[#24d471] text-[#04140a] text-sm font-semibold shadow-2xl whitespace-nowrap"
  >
    <Gift className="w-4 h-4" />
    Put something in this box
  </button>
);

interface GiftEditorProps {
  box: number;
  gift?: GiftContent;
  defaultItem: GiftItem;
  prepareFile: (file: File, onProgress: (text: string) => void) => Promise<File>; // throws with a message to show
  onSave: (gift: GiftContent) => void;
  onEmpty: () => void;
  onClose: () => void;
}

export const GiftEditor: React.FC<GiftEditorProps> = ({ box, gift, defaultItem, prepareFile, onSave, onEmpty, onClose }) => {
  const [item, setItem] = useState<GiftItem>(gift?.item ?? defaultItem);
  const [message, setMessage] = useState(gift?.message ?? '');
  const [media, setMedia] = useState<{ url: string; mediaType: 'image' | 'video' } | null>(
    gift?.url ? { url: gift.url, mediaType: gift.mediaType ?? 'image' } : null
  );
  const [problem, setProblem] = useState('');
  const [preparing, setPreparing] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const length = Array.from(message).length;

  const pick = async (file?: File) => {
    if (!file) return;
    setProblem('');
    setPreparing('Checking your file…');
    try {
      const ready = await prepareFile(file, setPreparing);
      setMedia({ url: URL.createObjectURL(ready), mediaType: isVideoFile(ready) ? 'video' : 'image' });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That file could not be opened.');
    } finally {
      setPreparing('');
    }
  };

  return (
    <Dialog label="Fill this box" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSave({ box, item, message: message.trim() || undefined, ...(media ?? {}) }); }}>
        <h2 className="pr-10 text-xl font-semibold">Fill this box</h2>
        <p className="mt-1 mb-4 text-sm text-white/70">It stays wrapped until someone opens it.</p>

        <fieldset>
          <legend className="text-sm font-semibold mb-2">Gift that pops out</legend>
          <div className="grid grid-cols-5 gap-2">
            {ITEMS.map(({ id, label, icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={item === id}
                onClick={() => setItem(id)}
                className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-xs ${item === id ? 'border-[#f2e24e] bg-[#f2e24e]/15' : 'border-white/15 hover:bg-white/10'}`}
              >
                <span className="text-xl" aria-hidden="true">{icon}</span>
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="block mt-4 text-sm font-semibold">
          <span className="flex justify-between">Message <span className="font-normal text-white/60">{length}/{GIFT_MESSAGE_LIMIT}</span></span>
          <textarea
            dir="auto"
            rows={3}
            value={message}
            onChange={(e) => setMessage(Array.from(e.target.value).slice(0, GIFT_MESSAGE_LIMIT).join(''))}
            placeholder="Write something for them"
            className="mt-2 w-full rounded-xl bg-white/5 border border-white/25 px-3 py-2.5 text-base font-normal text-white placeholder:text-white/50 outline-none focus:border-[#f2e24e] resize-y"
          />
        </label>

        <p className="mt-4 mb-2 text-sm font-semibold">Photo or video</p>
        {media ? (
          <div className="flex items-center gap-3">
            {media.mediaType === 'video'
              ? <video src={media.url} muted playsInline preload="metadata" className="w-24 h-24 rounded-xl object-cover bg-black" />
              : <img src={media.url} alt="Chosen for this box" className="w-24 h-24 rounded-xl object-cover bg-black" />}
            <button type="button" onClick={() => setMedia(null)} className="flex items-center gap-2 px-4 py-2 rounded-full border border-white/20 hover:bg-white/10 text-sm">
              <Trash2 className="w-4 h-4" /> Take it out
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => fileInput.current?.click()} className="flex items-center justify-center gap-2 w-full py-3 rounded-xl border border-dashed border-white/30 hover:bg-white/5 text-sm">
            <ImagePlus className="w-4 h-4" /> Choose a photo or video
          </button>
        )}
        <input ref={fileInput} type="file" accept={MEDIA_ACCEPT} className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        {preparing && <p role="status" className="mt-2 text-sm text-[#fff1a1] break-words">{preparing}</p>}
        {problem && <p role="alert" className="mt-2 text-sm text-red-300">{problem}</p>}

        <button type="submit" disabled={Boolean(preparing)} className="mt-6 disabled:opacity-50 w-full py-3 rounded-full bg-[#1cbd62] hover:bg-[#24d471] text-[#04140a] font-semibold">Put it in the box</button>
        {gift && (
          <button type="button" onClick={onEmpty} className="mt-2 w-full py-2.5 rounded-full text-sm text-white/80 hover:bg-white/10">Empty this box</button>
        )}
      </form>
    </Dialog>
  );
};
