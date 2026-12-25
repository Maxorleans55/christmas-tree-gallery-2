// Small chimes from "Santa Is Coming" by Luca Del Puppo (MIT)
const playNotes = (notes: number[], gap: number, duration: number, type: OscillatorType, volume: number) => {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx: AudioContext = new Ctx();
    notes.forEach((freq, i) => {
        const at = ctx.currentTime + i * gap;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(volume, at + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + duration + 0.02);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1500);
};

export const playSleighBells = () => playNotes([2093, 2637, 3136, 2637, 3520, 4186], 0.055, 0.24, 'triangle', 0.055);
export const playTrainWhistle = () => {
    playNotes([587.33, 739.99], 0, 0.22, 'triangle', 0.065);
    setTimeout(() => playNotes([587.33, 739.99], 0, 0.4, 'triangle', 0.065), 270);
};
export const playFrostyChime = () => playNotes([3136, 2637, 2349.32, 1975.53, 1567.98], 0.09, 0.5, 'sine', 0.05);
export const playMagicChime = () => playNotes([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.065, 0.36, 'sine', 0.07);

// Soft bursts of noise: a snowball landing, and a party popper
const playNoise = (seconds: number, from: number, to: number, volume: number) => {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx: AudioContext = new Ctx();
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.5);
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + seconds);
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
    source.onended = () => { ctx.close().catch(() => {}); };
};
export const playSnow = () => playNoise(0.22, 2200, 300, 0.16);
export const playParty = () => playNoise(0.3, 6000, 700, 0.14);
