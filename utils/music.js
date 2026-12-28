// Writes and plays background music for one video. Nothing is downloaded and nothing is a
// copy: the notes are made here, on instrument recordings that are free for any use (CC0,
// see assets/sound/LICENSE.txt). The song knows the video's scenes, so it changes when a
// scene changes and its last chord lands on the last word.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env, paths } from './config.js';
import { spawn } from 'node:child_process';

export const R = 48000;
const TAU = Math.PI * 2;

/* chance that always falls the same way for the same video */
export function dice(seed) {
  let a = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: (list) => list[Math.floor(next() * list.length)], near: (v, by) => v + (next() * 2 - 1) * by };
}

/* the recordings: one file, decoded once */
const folder = () => path.join(paths.root, 'assets', 'sound');
let kit = null;
export async function loadKit() {
  if (kit) return kit;
  const index = JSON.parse(fs.readFileSync(path.join(folder(), 'instruments.json'), 'utf8')); const parts = [];
  await new Promise((resolve, reject) => { const c = spawn(env.ffmpeg, ['-v', 'error', '-nostdin', '-i', path.join(folder(), 'instruments.opus'), '-f', 's16le', '-ac', '2', '-ar', String(R), 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let e = ''; c.stdout.on('data', (d) => parts.push(d)); c.stderr.on('data', (d) => { e += d; }); c.on('error', reject); c.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`The instrument file can't be opened: ${e.slice(0, 300)}`)))); });
  const all = Buffer.concat(parts); const data = new Int16Array(all.buffer.slice(all.byteOffset, all.byteOffset + (all.length & ~1)));
  const notes = {}; // The fourth number is the note it really sounds, measured, since some are named an octave off.
  for (const [name, [at, length, peak, midi]] of Object.entries(index)) if (midi) (notes[name.split('_')[0]] ??= []).push({ midi, at, length, peak });
  kit = { data, one: Object.fromEntries(Object.entries(index).map(([k, [at, length, peak]]) => [k, { at, length, peak }])), notes }; return kit;
}

/* voices: each one adds itself to a stretch of the mix */
// out: { L, R, sendL, sendR }, from: the first sample of this stretch, n: how many.
export function playSample(piece, { at, ratio = 1, gain, pan = 0, send = 0, hold = Infinity, release = 0.25, bus = 0 }) {
  const { data } = kit; const start = Math.round(at * R); const whole = Math.floor((piece.length - 2) / ratio); const cut = Math.min(whole, Math.round(hold * R)); const fade = Math.max(1, Math.round(release * R)); const total = Math.min(whole, cut + fade); const gl = gain * Math.cos((pan + 1) * Math.PI / 4) * 1.414; const gr = gain * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  return { start, end: start + total, bus, mix(out, from, n) {
    const a = Math.max(0, from - start); const z = Math.min(total, from + n - start);
    for (let i = a; i < z; i += 1) { const x = i * ratio; const j = Math.floor(x); const f = x - j; const k = (piece.at + j) * 2; const g = i > cut ? (1 - (i - cut) / fade) ** 2 : 1; const l = (data[k] + (data[k + 2] - data[k]) * f) / 32768 * g * gl; const r = (data[k + 1] + (data[k + 3] - data[k + 1]) * f) / 32768 * g * gr; const o = start + i - from; out.L[o] += l; out.R[o] += r; out.sendL[o] += l * send; out.sendR[o] += r * send; }
  } };
}
function playNote(name, midi, options) { let best = kit.notes[name][0]; for (const p of kit.notes[name]) if (Math.abs(p.midi - midi) < Math.abs(best.midi - midi)) best = p; return Object.assign(playSample(best, { ...options, ratio: 2 ** ((midi - best.midi) / 12) }), { midi }); }

