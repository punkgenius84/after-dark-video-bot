// How high a voice sits, how much it moves, and a way to move it up or down.
import fs from 'node:fs';
import { ffmpeg } from './ffmpeg.js';
import { UserError } from './logger.js';

export const MOST = 6; // semitones each way. Past that it stops sounding like a person.

// Hertz for each spoken moment, by finding how soon the wave repeats itself.
export function pitchOf(samples, rate) {
  const step = Math.round(rate / 8000); const n = Math.floor(samples.length / step); const x = new Float32Array(n);
  for (let i = 0; i < n; i += 1) { let sum = 0; for (let k = 0; k < step; k += 1) sum += samples[i * step + k]; x[i] = sum / step; }
  const r = rate / step; const size = Math.round(r * 0.05); const low = Math.floor(r / 400); const high = Math.ceil(r / 60); const found = []; const power = [];
  for (let s = 0; s + size + high <= n; s += Math.round(r * 0.02)) { let e = 0; for (let i = 0; i < size; i += 1) e += x[s + i] ** 2; power.push([s, e]); }
  const loud = [...power].sort((a, b) => a[1] - b[1])[Math.floor(power.length * 0.9)]?.[1] ?? 0;
  for (const [s, e] of power) {
    if (e < loud * 0.02 || !e) continue; const match = []; let best = 0;
    for (let lag = low; lag <= high; lag += 1) { let same = 0; let other = 0; for (let i = 0; i < size; i += 1) { same += x[s + i] * x[s + i + lag]; other += x[s + i + lag] ** 2; } const m = same / Math.sqrt(e * other || 1); match.push(m); best = Math.max(best, m); }
    if (best < 0.7) continue; // a breath or an "s", not a voiced sound
    const i = match.findIndex((m, k) => m > best * 0.92 && m >= (match[k - 1] ?? 0) && m >= (match[k + 1] ?? 0)); if (i >= 0) found.push(r / (low + i));
  }
  if (found.length < 20) return null; found.sort((a, b) => a - b); const at = (p) => found[Math.floor((found.length - 1) * p)];
  return { hertz: Math.round(at(0.5)), range: 12 * Math.log2(at(0.9) / at(0.1)) };
}

export function checkPitch(value) {
  const n = Number(value); if (!Number.isFinite(n) || Math.abs(n) > MOST) throw new UserError(`The pitch must be a number from -${MOST} to ${MOST}. 0 is the voice as it was recorded, 2 is a little higher.`); return n;
}

// Same speed, same length, only higher or lower. The throat's own sound is kept, so
// it doesn't turn into a cartoon voice.
export async function shiftPitch(samples, rate, semitones, temp) {
  if (!checkPitch(semitones)) return samples;
  const from = `${temp}.in.raw`; const to = `${temp}.out.raw`; const raw = ['-f', 's16le', '-ar', String(rate), '-ac', '1'];
  try {
    fs.writeFileSync(from, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    try { await ffmpeg([...raw, '-i', from, '-af', `rubberband=pitch=${(2 ** (semitones / 12)).toFixed(6)}:formant=preserved:pitchq=quality`, ...raw, to]); } catch (error) { if (/No such filter/.test(error.message)) throw new UserError('This ffmpeg can\'t change pitch. Run: winget install Gyan.FFmpeg   Or set "voicePitch": 0 in config/settings.json.', 'missing_program'); throw error; }
    const b = fs.readFileSync(to); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)));
  } finally { fs.rmSync(from, { force: true }); fs.rmSync(to, { force: true }); }
}
