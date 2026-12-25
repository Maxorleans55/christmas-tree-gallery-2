/*
 * Max's speech balloon, the way Ada's works in os-quiz: it sits beside his head, types out what he says
 * while he speaks it, runs the tour, and takes questions by keyboard or microphone.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Map as MapIcon, Mic, PartyPopper, Pause, Play, Rocket, Send, Volume2, VolumeX, X } from 'lucide-react';
import { Gesture, maxBus } from '../maxBus';
import { playCue, type Scenery } from '../hooks/useCue';
import { findAnswer, QUESTIONS, SHARED_QUESTIONS, TALK } from '../maxKnowledge';
import { CHAT, Cue, GuideAction, Spot, TOUR, TourStop } from '../tour';
import { canListen, canSpeak, hush, listen, prepare, speak } from '../utils/voice';

const remember = (key: string, value: string) => { try { localStorage.setItem(`max-${key}`, value); } catch { /* private browsing */ } };
const recall = (key: string) => { try { return localStorage.getItem(`max-${key}`); } catch { return null; } };
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export type Guide = { mode: 'closed' } | { mode: 'chat'; stop: TourStop } | { mode: 'tour'; at: number };
export const guideStop = (guide: Guide) => (guide.mode === 'closed' ? null : guide.mode === 'tour' ? TOUR[guide.at] : guide.stop);

interface Line { text: string; gesture?: Gesture; actions?: GuideAction[]; show?: string; spot?: Spot; cues?: Cue[]; }

const PAUSE = 2800; // after a line, for the visitor to look and try things, before the tour goes on
const CALM = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface MaxGuideProps {
  guide: Guide;
  setGuide: (guide: Guide) => void;
  arrived: TourStop | null;     // the stop he has reached
  taps: number;                 // goes up each time he is tapped
  covered: boolean;             // something else is open on top
  isSharedView: boolean;
  onSpot: (spot: Spot | null) => void;
  spot: Spot | null;
  actions: Record<'santa' | 'fireworks', { label: string; busy: boolean; run: () => void }>;
  note: string | null;          // a short remark while the balloon is closed
  greet: boolean;               // the page is ready for his first hello
}

const BULBS = ['#ff5a5f', '#ffd45c', '#4ade80', '#6cc6ff'];
/** A string of lights: one bulb for each stop, lit as the tour goes on. */
const Lights: React.FC<{ at: number }> = ({ at }) => (
  <div className="relative w-full h-7">
    <span className="sr-only">Stop {at + 1} of {TOUR.length}</span>
    <svg className="absolute inset-0 w-full h-3" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 1Q50 15 100 1" fill="none" stroke="#c9973a" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
    {TOUR.map((stop, i) => {
      const x = (i + 0.5) / TOUR.length, color = BULBS[i % BULBS.length], lit = i <= at;
      return <i key={stop.id} aria-hidden="true" className="max-bulb" style={{ left: `${x * 100}%`, top: 2 + 28 * x * (1 - x), ...(lit && { background: color, boxShadow: `0 0 ${i === at ? 14 : 7}px ${color}` }) }} />;
    })}
  </div>
);

const perform = (gesture: Gesture) => {
  if (gesture === 'cheer') { maxBus.danceUntil = performance.now() + 2600; maxBus.magic('party'); }
  else maxBus.gesture(gesture);
};

