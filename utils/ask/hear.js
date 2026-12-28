// Listens to a recording on this PC. Nothing is sent anywhere. Two listeners hear the same
// stretch: Whisper for the words, Parakeet for the time of each word.
import { createRequire } from 'node:module';
import { hasPack, packFile, PACKS } from '../packs.js';
import { RATE } from '../tts.js';
import { UserError } from '../logger.js';
import { together, wordsOf } from './words.js';

export const LISTENERS = ['listener', 'timer'];
export const missingListeners = () => LISTENERS.filter((k) => !hasPack(k));
export const listenerSize = () => missingListeners().reduce((n, k) => n + PACKS[k].mb, 0);

let ears = null;
function load() {
  if (ears) return ears; if (missingListeners().length) throw new UserError('The files for listening to you aren\'t downloaded yet. Press Listen to it again, and it gets them first.', 'no_listener');
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node'); const w = (f) => packFile('listener', f); const p = (f) => packFile('timer', f); const featConfig = { sampleRate: 16000, featureDim: 80 }; const shared = { numThreads: 4, provider: 'cpu' };
  ears = {
    whisper: new sherpa.OfflineRecognizer({ featConfig, modelConfig: { whisper: { encoder: w('base.en-encoder.int8.onnx'), decoder: w('base.en-decoder.int8.onnx') }, tokens: w('base.en-tokens.txt'), ...shared } }),
    parakeet: new sherpa.OfflineRecognizer({ featConfig, modelConfig: { transducer: { encoder: p('encoder.int8.onnx'), decoder: p('decoder.int8.onnx'), joiner: p('joiner.int8.onnx') }, tokens: p('tokens.txt'), modelType: 'nemo_transducer', ...shared } }),
  }; return ears;
}
const hearWith = (ear, samples) => { const s = ear.createStream(); s.acceptWaveform({ sampleRate: 16000, samples }); ear.decode(s); return ear.getResult(s); };

// The listeners want 16,000 samples a second. Two for every three, each an average.
export function to16k(samples) {
  const out = new Float32Array(Math.floor(samples.length * 2 / 3));
  for (let i = 0; i < out.length; i += 1) { const at = i * 1.5; const j = Math.floor(at); const f = at - j; const a = samples[Math.max(0, j - 1)]; const b = samples[j]; const c = samples[j + 1] ?? b; const d = samples[j + 2] ?? c; out[i] = ((a + b + c) * (1 - f) + (b + c + d) * f) / 3 / 32768; }
  return out;
}

const FRAME = 0.02;
// Cuts a recording into stretches of 25 seconds at most, in the pauses. Whisper hears 30.
export function stretchesOf(samples, rate = RATE, { most = 25, best = 14 } = {}) {
  const size = Math.round(rate * FRAME); const loud = []; for (let i = 0; i + size <= samples.length; i += size) { let e = 0; for (let k = i; k < i + size; k += 1) e += samples[k] * samples[k]; loud.push(Math.sqrt(e / size)); }
  if (!loud.length) return []; const sorted = [...loud].sort((a, b) => a - b); const floor = sorted[Math.floor(sorted.length * 0.05)]; const top = sorted[Math.floor(sorted.length * 0.95)]; const line = Math.max(floor * 1.8, Math.min(top * 0.12, floor * 4 + 30)); const spoken = loud.map((v) => v > line);
  const out = []; const n = loud.length; const far = Math.round(most / FRAME); const fine = Math.round(best / FRAME); let from = 0;
  while (from < n) {
    while (from < n && !spoken[from]) from += 1; if (from >= n) break; const start = Math.max(0, from - 12); let cut = null; let quiet = 0;
    for (let i = from; i < Math.min(n, start + far); i += 1) { quiet = spoken[i] ? 0 : quiet + 1; if (quiet >= 75) { cut = i; break; } if (quiet >= 18 && i - start > fine) { cut = i; break; } if (quiet >= 18) cut = -i; } // -i: a pause, but an early one
    if (cut === null || cut < 0) { if (start + far >= n) cut = n; else if (cut === null || -cut - start < fine * 0.4) { let low = start + Math.round(far * 0.6); for (let i = low; i < start + far; i += 1) if (loud[i] < loud[low]) low = i; cut = low; } else cut = -cut; }
    out.push({ from: start * size, to: Math.min(samples.length, cut * size + (cut === n ? samples.length : 0)) }); from = cut;
  }
  return out;
}

// samples: 24,000 a second, 16 bit. Gives every word with its start and end in seconds. "timed" is
// what the second listener wrote by itself: a "hey AI" that one of them misheard, the other may have.
export function listen(samples, { onProgress = () => {}, hear = null } = {}) {
  const parts = stretchesOf(samples); const words = []; const alone = []; const round = (t) => Number(t.toFixed(3)); const e = hear ? null : load(); const ear = hear ?? { text: (s) => hearWith(e.whisper, s).text, timed: (s) => { const r = hearWith(e.parakeet, s); return wordsOf(r.tokens, r.timestamps); } };
  parts.forEach((p, i) => {
    const s = to16k(samples.subarray(p.from, p.to)); const timed = ear.timed(s); const offset = p.from / RATE; const add = (list, w) => list.push({ text: w.text, start: round(w.start + offset), end: round(w.end + offset) });
    if (timed.length) { const until = (p.to - p.from) / RATE; for (const w of together(ear.text(s), timed, until)) add(words, w); for (const w of together('', timed, until)) add(alone, w); }
    onProgress((i + 1) / parts.length);
  }); return { words, timed: alone };
}
// A few seconds around a cut, heard once more. For the check that nothing of a request is left.
export function hearAgain(samples) { const r = hearWith(load().parakeet, to16k(samples)); return wordsOf(r.tokens, r.timestamps).map((w) => w.text).join(' '); }
export function closeEars() { ears = null; }