// One turn of a wave with its bright parts already rolled off, so nothing has to be filtered later.
const TABLE = 2048; const tables = new Map();
function wave(kind, hertz) {
  const top = Math.max(1, Math.floor(({ pad: 1500, bright: 3800, bass: 420, pluck: 5200, dull: 900 }[kind]) / hertz)); const key = `${kind}${Math.min(top, 90)}`; if (tables.has(key)) return tables.get(key);
  const t = new Float32Array(TABLE + 1); const many = Math.min(90, top + 6); for (let h = 1; h <= many; h += 1) { const soft = 1 / (1 + (h / top) ** 4); const amp = kind === 'bass' ? [0, 1, 0.45, 0.2, 0.08][h] ?? 0 : (h % 2 || kind === 'pad' || kind === 'bright' ? 1 : 0.5) / h; for (let i = 0; i <= TABLE; i += 1) t[i] += Math.sin(TAU * h * i / TABLE) * amp * soft; }
  let peak = 0; for (const v of t) peak = Math.max(peak, Math.abs(v)); for (let i = 0; i <= TABLE; i += 1) t[i] /= peak; tables.set(key, t); return t;
}
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
function playWave(kind, midi, { at, hold, gain, pan = 0, send = 0, attack = 0.01, release = 0.2, decay = 0, spread = 0, bus = 0, phase = 0 }) {
  const f = hz(midi); const t = wave(kind, f); const start = Math.round(at * R); const long = Math.round(hold * R); const rel = Math.round(release * R); const total = long + rel; const att = Math.max(1, Math.round(attack * R)); const gl = gain * Math.cos((pan + 1) * Math.PI / 4) * 1.414; const gr = gain * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  const step = (cents) => f * 2 ** (cents / 1200) * TABLE / R; const [a1, a2, b1, b2] = [step(-spread), step(spread * 0.6), step(spread), step(-spread * 0.6)]; const k = decay ? Math.exp(-1 / (decay * R)) : 1;
  return { start, end: start + total, bus, midi, mix(out, from, n) {
    const a = Math.max(0, from - start); const z = Math.min(total, from + n - start); let d = decay ? k ** a : 1; const at0 = (s, p, i) => { const x = (s * i + p) % TABLE; const j = Math.floor(x); return t[j] + (t[j + 1] - t[j]) * (x - j); };
    for (let i = a; i < z; i += 1) {
      const up = i < att ? 0.5 - 0.5 * Math.cos(Math.PI * i / att) : 1; const down = i > long ? 0.5 + 0.5 * Math.cos(Math.PI * (i - long) / rel) : 1; const g = up * down * d; d *= k; let l; let r;
      if (spread) { l = (at0(a1, phase, i) + at0(a2, phase + 700, i)) * 0.5; r = (at0(b1, phase + 300, i) + at0(b2, phase + 1300, i)) * 0.5; } else { l = at0(a1, phase, i); r = l; }
      l *= g * gl; r *= g * gr; const o = start + i - from; out.L[o] += l; out.R[o] += r; out.sendL[o] += l * send; out.sendR[o] += r * send;
    }
  } };
}
function playKick(at, gain, { low = 47, high = 150, long = 0.32 } = {}) {
  const start = Math.round(at * R); const total = Math.round(long * 1.6 * R);
  return { start, end: start + total, bus: 1, mix(out, from, n) {
    const a = Math.max(0, from - start); const z = Math.min(total, from + n - start);
    for (let i = a; i < z; i += 1) { const t = i / R; const turn = low * t + (high - low) * 0.028 * (1 - Math.exp(-t / 0.028)); const v = Math.sin(TAU * turn) * Math.exp(-t / (long * 0.38)) * Math.min(1, t / 0.002) * Math.min(1, (total - i) / 480) * gain; const o = start + i - from; out.L[o] += v; out.R[o] += v; }
  } };
}

/* harmony: a minor key and the major key that shares its notes */
const KINDS = { m: [0, 3, 7], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], M: [0, 4, 7], M7: [0, 4, 7, 11], add9: [0, 4, 7, 14], sus: [0, 5, 7], madd9: [0, 3, 7, 14], six: [0, 4, 7, 9] };
const BANKS = {
  dark: [[[0, 'm7'], [8, 'M7'], [5, 'm7'], [7, 'm7']], [[0, 'madd9'], [5, 'm7'], [8, 'M7'], [7, 'sus']], [[0, 'm7'], [0, 'madd9'], [8, 'M7'], [5, 'm7']]],
  even: [[[0, 'm9'], [10, 'six'], [8, 'M7'], [10, 'add9']], [[0, 'm7'], [3, 'M7'], [8, 'M7'], [10, 'six']], [[8, 'M7'], [10, 'add9'], [0, 'm9'], [0, 'm7']]],
  bright: [[[8, 'M7'], [10, 'add9'], [3, 'M7'], [0, 'm7']], [[3, 'add9'], [10, 'M'], [0, 'm7'], [8, 'add9']], [[8, 'add9'], [3, 'M7'], [10, 'six'], [3, 'add9']]],
};
const SCALE = [0, 3, 5, 7, 10]; // five notes that sit on every chord above

