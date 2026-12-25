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
