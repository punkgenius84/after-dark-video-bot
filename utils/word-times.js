// When each word is said, worked out from the sound itself, so a caption can light up on
// the beat of the voice. Nothing to download and nothing leaves this PC.
//
// It works like the classic word aligners: every word is spelled out in speech sounds, each
// sound has an average fingerprint (assets/sound/speech-sounds.json, measured on the bot's own
// computer voices), and the best path through the sentence gives the start and end of each
// word. The fingerprints are then moved toward the voice in this video and it looks again.
import fs from 'node:fs';
import path from 'node:path';
import { hasPack, packFile } from './packs.js';
import { sayWords } from './say-numbers.js';
import { paths } from './config.js';

const RATE = 24000; const HOP = 240; const WIN = 600; const N = 1024; const BANDS = 26; const COEFS = 13;
export const DIMS = COEFS * 2;

/* words to speech sounds */
const LONG = { A: ['ɛ', 'i'], I: ['ɑ', 'i'], O: ['ɔ', 'u'], W: ['ɑ', 'u'], Y: ['ɔ', 'i'], ʤ: ['d', 'ʒ'], ʧ: ['t', 'ʃ'] };
const SAME = { ᵊ: 'ə', ᵻ: 'ɪ', ʔ: 't', a: 'æ', o: 'ɔ', e: 'ɛ', ɚ: 'ɹ', r: 'ɹ', g: 'ɡ' };
export const SOUNDS = ['æ', 'ə', 'ɪ', 'i', 'ɛ', 'ɑ', 'ʌ', 'ɔ', 'u', 'ʊ', 'ɜ', 'ɹ', 'n', 'm', 'ŋ', 'l', 'w', 'j', 's', 'z', 'ʃ', 'ʒ', 'f', 'v', 'θ', 'ð', 'h', 't', 'd', 'ɾ', 'k', 'ɡ', 'p', 'b', '_'];
const VOWELS = new Set(['æ', 'ə', 'ɪ', 'i', 'ɛ', 'ɑ', 'ʌ', 'ɔ', 'u', 'ʊ', 'ɜ']);
const clean = (list) => list.flatMap((p) => LONG[p] ?? [SAME[p] ?? p]).filter((p) => p !== '_' && SOUNDS.includes(p));