// The nearest way to play the next chord, so the hand hardly moves.
function voicing(root, kind, before, low, high) {
  const tones = KINDS[kind].map((k) => (root + k) % 12); const all = []; for (let n = low; n <= high; n += 1) if (tones.includes(n % 12)) all.push(n); const size = Math.min(4, tones.length); let best = null; let least = Infinity;
  const middle = before ? before.reduce((a, b) => a + b, 0) / before.length : (low + high) / 2;
  for (let i = 0; i + size <= all.length; i += 1) { const v = all.slice(i, i + size); const kinds = new Set(v.map((n) => n % 12)); if (kinds.size < size) continue; const gap = Math.min(...v.slice(1).map((n, k) => n - v[k])); const cost = Math.abs(v.reduce((a, b) => a + b, 0) / size - middle) + (gap < 2 ? 3 : 0) + (before ? v.reduce((s, n) => s + Math.min(...before.map((b) => Math.abs(b - n))), 0) * 0.4 : 0); if (cost < least) { least = cost; best = v; } }
  return best ?? all.slice(0, size);
}

/* the songs */
// Each part has the energy it comes in at. e: how far the section has built up, 0 to 1.
export const SONGS = {
  calm: { name: 'Night Shift', about: 'Slow and warm, with an electric piano', bpm: 76, swing: 0.16, lean: 'even', keys: [0, 2, 9, 11], play: playCalm },
  curious: { name: 'Paper Trail', about: 'Light and moving, with harp and kalimba', bpm: 98, swing: 0, lean: 'even', keys: [0, 2, 4, 9], play: playCurious },
  tense: { name: 'Under Watch', about: 'Low and tight, for scams and warnings', bpm: 86, swing: 0, lean: 'dark', keys: [0, 1, 2, 11], play: playTense },
  tech: { name: 'Live Wire', about: 'Electronic and steady, for tech and crypto', bpm: 106, swing: 0, lean: 'even', keys: [0, 2, 5, 9], play: playTech },
  upbeat: { name: 'Open Road', about: 'Bright piano and claps, for good news', bpm: 102, swing: 0, lean: 'bright', keys: [0, 2, 9, 10], play: playUpbeat },
  serious: { name: 'Deep Water', about: 'Slow piano and no drums, for hard subjects', bpm: 66, swing: 0, lean: 'dark', keys: [0, 2, 4, 11], play: playSerious },
};

