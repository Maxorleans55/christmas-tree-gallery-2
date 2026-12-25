import React, { useEffect, useRef, useState } from 'react';
import { ControlMode, ZoomLevel, InteractionMode, MusicTrack } from '../types';
import type { Spot } from '../tour';
import type { SantaFlight } from '../hooks/useSantaFlight';
import { Mouse, Hand, ImagePlus, Music, VolumeX, Eye, EyeOff, Edit3, Instagram, Download, Maximize, Move, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, ChevronDown, Play, Pause, Globe, Video, Users, Share2, Plus, Trash2, Sparkles, Loader2, Rocket, PartyPopper } from 'lucide-react';

// Put your deployed snow globe (christmas-3d) link here
const GLOBE_URL = 'https://christmas-3d-app-blond.vercel.app/';

interface OverlayProps {
  controlMode: ControlMode;
  setControlMode: (mode: ControlMode) => void;
  interactionMode: InteractionMode;
  setInteractionMode: (mode: InteractionMode) => void;
  onBulkUpload: (files: FileList) => void;
  onOpenInstagram: () => void;
  onNext: () => void;
  onPrev: () => void;
  zoomLevel: ZoomLevel;
  setZoomLevel: (level: ZoomLevel) => void;
  isHandReady: boolean;
  isMusicPlaying: boolean;
  toggleMusic: () => void;
  musicTracks: MusicTrack[];
  musicTrackIndex: number;
  musicAvailability: boolean[];
  onSelectTrack: (index: number) => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onAddTrack: (file: File) => void;
  onRemoveTrack: (index: number) => void;
  onShare: () => void;
  isPublishing?: boolean;
  publishStatus?: string;
  isSharedView?: boolean;
  onCreateOwn?: () => void;
  santaFlight: SantaFlight;
  onLaunchSanta: () => void;
  onLandSanta: () => void;
  fireworks: boolean;
  onToggleFireworks: () => void;
  isGuiding: boolean;          // Max is showing the visitor around
  guideSpot: Spot | null;      // and pointing out one of these buttons
  onAskMax: () => void;
  userName: string;
  setUserName: (name: string) => void;
  isNameSet: boolean;
  setIsNameSet: (set: boolean) => void;
  onRecordVideo: (type: 'FULL' | 'ALBUM') => void; onStopRecording?: () => void;
  isRecording: boolean;
  isExploded?: boolean;
  visitCount: number | null; // null hides the counter
}

const PeaceIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14 12V5a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7" />
    <path d="M10 12V8a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
  </svg>
);

const Equalizer = ({ className = 'h-3' }: { className?: string }) => (
  <span className={`flex items-end gap-[2px] ${className}`} aria-hidden="true">
    {[45, 100, 65].map((height, i) => (
      <span
        key={i}
        className="w-[2px] origin-bottom rounded-full bg-[#1cbd62] animate-[eq_0.8s_ease-in-out_infinite]"
        style={{ height: `${height}%`, animationDelay: `${i * 130}ms` }}
      />
    ))}
  </span>
);

