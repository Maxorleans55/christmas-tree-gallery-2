// Max's voice. He speaks Ghanaian Pidgin, so he plays recordings from public/max/voice (made with
// `npm run max-voice`). Without one he may use a Ghanaian or Nigerian browser voice, and otherwise only
// his words appear: any other accent sounds wrong.
import { maxBus } from '../maxBus';
import { loudness, timeWords, type SpokenWord } from './speechTiming';

const synth = typeof window !== 'undefined' ? window.speechSynthesis ?? null : null;
let voice: SpeechSynthesisVoice | null = null;
const pick = () => {
    const near = synth?.getVoices().filter((v) => /^en[-_](gh|ng)/i.test(v.lang)).sort((a, b) => Number(/gh/i.test(b.lang)) - Number(/gh/i.test(a.lang))) ?? [];
    voice = near.find((v) => /abeo|\bmale/i.test(v.name)) ?? near[0] ?? null;
};
pick();
synth?.addEventListener?.('voiceschanged', pick);

const SPEED = 1.2; // how fast he talks: 1 is as recorded, and his pitch stays the same

let clips: Record<string, string> = {}; // what he says -> file name
const player = typeof Audio !== 'undefined' ? new Audio() : null;
if (player) {
    player.defaultPlaybackRate = SPEED; // stays when the recording changes
    fetch('/max/voice/index.json').then((r) => (r.ok ? r.json() : {})).then((found) => { clips = found; }).catch(() => { /* no recordings yet */ });
    // iPhones only allow sound from a player that a tap has started once
    window.addEventListener('pointerdown', () => {
        if (player.src) return;
        player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
        player.play().catch(() => {});
    }, { once: true });
}

interface Clip { url: string; words: SpokenWord[]; step: number; level: Float32Array }
const ready = new Map<string, Clip>();
const loading = new Map<string, Promise<void>>();
/** Fetches a recording and studies it, so that he can start on time. */
export const prepare = (text: string): Promise<void> => {
    if (!clips[text]) return Promise.resolve();
    let job = loading.get(text);
    if (!job) {
        job = (async () => {
            const file = await (await fetch(`/max/voice/${clips[text]}`)).blob();
            const sound = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await file.arrayBuffer());
            const wave = sound.getChannelData(0);
            ready.set(text, { url: URL.createObjectURL(file), words: timeWords(wave, sound.sampleRate, text), ...loudness(wave, sound.sampleRate) });
        })().catch(() => { loading.delete(text); }); // then the words keep an even pace
        loading.set(text, job);
    }
    return job;
};

export const canSpeak = () => !!voice || Object.keys(clips).length > 0;

const duck = (speaking: boolean) => window.dispatchEvent(new CustomEvent('max-speaking', { detail: speaking })); // music steps back

// Gestures start this long before their word, since an arm takes a moment to rise
const LEAD = 0.25;

export interface Speech {
    start: () => void;
    /** The word he is saying ends at `to` and starts at `from`; `soon` is the start of the one he is about to say. */
    word: (to: number, from: number, soon: number) => void;
    end: () => void;
}

let current = 0, speaking = false;
/** Says it. True when a recording will play: then `word` comes just as he says each one. */
export const speak = (text: string, on: Speech): boolean => {
    const mine = ++current;
    const start = () => { if (mine === current) { duck(true); on.start(); } };
    const end = () => { if (mine === current) { speaking = false; maxBus.voice = -1; duck(false); on.end(); } };
    if (player && clips[text]) {
        prepare(text);
        const even = [...text.matchAll(/\S+/g)].map((m) => ({ from: m.index!, to: m.index! + m[0].length }));
        let last = '', following = false;
        const follow = () => {
            if (mine !== current || player.ended) return;
            const now = player.currentTime + 0.04, clip = ready.get(text); // a touch early, as the eye needs a moment
            const at = (time: number) => {
                if (clip) return clip.words.filter((w) => w.at <= time).pop();
                return player.duration ? even[Math.min(even.length - 1, Math.floor((time / player.duration) * even.length))] : undefined;
            };
            const word = at(now), soon = at(now + LEAD * SPEED)?.from ?? -1, key = `${word?.from} ${soon}`;
            if (key !== last) { last = key; on.word(word?.to ?? 0, word?.from ?? -1, soon); }
            maxBus.voice = clip ? clip.level[Math.floor(player.currentTime / clip.step)] ?? 0 : -1;
            requestAnimationFrame(follow);
        };
        player.onplaying = () => { if (following) return; following = speaking = true; start(); follow(); };
        player.onended = player.onerror = end;
        player.src = ready.get(text)?.url ?? `/max/voice/${clips[text]}`;
        player.play().catch(end);
        return true;
    }
    if (!synth || !voice) return false;
    const line = new SpeechSynthesisUtterance(text);
    line.voice = voice;
    line.lang = voice.lang;
    line.rate = SPEED;
    line.onstart = start;
    line.onboundary = (e) => { if (mine === current && e.charIndex != null) on.word(e.charIndex, e.charIndex, e.charIndex); };
    line.onend = line.onerror = end;
    synth.cancel();
    setTimeout(() => { if (mine === current) synth.speak(line); }, 60); // Chrome drops speech right after cancel()
    return false;
};
export const hush = () => {
    current++;
    speaking = false;
    maxBus.voice = -1;
    player?.pause();
    synth?.cancel();
    duck(false);
};

// He stops when the visitor looks at another tab, and goes on when they come back
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (!speaking || !player) return;
    if (document.hidden) player.pause(); else player.play().catch(() => {});
});

const Recognition = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const canListen = !!Recognition;
/** Listens for one question. Returns a function that stops listening. */
export const listen = (on: { heard: (text: string) => void; blocked: () => void; end: () => void }) => {
    const ears = new Recognition();
    ears.lang = /^en/i.test(navigator.language) ? navigator.language : 'en-US';
    ears.onresult = (e: any) => { const text = e.results?.[0]?.[0]?.transcript; if (text) on.heard(text); };
    ears.onerror = (e: any) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') on.blocked(); };
    ears.onend = on.end;
    try { ears.start(); } catch { on.end(); }
    return () => ears.abort();
};