function playCalm(b) {
  const { add, chord, root, e, bar, dice: d, t, beat, sub } = b;
  b.pad(0.05, 0.35); const hits = b.shape === 0 ? [[0, 1.8, 1], [2.5, 1.2, 0.7]] : b.shape === 1 ? [[0, 1.2, 1], [1.5, 1.6, 0.75], [3.5, 0.5, 0.5]] : [[0, 3.6, 1]];
  for (const [at, long, v] of hits) chord.forEach((n, i) => add(playNote('keys', n, { at: t(at) + i * 0.012, hold: long * beat, gain: d.near(0.17, 0.02) * v, pan: (i - 1.5) * 0.18, send: 0.22, release: 0.3 })));
  if (e > 0.25) for (const [at, long, n] of [[0, 1.4, 0], [1.75, 0.6, b.shape ? 0 : 7], [2.5, 1.2, 0]]) add(playWave('bass', sub + n - (n > 6 ? 12 : 0), { at: t(at), hold: long * beat, gain: 0.2, attack: 0.012, release: 0.12, decay: 1.6 }));
  if (e > 0.4) { add(playKick(t(0), 0.42)); add(playKick(t(2.5), 0.32)); for (const at of [1, 3]) add(b.hit(d.pick(['rim1', 'rim2']), at, 0.3, { send: 0.25 })); }
  if (e > 0.5) for (let i = 0; i < 8; i += 1) if (i % 2 === 0 || e > 0.65) add(b.hit(d.pick(['hat1', 'hat2', 'hat3']), i / 2, (i % 2 ? 0.1 : 0.16), { pan: 0.25 }));
  if (e > 0.55 && bar % 4 >= 2) b.tune('vibes', 72, 0.17, bar % 4 === 2 ? [[1, 1.5], [2.5, 1.5]] : [[0.5, 2.5]]);
}
function playCurious(b) {
  const { add, chord, e, bar, dice: d, t, beat, sub } = b; b.pad(0.045, 0.4);
  const order = [[0, 2, 1, 3, 2, 1, 3, 2], [0, 1, 2, 3, 2, 3, 1, 2], [3, 2, 1, 0, 1, 2, 3, 1]][b.shape]; const main = b.part % 2 ? 'kalimba' : 'harp'; const up = main === 'kalimba' ? 0 : 12;
  for (let i = 0; i < 8; i += 1) { if (e < 0.35 && i % 2) continue; add(playNote(main, chord[order[i] % chord.length] + up + (main === 'kalimba' && i % 4 === 2 ? 12 : 0), { at: t(i / 2), hold: 1.2, gain: d.near(main === 'harp' ? 0.3 : 0.3, 0.03) * (i % 4 === 0 ? 1 : 0.75), pan: ((i % 4) - 1.5) * 0.28, send: 0.3, release: 0.4 })); }
  if (e > 0.3) for (const [at, long] of b.shape === 1 ? [[0, 1.4], [1.5, 0.45], [2.5, 1.3]] : [[0, 1.8], [2, 0.9], [3, 0.8]]) add(playWave('bass', sub, { at: t(at), hold: long * beat * 0.9, gain: 0.18, attack: 0.01, release: 0.1, decay: 1 }));
  if (e > 0.45) { for (let i = 0; i < 8; i += 1) add(b.hit(i % 2 ? d.pick(['shakeU1', 'shakeU2']) : d.pick(['shakeD1', 'shakeD2']), i / 2, i % 2 ? 0.1 : 0.16, { pan: -0.3 })); add(playKick(t(0), 0.34)); if (e > 0.6) add(playKick(t(2.5), 0.26)); }
  if (e > 0.58) { add(b.hit('rim1', 1, 0.24, { send: 0.2 })); add(b.hit('rim2', 3, 0.27, { send: 0.2 })); }
  if (e > 0.5) chord.slice(0, 3).forEach((n, i) => add(playNote('piano', n, { at: t(0) + i * 0.01, hold: 3 * beat, gain: 0.11, pan: (i - 1) * 0.2, send: 0.25 })));
  if (e > 0.6 && bar % 8 >= 6) b.tune('glock', 84, 0.07, [[0.5, 1], [2, 1.5]]);
}
function playTense(b) {
  const { add, chord, e, bar, dice: d, t, beat, sub } = b; b.pad(0.05, 0.35);
  for (let i = 0; i < 8; i += 1) add(playWave('dull', sub + 12, { at: t(i / 2), hold: beat * 0.28, gain: (i % 4 === 0 ? 0.2 : 0.13) * (0.7 + e * 0.5), attack: 0.004, release: 0.09, decay: 0.22, pan: i % 2 ? 0.18 : -0.18, send: 0.12 }));
  add(playWave('bass', sub, { at: t(0), hold: 3.6 * beat, gain: 0.15, attack: 0.03, release: 0.2, decay: 2.5 }));
  const high = chord.at(-1) + 12; const pat = b.shape === 0 ? [[0, 0], [1.5, -1]] : b.shape === 1 ? [[0.5, 0], [2.5, 1]] : [[0, 1], [3, 0]]; if (e > 0.25) for (const [at, k] of pat) add(playNote('piano', k < 0 ? chord.at(-2) + 12 : k > 0 ? chord[1] + 12 : high, { at: t(at), hold: 2 * beat, gain: d.near(0.15, 0.02), pan: 0.15, send: 0.55, release: 0.6 }));
  if (e > 0.42) { add(b.hit('tomlo', 0, 0.26, { send: 0.3 })); add(b.hit('tomlo2', 2.5, 0.18, { send: 0.3 })); if (e > 0.6) add(b.hit('tomhi', 3.5, 0.14, { send: 0.3, pan: 0.3 })); }
  if (e > 0.52) for (let i = 0; i < 16; i += 1) if (i % 4 !== 0) add(b.hit(i % 2 ? 'shakeU1' : 'shakeD1', i / 4, 0.06 + (i % 4 === 2 ? 0.05 : 0), { pan: 0.3 }));
  if (bar % 4 === 0 && e > 0.3) add(playNote('bowed', chord[0] + 12, { at: t(0), hold: 6 * beat, gain: 0.1, send: 0.5, release: 1.5, pan: -0.2 }));
}
function playTech(b) {
  const { add, chord, e, bar, dice: d, t, beat, sub } = b; b.pad(0.055, 0.35);
  const order = [[0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 3, 2, 3, 1, 2], [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 3, 1, 0, 2, 3, 1], [0, 3, 2, 3, 1, 3, 2, 3, 0, 3, 2, 3, 1, 3, 2, 1]][b.shape];
  if (e > 0.22) for (let i = 0; i < 16; i += 1) { const n = chord[order[i] % chord.length] + 12; const v = (0.45 + e * 0.6) * (i % 4 === 0 ? 1 : 0.72); add(playWave(e > 0.55 ? 'pluck' : 'dull', n, { at: t(i / 4), hold: beat * 0.16, gain: d.near(0.15, 0.015) * v, attack: 0.003, release: 0.1, decay: 0.11, spread: 5, pan: ((i % 3) - 1) * 0.4, send: 0.3 })); }
  if (e > 0.3) for (let i = 0; i < 8; i += 1) if (i % 2 || e < 0.6) add(playWave('bass', sub, { at: t(i / 2), hold: beat * 0.36, gain: i % 2 ? 0.2 : 0.14, attack: 0.006, release: 0.07, decay: 0.6 }));
  if (e > 0.45) for (let i = 0; i < 4; i += 1) if (e > 0.6 || i % 2 === 0) add(playKick(t(i), 0.4, { long: 0.28 }));
  if (e > 0.52) { for (let i = 0; i < 4; i += 1) add(b.hit(d.pick(['hat1', 'hat2']), i + 0.5, 0.17, { pan: 0.2 })); add(b.hit('clap1', 1, 0.16, { send: 0.3 })); add(b.hit('clap2', 3, 0.18, { send: 0.3 })); }
  if (e > 0.35 && bar % 2 === 0) chord.slice(0, 3).forEach((n, i) => add(playNote('keys', n, { at: t(0), hold: 5 * beat, gain: 0.09, pan: (i - 1) * 0.4, send: 0.3, release: 0.6 })));
}
function playUpbeat(b) {
  const { add, chord, e, bar, dice: d, t, beat, sub } = b; b.pad(0.05, 0.35);
  const beats = e > 0.45 ? [0, 0.5, 1.5, 2, 2.5, 3.5] : [0, 1.5, 2.5]; for (const at of beats) chord.forEach((n, i) => add(playNote('piano', n, { at: t(at) + i * 0.006, hold: beat * 0.7, gain: d.near(0.13, 0.015) * (at % 2 === 0 ? 1 : 0.72), pan: (i - 1.5) * 0.2, send: 0.18, release: 0.18 })));
  if (e > 0.28) for (const [at, long, n] of [[0, 0.9, 0], [1.5, 0.45, 0], [2, 0.9, 0], [3.5, 0.45, 7]]) add(playWave('bass', sub + n - (n ? 12 : 0), { at: t(at), hold: long * beat, gain: 0.19, attack: 0.008, release: 0.09, decay: 1 }));
  if (e > 0.42) { add(playKick(t(0), 0.42)); add(playKick(t(2), 0.4)); if (b.shape) add(playKick(t(2.5), 0.28)); add(b.hit('clap1', 1, 0.22, { send: 0.22 })); add(b.hit('clap2', 3, 0.24, { send: 0.22 })); }
  if (e > 0.52) for (let i = 0; i < 8; i += 1) add(b.hit(i % 2 ? 'shakeU1' : 'shakeD1', i / 2, i % 2 ? 0.1 : 0.16, { pan: 0.3 }));
  if (e > 0.5 && bar % 4 >= 2) b.tune('glock', 84, 0.085, bar % 4 === 2 ? [[0, 0.5], [0.5, 0.5], [1.5, 1]] : [[0, 2]]);
}
function playSerious(b) {
  const { add, chord, root, e, bar, dice: d, t, beat, sub } = b; b.pad(0.075, 0.5);
  const order = b.shape === 0 ? [[0, 0], [1, 1], [2, 2], [3, 1]] : b.shape === 1 ? [[0, 0], [0.5, 1], [1, 2], [2.5, 3]] : [[0, 0], [1.5, 2], [3, 1]]; for (const [at, k] of order) add(playNote('piano', chord[k % chord.length] + (k > 1 ? 12 : 0), { at: t(at), hold: 2.6 * beat, gain: d.near(0.2, 0.025) * (at === 0 ? 1 : 0.75), pan: (k - 1) * 0.2, send: 0.45, release: 0.8 }));
  add(playNote('piano', sub + 12, { at: t(0), hold: 3.6 * beat, gain: 0.17, send: 0.25, release: 0.6 })); if (e > 0.4) add(playWave('bass', sub, { at: t(0), hold: 3.7 * beat, gain: 0.11, attack: 0.08, release: 0.3 }));
  if (e > 0.45 && bar % 2 === 0) add(playNote('bowed', chord[1] + 12, { at: t(0), hold: 7 * beat, gain: 0.1, send: 0.55, release: 1.5, pan: 0.25 }));
  if (e > 0.55 && bar % 4 === 0) add(b.hit('boomsoft', 0, 0.22, { send: 0.35 })); if (e > 0.5 && bar % 4 === 3) b.tune('vibes', 72, 0.12, [[1, 2.5]]);
}