const Overlay: React.FC<OverlayProps> = ({
  controlMode,
  setControlMode,
  interactionMode,
  setInteractionMode,
  onBulkUpload,
  onOpenInstagram,
  onNext,
  onPrev,
  zoomLevel,
  setZoomLevel,
  isHandReady,
  isMusicPlaying,
  toggleMusic,
  musicTracks,
  musicTrackIndex,
  musicAvailability,
  onSelectTrack,
  onNextTrack,
  onPrevTrack,
  onAddTrack,
  onRemoveTrack,
  onShare,
  isPublishing,
  publishStatus,
  isSharedView,
  onCreateOwn,
  santaFlight,
  onLaunchSanta,
  onLandSanta,
  fireworks,
  onToggleFireworks,
  isGuiding,
  guideSpot,
  onAskMax,
  userName,
  setUserName,
  isNameSet,
  setIsNameSet,
  onRecordVideo, onStopRecording,
  isRecording,
  isExploded,
  visitCount
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  const triggerBulkUpload = () => {
    fileInputRef.current?.click();
  };

  const handleDownload = () => {
    const overlay = document.getElementById('overlay-container');
    if (overlay) overlay.style.display = 'none';

    setTimeout(() => {
      const canvas = document.querySelector('canvas');
      if (canvas) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const ctx = tempCanvas.getContext('2d');

        if (ctx) {
          // 1. Fill Black Background
          ctx.fillStyle = '#050505';
          ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

          // 2. Draw WebGL Canvas
          ctx.drawImage(canvas, 0, 0);

          // 3. Draw Title
          const fontSize = Math.max(60, canvas.width / 25);
          ctx.font = `${fontSize}px "Great Vibes", cursive`;
          ctx.fillStyle = '#fff1a1';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.shadowColor = 'rgba(255, 241, 161, 0.5)';
          ctx.shadowBlur = 20;

          ctx.fillText(`Merry Christmas${userName ? ` ${userName}` : ''}!`, tempCanvas.width / 2, canvas.height * 0.05);

          const link = document.createElement('a');
          link.download = `merry-christmas-${userName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tree'}.png`;
          link.href = tempCanvas.toDataURL('image/png');
          link.click();
        }
      }
      if (overlay) overlay.style.display = 'flex';
    }, 100);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.log(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const [showUI, setShowUI] = useState(true);
  const [isMusicMenuOpen, setIsMusicMenuOpen] = useState(false);
  const musicMenuRef = useRef<HTMLDivElement>(null);
  const currentTrack = musicTracks[musicTrackIndex];

  // Close the playlist when clicking anywhere else (or pressing Escape)
  useEffect(() => {
    if (!isMusicMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (musicMenuRef.current && !musicMenuRef.current.contains(event.target as Node)) {
        setIsMusicMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMusicMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isMusicMenuOpen]);

  // if (isRecording) return null; // Removed to keep title visible

  return (
    <div id="overlay-container" className="absolute inset-0 pointer-events-none z-50 flex flex-col justify-between p-4 md:p-6">
      
      {isRecording && onStopRecording && (<button onClick={onStopRecording} className='absolute left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-sm font-semibold shadow-[0_8px_30px_rgba(220,38,38,0.5)] border border-white/20 transition-colors z-[100]' title='Stop the tour and save the video' aria-label='Stop recording' style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}><span className='w-2.5 h-2.5 rounded-sm bg-white' />Stop<span className='w-2 h-2 rounded-full bg-white/80 animate-pulse' /></button>)} {/* Visit Counter - Top Right */}
      {!isRecording && showUI && visitCount !== null && (
        <div className="absolute top-6 right-6 pointer-events-auto flex items-center gap-2 bg-white/5 backdrop-blur-md rounded-full px-3 py-1.5 border border-white/10 shadow-lg animate-in fade-in slide-in-from-right-2 duration-700">
          <Users className="w-3.5 h-3.5 text-[#fff1a1]" />
          <span className="text-[10px] font-bold text-white/80 uppercase tracking-wider">
            <span className="hidden md:inline">Total Visits: </span>
            <span className="text-[#fff1a1]">{visitCount.toLocaleString()}</span>
          </span>
        </div>
      )}

      {/* Top Header - Just the Title */}
      <div className="flex flex-col justify-center items-center w-full relative pt-2 md:pt-8 px-4">
        <div className={`pointer-events-auto text-center transition-opacity duration-500 ${isGuiding ? 'opacity-0' : ''}`}>
          <h1 className="text-3xl md:text-6xl text-[#fff1a1] leading-tight" style={{ fontFamily: "'Great Vibes', cursive", textShadow: '0 0 20px rgba(255, 241, 161, 0.5)' }}>
            Merry Christmas{userName ? ` ${userName}` : ''}!
          </h1>
        </div>

        {!isRecording && !isGuiding && !isNameSet && showUI && (
          <div className="pointer-events-auto mt-4 flex flex-col items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-700">
            <p className="text-[#fff1a1]/60 text-[10px] uppercase tracking-[0.2em] font-bold">What's your name?</p>
            <div className="flex items-center gap-2 bg-white/5 backdrop-blur-md rounded-full px-4 py-1.5 border border-white/10 shadow-lg group focus-within:border-white/30 transition-all">
              <input
                type="text"
                placeholder="Enter your name..."
                className="bg-transparent text-white text-sm outline-none w-32 placeholder:text-white/20"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && userName.trim()) {
                    setIsNameSet(true);
                  }
                }}
              />
              <button
                onClick={() => userName.trim() && setIsNameSet(true)}
                className="text-[#fff1a1] hover:text-white transition-colors"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Instructions Pane - Responsive positioning */}
      <div className="absolute top-1/4 right-4 md:top-1/2 md:right-8 transform md:-translate-y-1/2 pointer-events-none transition-all duration-500 z-20">
        {!isRecording && showUI && controlMode === ControlMode.HAND && (
          <div className="bg-white/5 backdrop-blur-3xl p-3 md:p-6 rounded-[1.5rem] md:rounded-[2.5rem] border border-white/10 text-white/90 w-40 md:w-64 shadow-[0_8px_32px_0_rgba(0,0,0,0.3)] flex flex-col gap-2 md:gap-4 animate-in fade-in slide-in-from-right-4 duration-700">
            <div className="flex items-center gap-2 md:gap-3 border-b border-white/10 pb-2 md:pb-3">
              <div className="p-1.5 md:p-2 bg-[#1cbd62]/20 rounded-full">
                <Hand className="w-4 h-4 md:w-5 md:h-5 text-[#1cbd62]" />
              </div>
              <h3 className="font-semibold tracking-wide uppercase text-[10px] md:text-xs">Hand Controls</h3>
            </div>

            <ul className="space-y-3 md:space-y-4">
              {isExploded ? (
                <>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <Move className="w-4 h-4 md:w-[18px] md:h-[18px] text-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Move Hand</span>
                      <span className="text-xs md:text-sm font-medium">Float Around</span>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <div className="w-3 h-3 md:w-4 md:h-4 rounded-sm md:rounded-md border-2 border-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Closed Fist</span>
                      <span className="text-xs md:text-sm font-medium">Exit Explode</span>
                    </div>
                  </li>
                </>
              ) : zoomLevel === ZoomLevel.FULL_TREE ? (
                <>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <Move className="w-4 h-4 md:w-[18px] md:h-[18px] text-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Move Hand</span>
                      <span className="text-xs md:text-sm font-medium">
                        <span className="md:hidden">Rotate</span>
                        <span className="hidden md:inline">Rotate Tree</span>
                      </span>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <Hand className="w-4 h-4 md:w-[18px] md:h-[18px] text-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Open Palm</span>
                      <span className="text-xs md:text-sm font-medium">Zoom In</span>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <PeaceIcon className="w-4 h-4 md:w-[18px] md:h-[18px] text-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Peace Sign</span>
                      <span className="text-xs md:text-sm font-medium">Explode Tree</span>
                    </div>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <Move className="w-4 h-4 md:w-[18px] md:h-[18px] text-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Swipe Hand</span>
                      <span className="text-xs md:text-sm font-medium">
                        <span className="md:hidden">Next/Prev</span>
                        <span className="hidden md:inline">Next / Prev</span>
                      </span>
                    </div>
                  </li>
                  <li className="flex items-center gap-3 md:gap-4 group">
                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:bg-white/10 transition-colors">
                      <div className="w-3 h-3 md:w-4 md:h-4 rounded-sm md:rounded-md border-2 border-white/70" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider font-bold">Closed Fist</span>
                      <span className="text-xs md:text-sm font-medium">Zoom Out</span>
                    </div>
                  </li>
                </>
              )}
            </ul>

            {!isHandReady && (
              <div className="mt-1 md:mt-2 py-1.5 md:py-2 px-3 md:px-4 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-[8px] md:text-[9px] text-center font-bold animate-pulse uppercase tracking-widest">
                <span className="md:hidden">Waiting...</span>
                <span className="hidden md:inline">Waiting for camera...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls - Unified at the bottom (they step aside for Max, unless he is pointing at them) */}
      {!isRecording && (!isGuiding || guideSpot) && (
        <div className="flex flex-col items-center gap-3 md:gap-4 w-full mb-4 md:mb-6 pointer-events-none px-4">
          {!showUI ? (
            /* Small Toggle to bring back UI */
            <button
              onClick={() => setShowUI(true)}
              className="pointer-events-auto flex items-center justify-center w-12 h-12 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white hover:bg-white/20 transition-all shadow-2xl mb-4"
              title="Show Controls"
            >
              <Eye size={24} />
            </button>
          ) : (
            /* Main Control Panel */
            <div className="flex flex-col items-center gap-2 md:gap-3 w-full max-w-full [&>*]:pointer-events-auto">

              {/* Santa's flight and the fireworks: above the toolbar on phones, top left on larger screens */}
              <div className={`${isGuiding ? 'hidden' : 'flex'} flex-col items-center md:items-start gap-1.5 md:absolute md:top-6 md:left-6 md:max-w-[34rem]`}>
              <div className="flex flex-wrap justify-center md:justify-start gap-2">
              <button
                onClick={santaFlight === 'idle' ? onLaunchSanta : onLandSanta}
                disabled={santaFlight === 'leaving'}
                className="flex items-center gap-2 px-4 md:px-5 py-2 rounded-full bg-[#c8102e] hover:bg-[#e01b3b] disabled:opacity-60 text-white text-xs md:text-sm font-semibold border border-white/20 shadow-2xl transition-colors"
              >
                <Rocket className="w-4 h-4" />
                {santaFlight === 'idle' ? 'Launch Santa' : santaFlight === 'flying' ? 'Stop the flight' : 'Landing'}
              </button>
              <button
                onClick={onToggleFireworks}
                className="flex items-center gap-2 px-4 md:px-5 py-2 rounded-full bg-[#1d6e46] hover:bg-[#258a58] text-white text-xs md:text-sm font-semibold border border-white/20 shadow-2xl transition-colors"
              >
                <PartyPopper className="w-4 h-4" />
                {fireworks ? 'Stop fireworks' : 'Fireworks'}
              </button>
              <button
                onClick={onAskMax}
                className="flex items-center gap-2 pl-1 pr-4 md:pr-5 py-1 rounded-full bg-[#541021] hover:bg-[#74182d] text-[#fdeed2] text-xs md:text-sm font-semibold border border-[#c9973a] shadow-2xl transition-colors"
              >
                <img src="/max/max-face.webp" alt="" width="28" height="28" className="w-7 h-7 rounded-full" />
                Ask Max
              </button>
              </div>
              {santaFlight !== 'idle' && (
                <p className="text-[10px] text-white/70 text-center md:text-left">
                  Santa by Luca Del Puppo. "Jingle Bells" by Kevin MacLeod, CC BY 3.0.{' '}
                  <a href="/santa/CREDITS.md" target="_blank" rel="noopener noreferrer" className="underline">Credits</a>
                </p>
              )}
              </div>

              {/* Top Row: System & View Settings - Flexible layout */}
              <div data-guide="controls" className="flex flex-wrap justify-center bg-white/10 backdrop-blur-md rounded-2xl md:rounded-full p-1 border border-white/20 shadow-2xl items-center gap-0.5 md:gap-2">
                {/* Music Control + Playlist Picker */}
                <div className="relative" ref={musicMenuRef}>
                  <button
                    onClick={() => setIsMusicMenuOpen((open) => !open)}
                    className={`flex items-center justify-center gap-1.5 h-8 md:h-10 px-2 md:px-3 rounded-full text-white transition-all ${isMusicMenuOpen ? 'bg-white/15' : 'hover:bg-white/10'}`}
                    title="Music playlist"
                    data-guide="music"
                    aria-haspopup="true"
                    aria-expanded={isMusicMenuOpen}
                  >
                    <span className="relative flex items-center justify-center">
                      {isMusicPlaying ? <Music className="w-3.5 h-3.5 md:w-4 md:h-4" /> : <VolumeX className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                      {isMusicPlaying && <span className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-[#1cbd62] animate-pulse" />}
                    </span>
                    <span className="hidden md:inline max-w-[9rem] truncate text-[10px] font-medium text-white/80">
                      {currentTrack?.title ?? 'Music'}
                    </span>
                    <ChevronDown className={`hidden md:block w-3 h-3 text-white/50 transition-transform duration-200 ${isMusicMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isMusicMenuOpen && (
                    <div className="absolute bottom-full left-0 md:left-1/2 md:-translate-x-1/2 mb-3 w-64 md:w-72 bg-black/95 backdrop-blur-2xl border border-white/20 rounded-2xl overflow-hidden shadow-[0_10px_40px_rgba(0,0,0,0.8)] z-[100] animate-in fade-in slide-in-from-bottom-2 duration-200">
                      <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-white/10">
                        <span className="text-[9px] md:text-[10px] uppercase tracking-[0.2em] font-bold text-white/50">Playlist</span>
                        <span className="text-[10px] font-semibold text-[#fff1a1]/80">
                          {musicTracks.length ? musicTrackIndex + 1 : 0}/{musicTracks.length}
                        </span>
                      </div>

                      <div className="max-h-56 overflow-y-auto py-1">
                        {musicTracks.map((track, index) => {
                          const isCurrent = index === musicTrackIndex;
                          const isAvailable = musicAvailability[index] !== false;
                          return (
                            <div
                              key={track.src}
                              className={`flex items-center gap-1 pr-1.5 transition-colors ${
                                isCurrent ? 'bg-white/10' : ''
                              }`}
                            >
                              <button
                                disabled={!isAvailable}
                                onClick={() => {
                                  if (!isAvailable) return;
                                  if (isCurrent) toggleMusic();
                                  else onSelectTrack(index);
                                }}
                                className={`flex-1 min-w-0 flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                                  !isAvailable ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white/5'
                                }`}
                                title={isAvailable ? (isCurrent ? (isMusicPlaying ? 'Pause' : 'Play') : `Play ${track.title}`) : 'Audio file missing'}
                              >
                                <span className="flex w-5 shrink-0 items-center justify-center">
                                  {isCurrent && isMusicPlaying ? (
                                    <Equalizer />
                                  ) : isCurrent ? (
                                    <Play className="w-3 h-3 text-[#fff1a1]" />
                                  ) : (
                                    <Music className="w-3 h-3 text-white/30" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className={`block truncate text-xs font-medium ${isCurrent ? 'text-[#fff1a1]' : 'text-white/80'}`}>
                                    {track.title}
                                  </span>
                                  {track.artist && <span className="block truncate text-[10px] text-white/40">{track.artist}</span>}
                                  {!isAvailable && <span className="block text-[9px] uppercase tracking-wider text-red-400/70">File missing</span>}
                                </span>
                              </button>
                              {!isSharedView && (
                                <button
                                  onClick={() => onRemoveTrack(index)}
                                  className="flex items-center justify-center w-7 h-7 rounded-full text-white/25 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                                  title="Remove song"
                                  aria-label={`Remove ${track.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {!musicTracks.length && (
                          <div className="px-4 py-6 text-center">
                            <Music className="w-5 h-5 mx-auto text-white/20 mb-2" />
                            <p className="text-xs text-white/50">No songs yet</p>
                            {!isSharedView && (
                              <p className="text-[10px] text-white/30 mt-1">Add a song to set the mood.</p>
                            )}
                          </div>
                        )}
                      </div>

                      {!isSharedView && (
                        <button
                          onClick={() => audioInputRef.current?.click()}
                          className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-[#fff1a1] hover:bg-white/5 transition-colors border-t border-white/10"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="text-xs font-semibold">Add a song</span>
                          <span className="ml-auto text-[9px] uppercase tracking-wider text-white/30">MP3 · M4A · WAV</span>
                        </button>
                      )}

                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) onAddTrack(file);
                          event.target.value = '';
                        }}
                      />

                      <div className="flex items-center justify-center gap-3 border-t border-white/10 px-4 py-2">
                        <button
                          onClick={onPrevTrack}
                          disabled={!musicTracks.length}
                          className="flex items-center justify-center w-8 h-8 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-all disabled:opacity-30"
                          title="Previous track"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          onClick={toggleMusic}
                          disabled={!musicTracks.length}
                          className="flex items-center justify-center w-9 h-9 rounded-full bg-[#1cbd62] text-white hover:bg-[#24d471] transition-all shadow-[0_0_18px_rgba(28,189,98,0.35)] disabled:opacity-30"
                          title={isMusicPlaying ? 'Pause music' : 'Play music'}
                        >
                          {isMusicPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                        </button>
                        <button
                          onClick={onNextTrack}
                          disabled={!musicTracks.length}
                          className="flex items-center justify-center w-8 h-8 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-all disabled:opacity-30"
                          title="Next track"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="hidden md:block w-px h-4 bg-white/10 mx-1"></div>

                {/* Input Control Toggle */}
                <div className="flex bg-white/5 rounded-full p-0.5 scale-90 md:scale-100">
                  <button
                    onClick={() => setControlMode(ControlMode.MOUSE)}
                    className={`flex items-center gap-1 md:gap-2 px-2.5 md:px-4 py-1 md:py-1.5 rounded-full transition-all ${controlMode === ControlMode.MOUSE ? 'bg-white text-black shadow-lg' : 'text-white hover:bg-white/10'
                      }`}
                  >
                    <Mouse className="w-3 h-3 md:w-3.5 md:h-3.5" />
                    <span className="text-[9px] md:text-xs font-medium">{isMobile ? 'Touch' : 'Mouse'}</span>
                  </button>
                  <button
                    onClick={() => setControlMode(ControlMode.HAND)}
                    data-guide="hand"
                    className={`flex items-center gap-1 md:gap-2 px-2.5 md:px-4 py-1 md:py-1.5 rounded-full transition-all ${controlMode === ControlMode.HAND ? 'bg-[#1cbd62] text-white shadow-lg' : 'text-white hover:bg-white/10'
                      }`}
                  >
                    <Hand className="w-3 h-3 md:w-3.5 md:h-3.5" />
                    <span className="text-[9px] md:text-xs font-medium">Hand</span>
                  </button>
                </div>

                <div className="hidden md:block w-px h-4 bg-white/10 mx-1"></div>

                {/* Interaction Mode Toggle - hidden for recipients of a shared tree */}
                {!isSharedView && (
                  <>
                    <div className="flex bg-white/5 rounded-full p-0.5 scale-90 md:scale-100">
                      <button
                        onClick={() => setInteractionMode(InteractionMode.VIEW)}
                        className={`flex items-center gap-1 md:gap-2 px-2.5 md:px-4 py-1 md:py-1.5 rounded-full transition-all ${interactionMode === InteractionMode.VIEW ? 'bg-[#f2e24e] text-black shadow-lg' : 'text-white hover:bg-white/10'
                          }`}
                      >
                        <Eye className="w-3 h-3 md:w-3.5 md:h-3.5" />
                        <span className="text-[9px] md:text-xs font-medium">View</span>
                      </button>
                      <button
                        onClick={() => setInteractionMode(InteractionMode.EDIT)}
                        data-guide="edit"
                        className={`flex items-center gap-1 md:gap-2 px-2.5 md:px-4 py-1 md:py-1.5 rounded-full transition-all ${interactionMode === InteractionMode.EDIT ? 'bg-[#ff421c] text-white shadow-lg' : 'text-white hover:bg-white/10'
                          }`}
                      >
                        <Edit3 className="w-3 h-3 md:w-3.5 md:h-3.5" />
                        <span className="text-[9px] md:text-xs font-medium">Edit</span>
                      </button>
                    </div>
                    <div className="hidden md:block w-px h-4 bg-white/10 mx-1"></div>
                  </>
                )}

                {/* Window Controls */}
                <div className="flex gap-0.5 md:gap-1">
                  <button
                    onClick={toggleFullscreen}
                    className="flex items-center justify-center w-8 h-8 md:w-10 md:h-10 rounded-full text-white hover:bg-white/10 transition-all"
                    title="Toggle Fullscreen"
                  >
                    <Maximize className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  </button>
                  <button
                    onClick={() => setShowUI(false)}
                    className="flex items-center justify-center w-8 h-8 md:w-10 md:h-10 rounded-full text-white hover:bg-white/10 transition-all"
                    title="Hide Buttons"
                  >
                    <EyeOff className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  </button>
                </div>
              </div>

              {/* Bottom Row: Content Actions - Wrapping for mobile */}
              <div className="flex flex-wrap justify-center bg-white/10 backdrop-blur-md rounded-2xl md:rounded-full p-1 border border-white/20 shadow-2xl items-center gap-0.5 md:gap-1 w-full max-w-fit">

                {zoomLevel === ZoomLevel.ZOOMED_IN && (
                  <div className="flex items-center gap-0.5 md:gap-1 border-r border-white/10 pr-1 mr-1">
                    <button
                      onClick={onPrev}
                      className="flex items-center justify-center w-8 h-8 md:w-10 md:h-10 rounded-full text-white hover:bg-white/10 transition-all"
                      title="Previous Photo"
                    >
                      <ChevronLeft className="w-4 h-4 md:w-[18px] md:h-[18px]" />
                    </button>

                    <button
                      onClick={() => setZoomLevel(ZoomLevel.FULL_TREE)}
                      className="flex items-center px-2 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white hover:bg-white/10 whitespace-nowrap"
                    >
                      <span className="text-[9px] md:text-sm font-medium text-[#fff1a1]">
                        <span className="md:hidden">Back</span>
                        <span className="hidden md:inline">Back to Tree</span>
                      </span>
                    </button>

                    <button
                      onClick={onNext}
                      className="flex items-center justify-center w-8 h-8 md:w-10 md:h-10 rounded-full text-white hover:bg-white/10 transition-all"
                      title="Next Photo"
                    >
                      <ChevronRight className="w-4 h-4 md:w-[18px] md:h-[18px]" />
                    </button>
                  </div>
                )}

                {/* Creator actions: add media and share */}
                {!isSharedView && (
                  <>
                    <button
                      onClick={triggerBulkUpload}
                      data-guide="add"
                      className="flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white hover:bg-white/10"
                    >
                      <ImagePlus className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#f2e24e]" />
                      <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90">
                        <span className="md:hidden">Add</span>
                        <span className="hidden md:inline">Add Photos</span>
                      </span>
                    </button>

                    <button
                      onClick={onShare}
                      data-guide="share"
                      disabled={isPublishing}
                      className="flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white bg-[#1cbd62]/20 hover:bg-[#1cbd62]/30 disabled:opacity-60"
                      title="Create a shareable card and QR code"
                    >
                      {isPublishing ? (
                        <Loader2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#1cbd62] animate-spin" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#1cbd62]" />
                      )}
                      <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90 max-w-[7rem] truncate">
                        {isPublishing ? (publishStatus || 'Sharing...') : 'Share'}
                      </span>
                    </button>

                    <div className="w-px h-4 md:h-6 bg-white/10 mx-0.5"></div>
                  </>
                )}

                {/* Recipient action: build their own tree */}
                {isSharedView && (
                  <>
                    <button
                      onClick={onCreateOwn}
                      data-guide="own"
                      className="flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white hover:bg-white/10"
                      title="Create your own Christmas tree"
                    >
                      <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#fff1a1]" />
                      <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90">
                        <span className="md:hidden">My tree</span>
                        <span className="hidden md:inline">Create your own tree</span>
                      </span>
                    </button>

                    <div className="w-px h-4 md:h-6 bg-white/10 mx-0.5"></div>
                  </>
                )}

                {/* Video Download Dropdown */}
                <div className="relative group">
                  <button
                    className={`flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white bg-white/5 hover:bg-white/10 ${isRecording ? 'animate-pulse bg-red-500/20' : ''}`}
                    title="Download Video"
                    data-guide="video"
                  >
                    <Video className={`w-3.5 h-3.5 md:w-4 md:h-4 ${isRecording ? 'text-red-500' : 'text-[#3b82f6]'}`} />
                    <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90">
                      {isRecording ? 'Rec...' : 'Video'}
                    </span>
                  </button>

                  {/* Dropdown Menu */}
                  {!isRecording && (
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-40 md:w-56 bg-black/95 backdrop-blur-2xl border border-white/20 rounded-2xl overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-[100] shadow-[0_10px_40px_rgba(0,0,0,0.8)]">
                      <button
                        onClick={() => onRecordVideo('FULL')}
                        className="w-full text-left px-4 md:px-5 py-3 md:py-4 text-[10px] md:text-sm font-semibold text-white hover:bg-white/20 transition-colors border-b border-white/10 flex items-center gap-2 md:gap-3"
                      >
                        <div className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]" />
                        360° Rotation
                      </button>
                      <button
                        onClick={() => onRecordVideo('ALBUM')}
                        className="w-full text-left px-4 md:px-5 py-3 md:py-4 text-[10px] md:text-sm font-semibold text-white hover:bg-white/20 transition-colors flex items-center gap-2 md:gap-3"
                      >
                        <div className="w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.8)]" />
                        Cinematic Tour
                      </button>
                    </div>
                  )}
                </div>

                <div className="w-px h-4 md:h-6 bg-white/10 mx-0.5"></div>

                {/* Download Button */}
                <button
                  onClick={handleDownload}
                  className="flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full transition-all text-white hover:bg-white/10"
                  title="Download Tree Screenshot"
                  data-guide="image"
                >
                  <Download className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#1cbd62]" />
                  <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90">Image</span>
                </button>

                <div className="w-px h-4 md:h-6 bg-white/10 mx-0.5"></div>

                {/* Back to the snow globe */}
                <button
                  onClick={() => { window.dispatchEvent(new Event('stop-music')); window.open(GLOBE_URL, '_blank', 'noopener,noreferrer'); }}
                  className="flex items-center gap-1 md:gap-2 px-2.5 md:px-5 py-1.5 md:py-2 rounded-full text-[#f2e24e] hover:bg-white/10 transition-all"
                  title="Back to the snow globe"
                >
                  <Globe className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  <span className="text-[9px] md:text-sm font-medium whitespace-nowrap text-white/90">
                    <span className="md:hidden">Globe</span>
                    <span className="hidden md:inline">Back to the snow globe</span>
                  </span>
                </button>

                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/*,video/*"
                  onChange={(e) => e.target.files && onBulkUpload(e.target.files)}
                />

              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Overlay;