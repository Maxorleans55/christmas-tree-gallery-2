// Booms, whistles and crackles, made in the browser so there is nothing to download.
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Call from the button press: browsers only allow sound that a visitor asked for. */
export const openFireworkSounds = () => {
    closeFireworkSounds();
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx() as AudioContext;
    ctx.resume().catch(() => {});
    out = ctx.createGain();
    out.gain.value = 0.55;
    const limiter = ctx.createDynamicsCompressor(); // keeps the finale from getting too loud
    out.connect(limiter).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
};

export const closeFireworkSounds = () => {
    const old = ctx;
    const gain = out;
    ctx = out = noise = null;
    if (!old || !gain) return;
    gain.gain.setTargetAtTime(0, old.currentTime, 0.12);
    setTimeout(() => old.close().catch(() => {}), 700);
};

const hiss = (type: BiquadFilterType, from: number, to: number, volume: number, length: number, delay = 0) => {
    if (!ctx || !out || !noise) return;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * 0.5, length + 0.05);
};

const tone = (from: number, to: number, volume: number, length: number) => {
    if (!ctx || !out) return;
    const at = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
};

export const playRocket = () => {
    hiss('bandpass', 700, 2600, 0.09, 0.9);
    if (Math.random() < 0.4) tone(900, 2300, 0.018, 0.85);
};

export const playBoom = (size: number, crackle: boolean) => {
    hiss('lowpass', 1500, 90, 0.75 * size, 1.1);
    tone(110 / size, 34, 0.8 * size, 0.55);
    if (!crackle) return;
    for (let i = 0; i < 16; i++) hiss('highpass', 3000, 5000, 0.1 + Math.random() * 0.1, 0.05, 0.75 + Math.random() * 1.1);
};