/* the shape of the song */
// sections: [{ start, feel, energy }] in seconds. finish: when the last word ends.
export function writeSong(mood, { sections, finish, seconds, seed }) {
  const song = SONGS[mood]; const d = dice(`${mood} ${seed}`); const key = d.pick(song.keys); const span = Math.max(4, finish);
  // A little faster or slower, so that a whole number of bars ends exactly on the last word.
  const bars = Math.max(1, Math.round(span / (240 / song.bpm))); const bar = span / bars; const beat = bar / 4; const voices = [];
  const starts = sections.map((s, i) => (i === 0 ? 0 : Math.min(bars - 1, Math.max(1, Math.round(s.start / bar))))); const which = (n) => { let k = 0; starts.forEach((s, i) => { if (s <= n) k = i; }); return k; };
  const plans = sections.map((s) => { const feel = s.feel === 'even' ? song.lean : s.feel; return { ...s, feel, turn: d.pick(BANKS[feel]), shape: Math.floor(d.next() * 3) }; });
  // Two scenes in a row never get the same pattern.
  for (let i = 1; i < plans.length; i += 1) if (plans[i].shape === plans[i - 1].shape) plans[i].shape = (plans[i].shape + 1) % 3;
  let before = null; const base = 48 + key; const lowest = 36 + key > 43 ? 24 + key : 36 + key; const motif = Array.from({ length: 6 }, () => Math.floor(d.next() * 5));
  const add = (v) => { if (v) voices.push(v); };
  for (let n = 0; n < bars; n += 1) {
    const k = which(n); const p = plans[k]; const inside = n - starts[k]; const [step, kind] = p.turn[inside % 4]; const root = (key + step) % 12; const chord = voicing(root, kind, before, 53, 72); before = chord; let sub = lowest + step; while (sub > 45) sub -= 12; while (sub < 33) sub += 12;
    const last = n === bars - 1; const shape = (p.shape + Math.floor(inside / 8)) % 3; const grow = inside >= 8 && inside % 16 >= 8 ? 0.08 : 0; const e = Math.min(1, p.energy + grow) * (last ? 0.8 : 1);
    const t = (at) => { const swing = song.swing && Math.abs((at * 2) % 2 - 1) < 0.01 ? song.swing * beat : 0; return Math.max(0, n * bar + at * beat + swing + d.near(0, at === 0 ? 0.002 : 0.006)); };
    const b = { add, chord, root, sub, e, bar: inside, part: k, dice: d, t, beat, shape,
      pad: (gain, send, by = 0) => chord.forEach((note, i) => add(playWave('pad', note + by, { at: n * bar, hold: bar * 0.98, gain: gain * (0.85 + 0.4 * e), attack: 0.35, release: 0.9, spread: 7 + i, send, pan: (i - 1.5) * 0.25, phase: i * 500, bus: 2 }))),
      hit: (name, at, gain, more = {}) => playSample(kit.one[name], { at: t(at), gain: d.near(gain, gain * 0.1), bus: 1, ...more }),
      // A few notes above the chords, always from the same small idea, so it sounds meant.
      tune: (name, low, gain, spots) => spots.forEach(([at, long], i) => { const note = low + ((SCALE[motif[(i + (inside % 4)) % motif.length]] + key) % 12); add(playNote(name, note, { at: t(at), hold: long * beat, gain: d.near(gain, gain * 0.1), send: 0.45, pan: -0.15 + 0.3 * (i % 2), release: 0.6 })); }) };
    song.play(b);
    // A cymbal swells into a new scene and breaks on its first beat.
    if (n + 1 < bars && which(n + 1) !== k && plans[which(n + 1)].energy > 0.4) { const w = kit.one[bar > 2.4 ? 'swell' : 'swellshort']; const at = (n + 1) * bar - w.peak / R; if (at > 0) add(playSample(w, { at, gain: 0.1, send: 0.2, hold: w.peak / R, release: 0.5, bus: 1 })); if (plans[which(n + 1)].energy > 0.55) add(playSample(kit.one.cym, { at: (n + 1) * bar, gain: 0.06, send: 0.3, bus: 1 })); }
  }
  // The last chord, left to ring.
  const home = plans.at(-1).feel === 'dark' ? [0, 'madd9'] : [3, 'add9']; const root = (key + home[0]) % 12; const chord = voicing(root, home[1], before, 53, 74); let sub = lowest + home[0]; while (sub > 45) sub -= 12; const left = Math.max(1, seconds - finish); const lead = { calm: 'keys', curious: 'harp', tense: 'piano', tech: 'keys', upbeat: 'piano', serious: 'piano' }[mood];
  chord.forEach((n, i) => { add(playNote(lead, n, { at: finish + i * 0.035, hold: left, gain: 0.2, send: 0.4, pan: (i - 1.5) * 0.2 })); add(playWave('pad', n, { at: finish, hold: left * 0.5, gain: 0.05, attack: 0.05, release: left * 0.5, spread: 8, send: 0.4, pan: (i - 1.5) * 0.25, bus: 2 })); }); add(playWave('bass', sub, { at: finish, hold: left * 0.4, gain: 0.15, attack: 0.02, release: left * 0.5, decay: 1.1 }));
  if (['tense', 'serious'].includes(mood)) add(playSample(kit.one.boomsoft, { at: finish, gain: 0.25, send: 0.35, bus: 1 }));
  return { name: song.name, mood, key, bpm: 240 / bar, bars, bar, voices: voices.sort((x, y) => x.start - y.start) };
}

