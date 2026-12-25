// Works out when each word of a recording is spoken. The pauses in the sound are matched to the commas
// and full stops in the text; between two pauses, longer words get more of the time.

export interface SpokenWord { from: number; to: number; at: number } // characters from-to, heard at `at` seconds

const STEP = 0.02; // seconds

export function timeWords(sound: Float32Array, rate: number, text: string): SpokenWord[] {
    const words = [...text.matchAll(/\S+/g)].map((m) => ({
        from: m.index!, to: m.index! + m[0].length, at: 0,
        size: 1.5 + m[0].replace(/[^\p{L}\p{N}]/gu, '').length,
        stop: /[.!?]$/.test(m[0]) ? 2 : /[,:;]$/.test(m[0]) ? 1 : 0,
    }));
    if (!words.length) return [];

    // ---- loudness, then the quiet stretches ----
    const size = Math.max(1, Math.round(rate * STEP)), count = Math.floor(sound.length / size);
    const loud = new Float32Array(count);
    let peak = 0;
    for (let i = 0; i < count; i++) {
        let sum = 0;
        for (let j = i * size; j < (i + 1) * size; j++) sum += sound[j] * sound[j];
        loud[i] = Math.sqrt(sum / size);
        peak = Math.max(peak, loud[i]);
    }
    const floor = Math.max(peak * 0.03, 0.002);
    let first = 0, last = count;
    while (first < count && loud[first] < floor) first++;
    while (last > first && loud[last - 1] < floor) last--;
    const heard = new Float32Array(count + 1); // seconds of speech so far, without the pauses
    const pauses: { from: number; to: number }[] = [];
    for (let i = 0, quiet = 0; i < count; i++) {
        const silent = i < first || i >= last || loud[i] < floor;
        heard[i + 1] = heard[i] + (silent ? 0 : STEP);
        if (silent) quiet++;
        else {
            if (quiet >= 4 && i - quiet > first) pauses.push({ from: i - quiet, to: i });
            quiet = 0;
        }
    }
    const total = heard[count], weight = words.reduce((sum, w) => sum + w.size, 0);
    if (!total) return words.map(({ from, to }, i) => ({ from, to, at: (i / words.length) * count * STEP }));

    // ---- which pause belongs to which comma or full stop ----
    // (the cheapest way through: each phrase should last about as long as its words suggest)
    const second = total / weight; // of speech, for each unit of size
    const upTo = [0];
    for (const w of words) upTo.push(upTo[upTo.length - 1] + w.size);
    interface Anchor { word: number; from: number; to: number; cost: number; back: Anchor | null }
    const begun: Anchor = { word: -1, from: first, to: first, cost: 0, back: null };
    const missed = (after: number, before: number) => {
        let sum = 0;
        for (let w = after + 1; w < before; w++) sum += 0.2 * words[w].stop; // said without a pause
        return sum;
    };
    const reach = (all: Anchor[], word: number, from: number, to: number, bonus: number): Anchor | null => {
        let best: Anchor | null = null;
        for (const a of all) {
            if (a.word >= word || a.to >= from) continue;
            const span = heard[from] - heard[a.to], due = (upTo[word + 1] - upTo[a.word + 1]) * second;
            const cost = a.cost + Math.abs(span - due) + missed(a.word, word) - bonus;
            if (!best || cost < best.cost) best = { word, from, to, cost, back: a };
        }
        return best;
    };
    const found: Anchor[] = [begun];
    words.forEach((w, i) => {
        if (!w.stop || i === words.length - 1) return;
        const here = pauses.map((p) => reach(found, i, p.from, p.to, Math.min(0.5, (p.to - p.from) * STEP)));
        for (const a of here) if (a) found.push(a);
    });
    const anchors: Anchor[] = [];
    for (let a = reach(found, words.length - 1, last, last, 0); a && a.word >= 0; a = a.back) anchors.unshift(a);

    // ---- share out the speech between the pauses ----
    let begin = 0, start = first;
    for (const anchor of anchors) {
        const part = words.slice(begin, anchor.word + 1), all = part.reduce((sum, w) => sum + w.size, 0);
        const from = heard[start], span = heard[anchor.from] - from;
        let done = 0, i = start;
        for (const w of part) {
            const target = from + (done / all) * span;
            while (i < anchor.from && heard[i + 1] <= target + 1e-4) i++;
            w.at = i * STEP;
            done += w.size;
        }
        begin = anchor.word + 1;
        start = anchor.to;
    }
    return words.map(({ from, to, at }) => ({ from, to, at }));
}

/** How loud he is at each step of STEP seconds, 0 to 1. */
export function loudness(sound: Float32Array, rate: number): { step: number; level: Float32Array } {
    const size = Math.max(1, Math.round(rate * STEP)), level = new Float32Array(Math.floor(sound.length / size));
    let peak = 0.001;
    for (let i = 0; i < level.length; i++) {
        let sum = 0;
        for (let j = i * size; j < (i + 1) * size; j++) sum += sound[j] * sound[j];
        peak = Math.max(peak, (level[i] = Math.sqrt(sum / size)));
    }
    for (let i = 0; i < level.length; i++) level[i] = Math.min(1, level[i] / (peak * 0.6));
    return { step: STEP, level };
}