let words = null;
function dictionary() {
  if (words) return words; words = new Map(); if (!hasPack('kokoro')) return words;
  for (const line of fs.readFileSync(packFile('kokoro', 'lexicon-us-en.txt'), 'utf8').split('\n')) { const at = line.indexOf(' '); if (at > 0) words.set(line.slice(0, at), line.slice(at + 1)); }
  return words;
}
// Rough spelling rules, for names and when the list above isn't there. Close is enough to find a word.
const RULES = [['tch', 't ʃ'], ['sch', 's k'], ['igh', 'ɑ i'], ['eigh', 'ɛ i'], ['ough', 'ɔ'], ['augh', 'ɔ'], ['tion', 'ʃ ə n'], ['sion', 'ʒ ə n'], ['ture', 't ʃ ɹ'], ['ph', 'f'], ['sh', 'ʃ'], ['ch', 't ʃ'], ['th', 'θ'], ['wh', 'w'], ['ck', 'k'], ['ng', 'ŋ'], ['qu', 'k w'], ['kn', 'n'], ['wr', 'ɹ'], ['dg', 'd ʒ'], ['ee', 'i'], ['ea', 'i'], ['oo', 'u'], ['ou', 'ɑ u'], ['ow', 'ɔ u'], ['oi', 'ɔ i'], ['oy', 'ɔ i'], ['ai', 'ɛ i'], ['ay', 'ɛ i'], ['au', 'ɔ'], ['aw', 'ɔ'], ['er', 'ɜ ɹ'], ['ir', 'ɜ ɹ'], ['ur', 'ɜ ɹ'], ['ar', 'ɑ ɹ'], ['or', 'ɔ ɹ'],
  ['a', 'æ'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'ɛ'], ['f', 'f'], ['g', 'ɡ'], ['h', 'h'], ['i', 'ɪ'], ['j', 'd ʒ'], ['k', 'k'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['o', 'ɑ'], ['p', 'p'], ['q', 'k'], ['r', 'ɹ'], ['s', 's'], ['t', 't'], ['u', 'ʌ'], ['v', 'v'], ['w', 'w'], ['x', 'k s'], ['y', 'i'], ['z', 'z']];
const LETTERS = { a: 'ɛ i', b: 'b i', c: 's i', d: 'd i', e: 'i', f: 'ɛ f', g: 'd ʒ i', h: 'ɛ i t ʃ', i: 'ɑ i', j: 'd ʒ ɛ i', k: 'k ɛ i', l: 'ɛ l', m: 'ɛ m', n: 'ɛ n', o: 'ɔ u', p: 'p i', q: 'k j u', r: 'ɑ ɹ', s: 'ɛ s', t: 't i', u: 'j u', v: 'v i', w: 'd ʌ b ə l j u', x: 'ɛ k s', y: 'w ɑ i', z: 'z i' };
export function spell(word) {
  if (word.startsWith('A_')) return [...LETTERS.a.split(' '), ...(word.endsWith('s') ? ['z'] : [])];
  let w = word.toLowerCase().normalize('NFD').replace(/[^a-z']/g, ''); if (!w) return [];
  if (/^[A-Z]$/.test(word) && word !== 'A' && word !== 'I') return LETTERS[w].split(' ');
  const said = dictionary().get(w) ?? dictionary().get(w.replace(/'/g, '')); if (said) return clean(said.split(' '));
  if (w.endsWith("'s")) { const base = spell(w.slice(0, -2)); return [...base, 'z']; }
  w = w.replace(/'/g, '').replace(/([b-df-hj-np-tv-z])\1/g, '$1').replace(/(?<=[a-z]{2})e$/, ''); const out = [];
  for (let i = 0; i < w.length;) { const [from, to] = RULES.find(([f]) => w.startsWith(f, i)) ?? [w[i], '']; if (to) out.push(...to.split(' ')); i += from.length; }
  return out;
}

// What is said for each word on screen. "$5 million" is said "five", then "million dollars".
// A_ is the letter A, not the word.
const byLetter = (w, many) => `${[...w].map((c) => (c === 'A' ? 'A_' : c)).join(' ')}${many ? '\'s' : ''}`;
export const saidFor = (list) => sayWords(list, { letters: byLetter }).map((w) => w.match(/A_(?:'s)?|[A-Za-z']+/g) ?? []);

/* sound to numbers: how loud each part of the spectrum is, a hundred times a second */
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)); const SIN = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const REV = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 10; b += 1) r |= ((i >> b) & 1) << (9 - b); return r; }); const HANN = Float64Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WIN - 1)));
function fft(re, im) {
  for (let i = 0; i < N; i += 1) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N; size *= 2) { const half = size / 2; const step = N / size; for (let s = 0; s < N; s += size) for (let k = 0, t = 0; k < half; k += 1, t += step) { const a = s + k; const b = a + half; const x = re[b] * COS[t] - im[b] * SIN[t]; const y = re[b] * SIN[t] + im[b] * COS[t]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
const mel = (f) => 2595 * Math.log10(1 + f / 700); const EDGES = Array.from({ length: BANDS + 2 }, (_, i) => { const m = mel(100) + (mel(8000) - mel(100)) * i / (BANDS + 1); return 700 * (10 ** (m / 2595) - 1) * N / RATE; });
const FILTERS = Array.from({ length: BANDS }, (_, b) => { const [a, c, z] = EDGES.slice(b, b + 3); const list = []; for (let k = Math.ceil(a); k <= Math.floor(z); k += 1) list.push([k, k <= c ? (k - a) / (c - a) : (z - k) / (z - c)]); return list; });
const DCT = Array.from({ length: COEFS }, (_, c) => Float64Array.from({ length: BANDS }, (_, b) => Math.cos(Math.PI * c * (b + 0.5) / BANDS) * Math.sqrt(2 / BANDS)));

export function features(samples) {
  const frames = Math.max(1, Math.floor(samples.length / HOP)); const out = new Float32Array(frames * DIMS); const re = new Float64Array(N); const im = new Float64Array(N); const logs = new Float64Array(BANDS);
  for (let t = 0; t < frames; t += 1) {
    re.fill(0); im.fill(0); const from = t * HOP + HOP / 2 - WIN / 2;
    for (let i = 0; i < WIN; i += 1) { const a = samples[from + i] ?? 0; const b = samples[from + i - 1] ?? 0; re[i] = (a - 0.97 * b) / 32768 * HANN[i]; }
    fft(re, im); for (let b = 0; b < BANDS; b += 1) { let sum = 0; for (const [k, w] of FILTERS[b]) sum += w * (re[k] * re[k] + im[k] * im[k]); logs[b] = Math.log(sum + 1e-7); }
    for (let c = 0; c < COEFS; c += 1) { let v = 0; for (let b = 0; b < BANDS; b += 1) v += DCT[c][b] * logs[b]; out[t * DIMS + c] = v; }
  }
  for (let t = 0; t < frames; t += 1) for (let c = 0; c < COEFS; c += 1) { let v = 0; for (let k = 1; k <= 2; k += 1) v += k * (out[Math.min(frames - 1, t + k) * DIMS + c] - out[Math.max(0, t - k) * DIMS + c]); out[t * DIMS + COEFS + c] = v / 10 * 3; }
  return { frames, data: out };
}
// Every voice and every recording has its own color. Take that out first.
export function level(all) {
  const sum = new Float64Array(DIMS); const sq = new Float64Array(DIMS); let n = 0;
  for (const { frames, data } of all) for (let t = 0; t < frames; t += 1) { n += 1; for (let d = 0; d < DIMS; d += 1) { const v = data[t * DIMS + d]; sum[d] += v; sq[d] += v * v; } }
  for (const { frames, data } of all) for (let t = 0; t < frames; t += 1) for (let d = 0; d < DIMS; d += 1) { const m = sum[d] / n; data[t * DIMS + d] = (data[t * DIMS + d] - m) / Math.sqrt(Math.max(1e-4, sq[d] / n - m * m)); }
  return all;
}

/* finding the words */
// Two parts for each sound, so its start and its end can differ. One for the quiet in between.
export function chain(list, model) {
  const states = []; const spoken = saidFor(list); const quiet = SOUNDS.indexOf('_') * 2;
  const pause = (word, likely) => states.push({ id: quiet, word: -1, skip: likely ? 0.7 : 3.5, stay: 0.02, go: 2.5, before: word });
  pause(0, true);
  spoken.forEach((parts, w) => {
    const sounds = parts.flatMap(spell); // a word that isn't said (a lone dash) has none
    for (const s of sounds) for (let half = 0; half < 2; half += 1) { const id = SOUNDS.indexOf(s) * 2 + half; const long = Math.max(1.2, model.long[id]); states.push({ id, word: w, skip: null, stay: -Math.log(1 - 1 / long), go: Math.log(long) }); }
    if (w < spoken.length - 1 && sounds.length) pause(w + 1, /[,;:.!?…—–]["')\]”’]*$/.test(list[w]) || /^[—–-]$/.test(list[w + 1] ?? ''));
  });
  if (states.at(-1).word !== -1) pause(list.length, true); return states;
}

// The cheapest way through the sentence, every sound in order.
export function follow(feature, states, model) {
  const { frames: T, data } = feature; const S = states.length; const ids = [...new Set(states.map((s) => s.id))]; const cost = new Map(ids.map((id) => [id, new Float32Array(T)]));
  for (const id of ids) { const m = model.mean[id]; const v = model.spread[id]; let base = 0; for (let d = 0; d < DIMS; d += 1) base += Math.log(v[d]); const c = cost.get(id); for (let t = 0; t < T; t += 1) { let x = base; for (let d = 0; d < DIMS; d += 1) { const e = data[t * DIMS + d] - m[d]; x += e * e / v[d]; } c[t] = x * 0.5 * 0.35; } }
  let row = new Float64Array(S).fill(Infinity); let next = new Float64Array(S); const from = new Uint8Array(T * S);
  row[0] = cost.get(states[0].id)[0]; if (S > 1) row[1] = cost.get(states[1].id)[0];
  for (let t = 1; t < T; t += 1) {
    for (let s = 0; s < S; s += 1) {
      let best = row[s] + states[s].stay; let how = 0;
      if (s > 0) { const a = row[s - 1] + states[s - 1].go * (states[s - 1].word === -1 ? 0.2 : 1) + (states[s].word === -1 ? Math.max(0, states[s].skip - 0.7) : 0); if (a < best) { best = a; how = 1; } }
      if (s > 1 && states[s - 1].word === -1) { const a = row[s - 2] + states[s - 2].go; if (a < best) { best = a; how = 2; } }
      next[s] = best + cost.get(states[s].id)[t]; from[t * S + s] = how;
    }
    [row, next] = [next, row];
  }
  let s = S - 1; if (S > 1 && row[S - 2] < row[S - 1]) s = S - 2; if (!Number.isFinite(row[s])) return null; const line = new Uint16Array(T);
  for (let t = T - 1; t >= 0; t -= 1) { line[t] = s; s -= from[t * S + s]; } return s > 1 ? null : line;
}

export function blank() { const n = SOUNDS.length * 2; return { mean: Array.from({ length: n }, () => new Float32Array(DIMS)), spread: Array.from({ length: n }, () => new Float32Array(DIMS).fill(1)), long: new Float32Array(n).fill(5) }; }
// New averages from what was just found, leaning on the old ones where there is little to go by.
export function learn(model, seen, weight) {
  const n = SOUNDS.length * 2; const count = new Float64Array(n); const runs = new Float64Array(n); const sum = Array.from({ length: n }, () => new Float64Array(DIMS)); const sq = Array.from({ length: n }, () => new Float64Array(DIMS));
  for (const { feature, states, line } of seen) for (let t = 0; t < feature.frames; t += 1) { const { id } = states[line[t]]; count[id] += 1; if (t === 0 || line[t] !== line[t - 1]) runs[id] += 1; for (let d = 0; d < DIMS; d += 1) { const v = feature.data[t * DIMS + d]; sum[id][d] += v; sq[id][d] += v * v; } }
  const next = blank();
  for (let id = 0; id < n; id += 1) { const c = count[id]; for (let d = 0; d < DIMS; d += 1) { const m = (sum[id][d] + weight * model.mean[id][d]) / (c + weight); next.mean[id][d] = m; const old = model.spread[id][d] + (model.mean[id][d] - m) ** 2; next.spread[id][d] = Math.max(0.08, (sq[id][d] - 2 * m * sum[id][d] + c * m * m + weight * old) / (c + weight)); } next.long[id] = (c + model.long[id] * 20) / (runs[id] + 20); }
  return next;
}

let shipped = null;
export const modelFile = () => path.join(paths.root, 'assets', 'sound', 'speech-sounds.json');
function load() { if (!shipped) { const j = JSON.parse(fs.readFileSync(modelFile(), 'utf8')); shipped = { mean: j.mean.map((r) => Float32Array.from(r, (v) => v / 100)), spread: j.spread.map((r) => Float32Array.from(r, (v) => v / 100)), long: Float32Array.from(j.long) }; } return shipped; }

// Spread by length, when the sound doesn't help. The old way, and still the safety net.
export function guessWords(list, start, end) {
  const weight = (w) => w.length + 2 + (/[,;:]$/.test(w) ? 3 : 0); const sum = list.reduce((n, w) => n + weight(w), 0); let at = start;
  return list.map((word) => { const from = at; at += weight(word) / sum * (end - start); return { word, start: from, end: at }; });
}

// lines: [{ text, samples }], times come back in seconds from the start of each line.
export function wordTimes(lines, { model = load(), rounds = 2 } = {}) {
  const list = lines.map((l) => l.text.split(/\s+/).filter(Boolean)); const feats = level(lines.map((l) => features(l.samples))); let now = model; let found = [];
  for (let r = 0; r <= rounds; r += 1) { found = feats.map((feature, i) => { const states = chain(list[i], now); return { feature, states, line: states.length * 1.2 < feature.frames ? follow(feature, states, now) : null }; }); if (r < rounds) now = learn(now, found.filter((f) => f.line), 60); }
  return lines.map((l, i) => {
    const seconds = l.samples.length / RATE; const { states, line } = found[i]; if (!line) return guessWords(list[i], 0, seconds);
    const out = list[i].map((word) => ({ word, start: null, end: null })); line.forEach((s, t) => { const w = states[s].word; if (w < 0) return; out[w].start ??= t * HOP / RATE; out[w].end = (t + 1) * HOP / RATE; });
    // A sign that isn't spoken shows with the word before it.
    out.forEach((w, k) => { if (w.start === null) { const at = out[k - 1]?.end ?? 0; w.start = at; w.end = at; } }); 
    // The quiet around a line is already cut off, so the first word starts at once and the last one ends it.
    out[0].start = Math.min(out[0].start, 0.08); out.at(-1).end = Math.max(out.at(-1).end, seconds - 0.1);
    for (let k = 0; k < out.length; k += 1) out[k].end = Math.min(seconds, Math.max(out[k].end, out[k].start)); return out;
  });
}