/* a room for it to play in */
class Room {
  constructor({ long = 2.2, dull = 0.35 } = {}) {
    this.lines = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((n) => Math.round(n * R / 44100 * 1.35)); this.mem = this.lines.map((n) => new Float32Array(n)); this.pos = this.lines.map(() => 0); this.low = new Float64Array(8); this.gain = this.lines.map((n) => 10 ** (-3 * n / R / long)); this.dull = dull;
    this.pre = [new Float32Array(960), new Float32Array(960)]; this.at = 0; this.mixL = [556, 441, 341, 225].map((n) => ({ m: new Float32Array(n), p: 0 })); this.mixR = [579, 464, 364, 248].map((n) => ({ m: new Float32Array(n), p: 0 }));
  }
  #blur(list, x) { let v = x; for (const a of list) { const d = a.m[a.p]; const y = d - 0.6 * v; a.m[a.p] = v + 0.6 * y; a.p = a.p + 1 === a.m.length ? 0 : a.p + 1; v = y; } return v; }
  run(inL, inR, L, Rr, n, wet) {
    const { mem, pos, lines, gain, low, dull } = this; const o = new Float64Array(8);
    for (let i = 0; i < n; i += 1) {
      const a = this.pre[0][this.at]; const b = this.pre[1][this.at]; this.pre[0][this.at] = inL[i]; this.pre[1][this.at] = inR[i]; this.at = this.at + 1 === 960 ? 0 : this.at + 1;
      const l = this.#blur(this.mixL, a); const r = this.#blur(this.mixR, b); let sum = 0; for (let k = 0; k < 8; k += 1) { low[k] += (mem[k][pos[k]] * gain[k] - low[k]) * (1 - dull); o[k] = low[k]; sum += o[k]; }
      sum *= 0.25; for (let k = 0; k < 8; k += 1) { mem[k][pos[k]] = o[k] - sum + (k % 2 ? r : l) * 0.5 + 1e-18; pos[k] = pos[k] + 1 === lines[k] ? 0 : pos[k] + 1; }
      L[i] += (o[0] + o[2] - o[4] + o[6]) * wet; Rr[i] += (o[1] + o[3] - o[5] + o[7]) * wet;
    }
  }
}
// A simple filter with a memory, for one channel.
export function filter(kind, hertz, { q = 0.707, db = 0 } = {}) {
  const w = TAU * hertz / R; const c = Math.cos(w); const s = Math.sin(w) / (2 * q); const A = 10 ** (db / 40); let b0; let b1; let b2; let a0; let a1; let a2;
  if (kind === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + s; a1 = -2 * c; a2 = 1 - s; } else if (kind === 'lowpass') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + s; a1 = -2 * c; a2 = 1 - s; } else if (kind === 'low' || kind === 'high') { const v = 2 * Math.sqrt(A) * s; const g = kind === 'low' ? 1 : -1; b0 = A * (A + 1 - g * (A - 1) * c + v); b1 = g * 2 * A * (A - 1 - g * (A + 1) * c); b2 = A * (A + 1 - g * (A - 1) * c - v); a0 = A + 1 + g * (A - 1) * c + v; a1 = -g * 2 * (A - 1 + g * (A + 1) * c); a2 = A + 1 + g * (A - 1) * c - v; } else { b0 = 1 + s * A; b1 = -2 * c; b2 = 1 - s * A; a0 = 1 + s / A; a1 = -2 * c; a2 = 1 - s / A; }
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0; b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  return (data, n) => { for (let i = 0; i < n; i += 1) { const x = data[i]; const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; data[i] = y; } };
}