const MaxGuide: React.FC<MaxGuideProps> = ({ guide, setGuide, arrived, taps, covered, isSharedView, onSpot, spot, actions, note, greet }) => {
  const [line, setLine] = useState<Line | null>(null);
  const [shown, setShown] = useState(0);
  const [saying, setSaying] = useState(false); // the last word shown is the one he is saying
  const [auto, setAuto] = useState(() => (recall('auto') ?? (CALM ? 'off' : 'on')) === 'on'); // the tour goes on by itself
  const [finished, setFinished] = useState<Line | null>(null); // the line he has just said out loud
  const [held, setHeld] = useState<Line | null>(null);         // the visitor is busy with something, so he waits
  const [voiceOn, setVoiceOn] = useState(() => recall('voice') !== 'off');
  const [question, setQuestion] = useState('');
  const [hearing, setHearing] = useState(false);
  const [hello, setHello] = useState(() => !recall('seen'));
  const balloon = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const stopListening = useRef<(() => void) | null>(null);
  const voice = useRef(voiceOn);
  voice.current = voiceOn;

  const open = guide.mode !== 'closed';
  const touring = guide.mode === 'tour';
  // the music stays down for the whole tour, not only while he is saying a line
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('max-tour', { detail: touring }));
    return () => {
      if (touring) window.dispatchEvent(new CustomEvent('max-tour', { detail: false }));
    };
  }, [touring]);
  const stop = guideStop(guide);
  const here = open && arrived === stop;
  const small = typeof window !== 'undefined' && window.innerWidth < 768;

  const say = useCallback((next: Line) => {
    setShown(0);
    setLine(next);
    onSpot(next.cues?.length ? null : next.spot ?? null);
    maxBus.pointing = !next.cues?.some(([, what]) => what === 'point');
    if (next.gesture) perform(next.gesture);
  }, [onSpot]);

  // ---- speaking: each word appears as he says it, or at a reading pace without a voice ----
  useEffect(() => {
    if (!line || !open) return;
    let at = 0, pace = 14.5, last = performance.now(), begun = last, voiced = false, over = false, recorded = false, frame = 0;
    maxBus.talking = true;
    const waiting = (line.cues ?? []).map(([words, what]) => ({ at: line.text.indexOf(words), what })).filter((cue) => cue.at >= 0);
    const reach = (said: number, soon: number) => {
      for (let i = 0; i < waiting.length;) {
        const { at: due, what } = waiting[i], [kind, name] = what.split(':');
        if (due > (name ? said : soon)) { i++; continue; }
        waiting.splice(i, 1);
        if (kind === 'spot') onSpot(name as Spot);
        else if (kind === 'play') playCue(name as Scenery);
        else if (kind === 'point') maxBus.pointing = true;
        else if (kind === 'throw') maxBus.magic('throw');
        else perform(kind as Gesture);
      }
    };
    if (voice.current) {
      recorded = speak(line.text, {
        start: () => { voiced = true; begun = last = performance.now(); at = 0; },
        word: (index, from, soon) => {
          if (recorded) { at = index; reach(from, soon); return; }
          const seconds = (performance.now() - begun) / 1000, seen = index / Math.max(0.3, seconds); // learn this voice's speed
          if (seconds > 0.6 && seen > 6 && seen < 30) pace = pace * 0.6 + seen * 0.4;
          at = Math.max(at, index);
        },
        end: () => { over = true; },
      });
    }
    let most = 0;
    const type = (now: number) => {
      const late = !voiced && now - begun > 4000; // the recording is slow to load: don't keep people waiting
      if (!recorded || late) at = Math.min(line.text.length, at + (Math.min(now - last, 400) / 1000) * pace);
      last = now;
      most = Math.max(most, recorded && !late ? at : Math.ceil(at + 2));
      setSaying(recorded && voiced && !over && at === most);
      if (!recorded) reach(most, most + 4);
      setShown(most);
      if (voiced || recorded ? over : at >= line.text.length) {
        setShown(line.text.length);
        maxBus.talking = false;
        if (recorded && voiced) setFinished(line);
        return;
      }
      frame = requestAnimationFrame(type);
    };
    frame = requestAnimationFrame(type);
    return () => { cancelAnimationFrame(frame); maxBus.talking = false; hush(); };
  }, [line, open]);

  // ---- arriving somewhere ----
  const pending = useRef<Line | null>(null);
  useEffect(() => {
    if (!here || !stop) return;
    if (guide.mode === 'tour') {
      say({
        text: isSharedView && stop.sharedText ? stop.sharedText : stop.text,
        cues: stop.cues, spot: isSharedView ? stop.sharedSpot ?? (stop.spot === 'controls' ? 'controls' : undefined) : stop.spot,
        actions: stop.action ? [stop.action] : undefined,
      });
    } else if (pending.current) {
      say(pending.current);
      pending.current = null;
    } else if (stop === CHAT) {
      say({ text: pick(TALK.greet), gesture: 'wave', actions: ['tour'] });
    }
  }, [here, stop]); // eslint-disable-line react-hooks/exhaustive-deps

  // his recordings for this stop and the next are fetched ahead, so that he never keeps people waiting
  useEffect(() => {
    if (guide.mode !== 'tour') return;
    const words = (at: number) => { const s = TOUR[at]; return s && (isSharedView && s.sharedText ? s.sharedText : s.text); };
    [guide.at, guide.at + 1].reduce((before, at) => before.then(() => { const text = words(at); if (text) return prepare(text); }), Promise.resolve());
  }, [guide, isSharedView]);

  // ---- going on by himself, unless the visitor is busy looking around ----
  const last = guide.mode === 'tour' && guide.at === TOUR.length - 1;
  const goingOn = guide.mode === 'tour' && auto && !last && !covered && !actions.santa.busy && !actions.fireworks.busy && !!line && finished === line && held !== line;
  useEffect(() => {
    if (!goingOn) return;
    const timer = setTimeout(() => guide.mode === 'tour' && go(guide.at + 1), PAUSE);
    return () => clearTimeout(timer);
  }, [goingOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (guide.mode !== 'tour' || !line) return;
    const busy = (e: Event) => { if (!(e.target as HTMLElement).closest?.('[data-tour]')) setHeld(line); };
    window.addEventListener('pointerdown', busy, true);
    window.addEventListener('wheel', busy, { capture: true, passive: true });
    return () => { window.removeEventListener('pointerdown', busy, true); window.removeEventListener('wheel', busy, true); };
  }, [guide.mode, line]);
  const toggleAuto = () => {
    const on = !auto || held === line; // pressing Play after a stop to look around goes on too
    setAuto(on);
    setHeld(null);
    remember('auto', on ? 'on' : 'off');
  };
  const running = auto && (!line || held !== line);

  // while he walks, the balloon waits
  useEffect(() => { if (open && !here) { setLine(null); maxBus.pointing = false; onSpot(null); } }, [open, here, onSpot]);
  useEffect(() => {
    if (open) { setHello(false); remember('seen', 'yes'); return; }
    setLine(null);
    onSpot(null);
    pending.current = null;
    stopListening.current?.();
  }, [open, onSpot]);

  // tapping him while he is talking with you
  const seenTaps = useRef(taps);
  useEffect(() => {
    if (taps === seenTaps.current) return;
    seenTaps.current = taps;
    if (here) { maxBus.magic('shake'); maxBus.gesture(pick<Gesture>(['wave', 'hop', 'nod', 'thumbsUp', 'interact'])); }
  }, [taps, here]);

  const close = () => setGuide({ mode: 'closed' });
  const go = (at: number) => { if (at >= TOUR.length) close(); else if (at >= 0) setGuide({ mode: 'tour', at }); };

  const ask = (text: string) => {
    const asked = text.trim();
    if (!asked) return;
    setQuestion('');
    if (guide.mode === 'tour' && stop) setGuide({ mode: 'chat', stop });
    const answer = findAnswer(asked, isSharedView);
    say(answer
      ? { text: answer.text, gesture: answer.gesture, actions: answer.action ? [answer.action] : undefined, show: answer.show, spot: answer.spot }
      : { text: TALK.lost, gesture: 'shrug', actions: ['tour'] });
  };
  const showMe = (id: string) => {
    const place = TOUR.find((s) => s.id === id)!;
    pending.current = { text: pick(TALK.here) };
    if (place === stop) { say(pending.current); pending.current = null; } else setGuide({ mode: 'chat', stop: place });
  };
  const toggleVoice = () => {
    const on = !voiceOn;
    setVoiceOn(on);
    remember('voice', on ? 'on' : 'off');
    if (!on) hush();
  };
  const hear = () => {
    if (hearing) { stopListening.current?.(); return; }
    hush();
    setHearing(true);
    stopListening.current = listen({
      heard: ask,
      blocked: () => say({ text: TALK.mic, gesture: 'shrug' }),
      end: () => { setHearing(false); stopListening.current = null; },
    });
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close(); return; }
      if (guide.mode !== 'tour' || (e.target as HTMLElement).closest?.('input, textarea')) return;
      if (e.key === 'ArrowRight') go(guide.at + 1);
      if (e.key === 'ArrowLeft') go(guide.at - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- keeping the balloon beside his head, and the ring around the button he means ----
  const remark = !open && (note || (greet && hello)) ? (note ? 'note' : 'hello') : null;
  const side = stop?.side ?? 1;
  useEffect(() => {
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const box = balloon.current;
      if (box) {
        const w = window.innerWidth, h = window.innerHeight, { x, y, half, visible } = maxBus.screen;
        const high = box.offsetHeight;
        if (w < 768) {
          // on a phone it spans the screen: at the bottom, or at the top when he is showing a button
          box.style.width = `${w - 24}px`;
          const top = open ? (spot || line?.spot ? 12 : h - high - 16) : 150;
          box.style.transform = `translate(12px, ${Math.max(12, top)}px)`;
          box.style.visibility = 'visible';
          box.dataset.tail = 'none';
        } else {
          const room = { left: x - half - 28, right: w - x - half - 28 };
          let left = open ? side === 1 : false;           // on his free side, clear of what he is showing
          if (left ? room.left < 236 && room.right > room.left : room.right < 236 && room.left > room.right) left = !left;
          const wide = Math.min(open ? 360 : 250, Math.max(236, left ? room.left : room.right));
          box.style.width = `${wide}px`;
          const px = Math.max(12, Math.min(w - wide - 12, left ? x - half - wide - 14 : x + half + 14));
          // clear of the buttons at the bottom, when they are there
          const bar = document.querySelector('[data-guide="controls"]')?.getBoundingClientRect();
          const floor = bar?.width ? bar.top - 14 : h - 16;
          const py = Math.max(12, Math.min(floor - high, y - 40));
          box.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
          box.style.visibility = visible ? 'visible' : 'hidden';
          box.style.setProperty('--tail', `${Math.max(20, Math.min(high - 28, y - py - 8))}px`);
          box.dataset.tail = left ? 'right' : 'left';
        }
      }
      if (ring.current) {
        const target = spot && document.querySelector(`[data-guide="${spot}"]`);
        const r = target?.getBoundingClientRect();
        ring.current.style.display = r?.width ? 'block' : 'none';
        if (r) {
          ring.current.style.transform = `translate(${r.left - 5}px, ${r.top - 5}px)`;
          ring.current.style.width = `${r.width + 10}px`;
          ring.current.style.height = `${r.height + 10}px`;
        }
      }
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [open, side, spot, line]);

  const button = 'inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fdeed2]';
  const gold = `${button} bg-[#f0c04e] hover:bg-[#ffd873] text-[#3a0813]`;
  const quiet = `${button} border border-[#f0c04e]/50 text-[#fdeed2] hover:bg-[#f0c04e]/15`;
  const round = 'w-9 h-9 flex items-center justify-center rounded-full text-[#fdeed2]/85 hover:bg-[#fdeed2]/15';

  const talking = open && here && line;
  const wordStart = saying ? (line?.text.lastIndexOf(' ', Math.max(0, shown - 1)) ?? -1) + 1 : shown;

  return (
    <div className="absolute inset-0 z-[60] pointer-events-none overflow-hidden" onDoubleClick={(e) => e.stopPropagation()}>
      <style>{`
        .max-balloon {
          color: #fdeed2; border: 1.5px solid #c9973a; border-radius: 22px;
          background: radial-gradient(130% 110% at 20% 0%, #84202f 0%, #541021 48%, #2c0811 100%);
          box-shadow: 0 18px 44px rgba(0,0,0,.6), inset 0 0 0 4px rgba(240,192,78,.09);
        }
        .max-balloon::before, .max-balloon::after { content: ''; position: absolute; }
        .max-balloon::before { top: calc(var(--tail, 40px) - 2px); width: 19px; height: 24px; background: #c9973a; }
        .max-balloon::after { top: var(--tail, 40px); width: 17px; height: 20px; background: #621426; }
        .max-balloon[data-tail="left"]::before { left: -17px; clip-path: polygon(100% 0, 0 60%, 100% 100%); }
        .max-balloon[data-tail="left"]::after { left: -13px; clip-path: polygon(100% 0, 0 60%, 100% 100%); }
        .max-balloon[data-tail="right"]::before { right: -17px; clip-path: polygon(0 0, 100% 60%, 0 100%); }
        .max-balloon[data-tail="right"]::after { right: -13px; clip-path: polygon(0 0, 100% 60%, 0 100%); }
        .max-balloon[data-tail="none"]::before, .max-balloon[data-tail="none"]::after { display: none; }
        .max-snow { position: absolute; left: 10px; right: 10px; top: -10px; width: calc(100% - 20px); height: 24px; filter: drop-shadow(0 2px 2px rgba(0,0,0,.35)); pointer-events: none; }
        .max-next { position: absolute; inset: 0; background: #ffffff70; transform-origin: left; animation: max-next linear both; }
        @keyframes max-next { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .max-word { color: #ffd97a; text-shadow: 0 0 12px #f0b93f99; }
        .max-bulb { position: absolute; width: 9px; height: 12px; margin: -1px 0 0 -4.5px; border-radius: 45% 45% 50% 50%; background: #7a4a4f; transition: background .4s, box-shadow .4s; }
        @keyframes max-ring { 50% { box-shadow: 0 0 0 8px rgba(245,199,87,.18), 0 0 26px rgba(245,199,87,.7); } }
      `}</style>
      <div ref={ring} hidden={!spot || covered} className="absolute top-0 left-0 rounded-full border-[3px] border-[#f5c757]" style={{ animation: 'max-ring 1.6s ease-in-out infinite' }} />

      {!covered && (talking || remark) && (
        <section
          ref={balloon}
          aria-label="Max, your guide"
          className="max-balloon pointer-events-auto absolute top-0 left-0"
          style={{ visibility: 'hidden' }}
        >
          <svg className="max-snow" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">
            <path fill="#f6fbff" d="M4 11C8 3 30 2 52 4C80 0 112 1 140 4C176 0 210 1 238 4C264 1 292 3 296 11C297 17 288 18 283 13C278 23 268 22 264 14C252 13 246 20 238 15C230 24 220 21 217 14C198 12 190 17 180 14C172 22 160 21 156 14C138 12 128 16 118 14C112 24 100 23 97 14C82 12 72 17 62 14C56 21 45 21 41 14C32 12 26 16 20 14C12 19 3 18 4 11Z" />
          </svg>
          {remark ? (
            <div className="p-4 pt-6" role="status">
              <p className="text-sm font-semibold leading-snug">{remark === 'note' ? note : "Chale, how far! I be Max. You be fresh for here? Make I show you round, e no go keep."}</p>
              {remark === 'hello' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className={gold} onClick={() => go(0)}><MapIcon size={15} />Start the tour</button>
                  <button className={quiet} onClick={() => { setHello(false); remember('seen', 'yes'); }}>Not now</button>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 pt-5 flex flex-col gap-3 overflow-y-auto" style={{ maxHeight: small ? 'min(88dvh, max(60dvh, 320px))' : '88dvh' }}>
              <header className="flex items-center">
                <h2 className="mr-auto flex items-center gap-2 text-[17px] font-bold text-[#f8d77e]"><img src="/max/max-face.webp" alt="" width="34" height="34" className="rounded-full border border-[#c9973a]" />Max</h2>
                {canSpeak() && (
                  <button className={round} onClick={toggleVoice} aria-pressed={voiceOn} aria-label={voiceOn ? 'Turn my voice off' : 'Turn my voice on'}>
                    {voiceOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
                  </button>
                )}
                <button className={round} onClick={close} aria-label="Say goodbye to Max"><X size={18} /></button>
              </header>
              {/* the whole line is there from the start, so the balloon doesn't grow while he talks */}
              <p className="text-[15px] leading-relaxed">
                <span className="sr-only" aria-live="polite">{line!.text}</span>
                <span aria-hidden="true">{line!.text.slice(0, wordStart)}<span className={saying ? 'max-word' : undefined}>{line!.text.slice(wordStart, shown)}</span><span className="opacity-0">{line!.text.slice(shown)}</span></span>
              </p>
              {(line!.actions || line!.show) && (
                <div className="flex flex-wrap gap-2">
                  {line!.show && <button className={quiet} onClick={() => showMe(line!.show!)}><Eye size={15} />Show me</button>}
                  {line!.actions?.map((name) => name === 'tour' ? (
                    <button key={name} className={gold} onClick={() => go(0)}><MapIcon size={15} />Take the tour</button>
                  ) : (
                    <button key={name} className={`${button} bg-[#1d6e46] hover:bg-[#258a58] disabled:opacity-50 text-white`} disabled={actions[name].busy} onClick={actions[name].run}>
                      {name === 'santa' ? <Rocket size={15} /> : <PartyPopper size={15} />}{actions[name].label}
                    </button>
                  ))}
                </div>
              )}
              {guide.mode === 'tour' ? (
                <nav aria-label="Tour" data-tour className="flex flex-wrap items-center justify-between gap-2">
                  <Lights at={guide.at} />
                  <button className={`${quiet} disabled:opacity-40`} disabled={guide.at === 0} onClick={() => go(guide.at - 1)}><ChevronLeft size={16} />Back</button>
                  {!last && canSpeak() && voiceOn && (
                    <button className={round} onClick={toggleAuto} aria-label={running ? 'Stop the tour going on by itself' : 'Let the tour go on by itself'}>
                      {running ? <Pause size={17} /> : <Play size={17} />}
                    </button>
                  )}
                  <button className={`${gold} relative overflow-hidden ml-auto`} onClick={() => go(guide.at + 1)}>{goingOn && <span className="max-next" aria-hidden="true" style={{ animationDuration: `${PAUSE}ms` }} />}{guide.at === TOUR.length - 1 ? 'Done' : 'Next'}<ChevronRight size={16} /></button>
                </nav>
              ) : (
                <>
                  <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
                    <input
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      aria-label="Ask Max a question"
                      placeholder={hearing ? 'Listening...' : 'Ask me anything'}
                      maxLength={200}
                      className="min-w-0 flex-1 h-10 px-4 rounded-full bg-black/30 border border-[#f0c04e]/45 text-base text-[#fdeed2] placeholder:text-[#fdeed2]/70 outline-none focus:border-[#f0c04e]"
                    />
                    {canListen && (
                      <button type="button" onClick={hear} aria-label={hearing ? 'Stop listening' : 'Ask out loud'} className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full ${hearing ? 'bg-[#e5484d] text-white animate-pulse' : 'border border-[#f0c04e]/45 hover:bg-[#f0c04e]/15'}`}>
                        <Mic size={17} />
                      </button>
                    )}
                    <button type="submit" aria-label="Send" className="w-10 h-10 shrink-0 flex items-center justify-center rounded-full bg-[#f0c04e] hover:bg-[#ffd873] text-[#3a0813]"><Send size={16} /></button>
                  </form>
                  <div className="flex flex-wrap gap-1.5">
                    {(isSharedView ? SHARED_QUESTIONS : QUESTIONS).map((q) => (
                      <button key={q} onClick={() => ask(q)} className="px-3 py-1.5 rounded-full bg-[#fdeed2]/10 hover:bg-[#fdeed2]/20 text-xs font-medium">{q}</button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default MaxGuide;
