// Takes stretches out of a recording without a click, and knows where every moment went.
// The recording itself is never changed.
import { RATE } from '../tts.js';

const FADE = 0.01;
// The quietest 40 milliseconds in a stretch. A cut there can't be heard.
export function quietest(samples, a, z, rate = RATE) {
  const step = Math.round(rate * 0.005); const wide = Math.round(rate * 0.04); const from = Math.max(0, Math.round(a * rate)); const to = Math.min(samples.length, Math.round(z * rate)); let best = null;
  for (let p = from; p + wide <= to; p += step) { let e = 0; for (let q = p; q < p + wide; q += 2) e += samples[q] * samples[q]; if (!best || e < best.e * 0.98) best = { e, at: p + wide / 2 }; }
  return best ? best.at / rate : null;
}

// Where to cut for one request, words[from] to words[to]. It never reaches into the words around it.
export function cutFor(samples, words, { from, to }, seconds = samples.length / RATE) {
  const before = words[from - 1]; const first = words[from]; const last = words[to]; const after = words[to + 1];
  let a = 0; if (before) { const lo = Math.min(before.end + 0.02, first.start - 0.05); a = quietest(samples, Math.max(before.start + 0.08, lo), first.start + 0.05) ?? Math.max(before.start + 0.08, first.start - 0.02); }
  let z = seconds; if (after) { const hi = after.start + 0.05; const lo = Math.max(last.start + 0.05, Math.min(last.end - 0.02, after.start - 0.12), after.start - 0.5); z = quietest(samples, lo, hi) ?? after.start - 0.02; }
  // Leave a normal breath at the join, not the two pauses around the request and not none.
  if (before && after) { const had = Math.max(0, a - before.end) + Math.max(0, after.start - z); const want = endsLoud(before.text) ? 0.5 : 0.28; if (had < want) { const more = Math.min(want - had, Math.max(0, first.start - 0.06 - a)); if (more > 0.03) a = quietest(samples, a + more - 0.03, a + more + 0.03) ?? a; } else if (had > want + 0.25) z = Math.max(z, Math.min(after.start - 0.08, z + had - want - 0.1)); }
  return { start: Math.max(0, a), end: Math.min(seconds, Math.max(z, a)) };
}
const endsLoud = (text) => /[.!?]["')\]”’]*$/.test(text);

// Cuts that touch become one, and a sliver of sound between two of them goes too.
export function tidyCuts(cuts, seconds) {
  const list = cuts.map((c) => ({ start: Math.max(0, c.start), end: Math.min(seconds, c.end) })).filter((c) => c.end - c.start > 0.02).sort((a, b) => a.start - b.start); const out = [];
  for (const c of list) { const last = out.at(-1); if (last && c.start - last.end < 0.12) last.end = Math.max(last.end, c.end); else out.push({ ...c }); } return out;
}
// What stays, with its new place. On whole video frames when there is a picture, so sound and picture stay together.
export function keptPieces(cuts, seconds, { fps = null } = {}) {
  const snap = (t) => (fps ? Math.round(t * fps) / fps : t); const out = []; let from = 0; let at = 0; const add = (a, z) => { if (z - a > 0.03) { out.push({ from: a, to: z, at }); at += z - a; } };
  for (const c of tidyCuts(cuts, seconds)) { add(from, snap(c.start)); from = snap(c.end); } add(from, seconds); return out;
}
export const lengthOf = (pieces) => (pieces.length ? pieces.at(-1).at + pieces.at(-1).to - pieces.at(-1).from : 0);
// Old time to new time. Inside a cut it is the moment of the join.
export function moved(t, pieces) { let best = 0; for (const p of pieces) { if (t < p.from) return p.at; if (t <= p.to) return p.at + t - p.from; best = p.at + p.to - p.from; } return best; }
export function original(t, pieces) { for (const p of pieces) if (t <= p.at + p.to - p.from + 1e-6) return p.from + Math.max(0, t - p.at); const last = pieces.at(-1); return last ? last.to : 0; }

export function cutSound(samples, pieces, rate = RATE) {
  const out = new Int16Array(Math.round(lengthOf(pieces) * rate)); const fade = Math.round(FADE * rate);
  pieces.forEach((p, i) => {
    const from = Math.round(p.from * rate); const at = Math.round(p.at * rate); const n = Math.min(Math.round((p.to - p.from) * rate), out.length - at, samples.length - from); out.set(samples.subarray(from, from + n), at);
    // Ten milliseconds of the sound before the cut run into the ten after it.
    if (i > 0) { const old = Math.round(pieces[i - 1].to * rate); for (let k = 0; k < fade && k < n; k += 1) { const mix = k / fade; out[at + k] = Math.round((samples[old + k] ?? 0) * (1 - mix) + out[at + k] * mix); } }
  }); return out;
}