// Plays the voices into a file, one second at a time, so a long video needs no more memory.
export async function playInto(file, voices, seconds, { room = {}, wet = 0.5, tone = true } = {}) {
  const total = Math.round(seconds * R); const N = R; const make = () => new Float32Array(N); const b = { L: make(), R: make(), sendL: make(), sendR: make() }; const hall = new Room(room); const out = fs.openSync(file, 'w'); const chain = [['highpass', 34], ['low', 170, { db: -4 }], ['high', 2600, { db: 5 }]].map((f) => [filter(...f), filter(...f)]);
  try {
    let next = 0; let live = []; let still = 9; const pcm = new Int16Array(N * 2);
    for (let from = 0; from < total; from += N) {
      const n = Math.min(N, total - from); for (const k of ['L', 'R', 'sendL', 'sendR']) b[k].fill(0); while (next < voices.length && voices[next].start < from + n) { live.push(voices[next]); next += 1; }
      // Nothing sounding and the room has gone quiet: nothing to work out.
      still = live.length ? 0 : still + 1; if (still > 4) { pcm.fill(0); fs.writeSync(out, pcm, 0, n * 4); continue; }
      for (const v of live) v.mix(b, from, n); live = live.filter((v) => v.end > from + n); hall.run(b.sendL, b.sendR, b.L, b.R, n, wet); if (tone) for (const [l, r] of chain) { l(b.L, n); r(b.R, n); }
      for (let i = 0; i < n; i += 1) { pcm[i * 2] = Math.tanh(b.L[i] * 0.8) * 32000; pcm[i * 2 + 1] = Math.tanh(b.R[i] * 0.8) * 32000; } fs.writeSync(out, pcm, 0, n * 4);
      if ((from / N) % 20 === 19) await new Promise((r) => { setImmediate(r); });
    }
  } finally { fs.closeSync(out); }
}
