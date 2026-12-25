import React, { useEffect, useRef, useState } from 'react';
import { X, Play, Pause, Volume2, VolumeX, Maximize, RotateCcw } from 'lucide-react';
import MediaActions from './MediaActions';

interface VideoPreviewProps {
  url: string;
  caption?: string;
  editId?: string; // the photo frame it hangs in, when the visitor may change it
  onClose: () => void;
}

const fmt = (s: number) => {
  if (!isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
};

const VideoPreview: React.FC<VideoPreviewProps> = ({ url, caption, editId, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const tries = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Put keyboard focus on Close so Tab/Enter work straight away
  useEffect(() => { closeRef.current?.focus(); }, []);

  // Start playing with sound (the click that opened this counts as a user gesture)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    tries.current = 0;
    setFailed(false);
    v.src = url;
    v.muted = false;
    start();
    return () => {
      clearTimeout(retry.current);
      v.removeAttribute('src');
      v.load(); // lets go of the video decoder at once, for the next video
    };
  }, [url]);

  const start = () => {
    const v = videoRef.current;
    if (!v) return;
    v.play().catch((error) => {
      if (error?.name !== 'NotAllowedError') return; // still loading, or being tried again
      v.muted = true;
      setMuted(true);
      v.play().catch(() => {});
    });
  };

  // The computer decodes only a few videos at a time, so a good video can fail at first: try again before giving up
  const onProblem = () => {
    clearTimeout(retry.current);
    if (tries.current >= 4) {
      setFailed(true);
      return;
    }
    tries.current += 1;
    retry.current = setTimeout(() => {
      videoRef.current?.load();
      start();
    }, 400 * tries.current);
  };

  const tryAgain = () => {
    tries.current = 0;
    setFailed(false);
    videoRef.current?.load();
    start();
  };

  // Keyboard: Esc closes, Space plays/pauses
  const closeNow = useRef(onClose);
  closeNow.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNow.current();
      if (e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Number(e.target.value);
    setTime(v.currentTime);
  };

  const fullscreen = () => {
    const el = boxRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.().catch(() => {});
  };

  const replay = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => {});
  };

  const progress = duration ? (time / duration) * 100 : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption || 'Video preview'}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/90"
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      onClick={onClose}
    >
      <div
        ref={boxRef}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[min(92vw,420px)] max-h-[92dvh] flex flex-col rounded-[28px] overflow-hidden border border-[#f2e24e]/40 bg-[#0b0f0c] shadow-[0_0_60px_rgba(242,226,78,0.25)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 bg-gradient-to-b from-white/10 to-transparent">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.25em] text-[#f2e24e]/80">Our memory</p>
            <h3 className="text-white text-lg truncate" style={{ fontFamily: "'Great Vibes', cursive" }}>
              {caption || 'Merry Christmas'}
            </h3>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2e24e]"
            title="Close (Esc)"
            aria-label="Close video"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video */}
        <div className="relative bg-black flex-1 min-h-0 overflow-hidden flex items-center justify-center" onClick={toggle}>
          <video
            ref={videoRef}
            playsInline
            loop
            className="max-h-[65vh] w-full object-contain"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onLoadedData={(e) => { if (!e.currentTarget.videoWidth) onProblem(); }} // sound without a picture
            onError={onProblem}
          />
          {failed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 px-6 text-center" role="alert">
              <p className="text-white text-sm">This video couldn't be played.</p>
              <p className="text-white/60 text-xs">Your computer may be busy. If it keeps failing, add the video again.</p>
              <button
                onClick={(e) => { e.stopPropagation(); tryAgain(); }}
                className="mt-2 px-4 py-2 rounded-full bg-[#f2e24e] text-black text-sm font-semibold"
              >
                Try again
              </button>
            </div>
          )}
          {!playing && !failed && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-16 h-16 rounded-full bg-black/50 backdrop-blur border border-white/30 flex items-center justify-center">
                <Play className="w-7 h-7 text-white ml-1" />
              </div>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-5 pt-3 pb-4 bg-gradient-to-t from-white/10 to-transparent" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={time}
            onChange={seek}
            aria-label="Seek"
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#f2e24e]"
            style={{
              background: `linear-gradient(to right, #f2e24e ${progress}%, rgba(255,255,255,0.2) ${progress}%)`,
            }}
          />
          <div className="flex items-center justify-between mt-3 text-white/90">
            <div className="flex items-center gap-2">
              <button onClick={toggle} className="p-3 rounded-full bg-[#f2e24e] text-black hover:scale-105 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-white" title="Play / Pause (Space)" aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button onClick={replay} className="p-2.5 rounded-full hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2e24e]" title="Replay" aria-label="Replay">
                <RotateCcw className="w-4 h-4" />
              </button>
              <button onClick={toggleMute} className="p-2.5 rounded-full hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2e24e]" title="Sound" aria-label={muted ? 'Unmute' : 'Mute'}>
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <span className="text-xs tabular-nums text-white/70 ml-1">
                {fmt(time)} / {fmt(duration)}
              </span>
            </div>
            <button onClick={fullscreen} className="p-2.5 rounded-full hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f2e24e]" title="Fullscreen" aria-label="Fullscreen">
              <Maximize className="w-4 h-4" />
            </button>
          </div>
        </div>
        {editId && <MediaActions id={editId} onDone={onClose} />}
      </div>
    </div>
  );
};

export default VideoPreview;
