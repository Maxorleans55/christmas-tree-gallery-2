/*
 * Makes Max's voice: one recording for each thing he says, in public/max/voice.
 *
 *   npm run max-voice                      the tour, with Kobby Lite (fits in Abena AI's free trial)
 *   npm run max-voice -- --all             his answers too (needs credits: set ABENA_API_KEY)
 *   npm run max-voice -- --voice high      Kobby in another quality: lite, medium or high
 *   npm run max-voice -- --list            shows every line and its file name, and makes nothing
 *
 * To use your own voice instead, record the lines from --list, save them in public/max/voice under those
 * names (mp3, m4a or wav), and run `npm run max-voice -- --index`.
 *
 * Kobby is a Ghanaian Pidgin voice by Abena AI: https://github.com/abenaai/abena-ai-api
 */
import { build } from 'esbuild';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const API = 'https://abena.mobobi.com/playground/api/v1/tts/synthesize/';
const FOLDER = 'public/max/voice';
const INDEX = `${FOLDER}/index.json`;
const PRICE = { lite: 0.02, medium: 0.04, high: 0.06 }; // credits per character

setDefaultAutoSelectFamilyAttemptTimeout?.(5000); // the usual quarter of a second is too short on slow connections

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const quality = has('voice') ? args[args.indexOf('--voice') + 1] : 'lite';
if (!PRICE[quality]) { console.error('Choose --voice lite, medium or high.'); process.exit(1); }

// ---- everything he says, from the app's own files ----
const bundle = await build({
  stdin: { contents: "export { TOUR } from './tour'; export { ANSWERS, TALK } from './maxKnowledge';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', logLevel: 'error',
});
const { TOUR, ANSWERS, TALK } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const tour = TOUR.map((stop) => [`tour-${stop.id}`, stop.text]);
const more = [
  ...TOUR.filter((stop) => stop.sharedText).map((stop) => [`tour-${stop.id}-shared`, stop.sharedText]),
  ...Object.entries(TALK).flatMap(([name, lines]) => [lines].flat().map((line, i) => [`talk-${name}-${i + 1}`, line])),
  ...ANSWERS.map((answer, i) => [`answer-${String(i + 1).padStart(2, '0')}`, answer.text]),
];
const lines = has('all') || has('list') || has('index') ? [...tour, ...more] : tour;

mkdirSync(FOLDER, { recursive: true });
let index = {};
try { index = JSON.parse(readFileSync(INDEX, 'utf8')); } catch { /* the first time */ }
const save = () => writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n');

if (has('list')) {
  for (const [name, text] of lines) console.log(`${name}\n   ${text}\n`);
  process.exit();
}
if (has('index')) {
  const files = readdirSync(FOLDER);
  index = {};
  for (const [name, text] of lines) {
    const file = files.find((f) => f.replace(/\.(mp3|m4a|wav|ogg)$/i, '') === name && f !== name);
    if (file) index[text] = file;
  }
  save();
  console.log(`Max has ${Object.keys(index).length} of ${lines.length} lines recorded.`);
  process.exit();
}

// ---- recording the ones that are missing or have changed ----
const todo = lines.filter(([, text]) => !index[text] || !existsSync(`${FOLDER}/${index[text]}`));
if (!todo.length) { console.log('Every line is recorded already.'); process.exit(); }
const cost = todo.reduce((sum, [, text]) => sum + text.length, 0) * PRICE[quality];
console.log(`${todo.length} lines to record with Kobby (${quality}): about ${cost.toFixed(1)} credits.\n`);

const key = process.env.ABENA_API_KEY;
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const log = (message) => { console.log(message); appendFileSync('max-voice.log', `${new Date().toISOString()} ${message.trim()}\n`); };
log(`Node ${process.version}, ${todo.length} lines, ${quality}`);

/** Asks for one recording, patiently. Returns the answer, or { problem } in plain words. */
async function record(text) {
  let problem = '';
  for (let attempt = 1; attempt <= 6; attempt++) {
    let pause = attempt * 5;
    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
        body: JSON.stringify({ text, voice: `kobby_gpe_${quality}`, speed: 1 }),
        signal: AbortSignal.timeout(180_000),
      });
      const body = await response.text();
      let data = {};
      try { data = JSON.parse(body); } catch { /* not the answer we expect */ }
      if (response.ok && data.audio_base64) return data;
      problem = `${response.status} ${data.reason || ''} ${data.message || data.error || body.slice(0, 200)}`.replace(/\s+/g, ' ');
      if (response.status === 401 || response.status === 402) return { problem, spent: true };
      if (response.status >= 400 && response.status < 500 && response.status !== 429) return { problem };
      pause = Math.min(Number(response.headers.get('retry-after')) || pause, 90);
    } catch (error) {
      problem = `no connection (${error.cause?.code || error.cause?.message || error.message})`;
    }
    if (attempt < 6) { log(`   try ${attempt}: ${problem}. Trying again in ${pause} seconds...`); await wait(pause); }
  }
  return { problem };
}

let stopped = false;
for (const [name, text] of todo) {
  const data = await record(text);
  if (data.problem) {
    log(`\nStopped at ${name}: ${data.problem}`);
    if (data.spent) log('The free credits for this internet connection are used up. The lines recorded so far will play.');
    else log('Run the same command again to carry on from here.');
    stopped = true;
    process.exitCode = 1;
    break;
  }
  const file = `${name}.wav`;
  writeFileSync(`${FOLDER}/${file}`, Buffer.from(data.audio_base64, 'base64'));
  for (const old of Object.keys(index)) if (index[old].replace(/\.\w+$/, '') === name) delete index[old]; // the line has changed
  index[text] = file;
  save();
  log(`ok  ${name}  (${Number(data.duration_seconds ?? 0).toFixed(1)}s)`);
}
if (!stopped) log('\nDone. Refresh the app and take the tour.');
