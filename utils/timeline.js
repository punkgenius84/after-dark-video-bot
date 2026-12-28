// Turns spoken sentences into exact times. Captions, bullets, chapters and scene
// changes all read from here, so they can't drift from the voice.
import { sentences } from './script-file.js';
import { RATE } from './tts.js';

const PAUSES = { start: 0.45, sentence: 0.28, scene: 0.75, end: 1.4 };

// A good guess before anything is spoken: 0.3 seconds a word plus the pauses. Measured
// on real videos, voices ran from 0.26 to 0.33.
export function guessSeconds(script, perWord = 0.3) {
  const lines = script.scenes.map((s) => sentences(s.narration)); const said = lines.flat(); const words = said.join(' ').split(/\s+/).filter(Boolean).length;
  const GAP = PAUSES; return words * perWord + GAP.start + GAP.end + (said.length - lines.length) * GAP.sentence + script.scenes.slice(0, -1).reduce((n, s) => n + (s.pause ?? GAP.scene), 0);
}
export const SHORT_LIMIT = 180;
export const clock = (seconds) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

// pace: other pauses than the usual ones. "early" starts the first scene that long before
// the video does, so a Short opens with its heading already on screen.
export async function buildTimeline(script, speakSentence, onProgress = () => {}, pace = {}) {
  const GAP = { ...PAUSES, ...pace }; const chunks = []; let at = GAP.start; const scenes = [];
  const total = script.scenes.reduce((n, s) => n + sentences(s.narration).length, 0); let done = 0;
  for (const [i, scene] of script.scenes.entries()) {
    const start = i === 0 ? -(GAP.early ?? 0) : at - GAP.scene / 2;
    const spoken = [];
    for (const text of sentences(scene.narration)) {
      const samples = await speakSentence(text);
      const seconds = samples.length / RATE;
      chunks.push({ at: Math.round(at * RATE), samples });
      spoken.push({ text, start: at, end: at + seconds });
      at += seconds + GAP.sentence; done += 1; onProgress(done / total);
    }
    at += (scene.pause ?? GAP.scene) - GAP.sentence;
    scenes.push({ start, end: at - GAP.scene / 2, sentences: spoken });
  }
  const seconds = Math.ceil((scenes.at(-1).sentences.at(-1).end + GAP.end) * 30) / 30;
  scenes.at(-1).end = seconds;
  const audio = new Int16Array(Math.round(seconds * RATE));
  for (const c of chunks) audio.set(c.samples, c.at);
  return { seconds, scenes, audio };
}

const words = (t) => new Set(t.toLowerCase().match(/[a-z0-9$%']{3,}/g) ?? []);

// Shows each bullet when the voice reaches it: the sentence that shares the most
// words, never before the bullet above it.
export function bulletTimes(items, spoken) {
  const n = items.length; const m = spoken.length;
  if (!n) return [];
  const score = items.map((item, i) => {
    const mine = words(item);
    return spoken.map((s, j) => {
      const theirs = words(s.text); let shared = 0;
      for (const w of mine) if (theirs.has(w)) shared += 1;
      return shared / Math.max(1, mine.size) - Math.abs(j / Math.max(1, m) - i / n) * 0.15;
    });
  });
  const best = score.map(() => new Array(m).fill(-Infinity)); const from = score.map(() => new Array(m).fill(0));
  for (let i = 0; i < n; i += 1) for (let j = 0; j < m; j += 1) {
    if (i === 0) { best[0][j] = score[0][j]; continue; }
    for (let k = 0; k <= j; k += 1) if (best[i - 1][k] + score[i][j] > best[i][j]) { best[i][j] = best[i - 1][k] + score[i][j]; from[i][j] = k; }
  }
  let j = best[n - 1].indexOf(Math.max(...best[n - 1])); const picks = new Array(n);
  for (let i = n - 1; i >= 0; i -= 1) { picks[i] = j; j = from[i][j]; }
  // Bullets that share a sentence come in one after another through it.
  return picks.map((s, i) => {
    const same = picks.map((p, k) => (p === s ? k : -1)).filter((k) => k >= 0); const pos = same.indexOf(i);
    return spoken[s].start + (spoken[s].end - spoken[s].start) * (pos / same.length) * 0.9;
  });
}

// Caption pieces with a time for each word. The sentence times are measured; the
// words inside one are spread by their length.
export function captionPieces(timeline, maxChars) {
  const pieces = [];
  for (const scene of timeline.scenes) for (const s of scene.sentences) {
    const list = s.text.split(/\s+/); const weight = (w) => w.length + 2 + (/[,;:]$/.test(w) ? 3 : 0);
    const sum = list.reduce((n, w) => n + weight(w), 0); let at = s.start;
    // Real times when the sound was looked at (word-times.js), a guess by length when it wasn't.
    const timed = s.words ?? list.map((w) => { const start = at; at += weight(w) / sum * (s.end - s.start); return { word: w, start, end: at }; });
    const length = list.join(' ').length; const parts = Math.ceil(length / maxChars); const target = length / parts;
    let piece = []; let size = 0; let left = parts;
    timed.forEach((w, i) => {
      piece.push(w); size += w.word.length + 1;
      const next = timed[i + 1];
      if (!next || size + next.word.length > maxChars || (left > 1 && size >= target && timed.length - i > 2)) { pieces.push({ words: piece, start: piece[0].start, end: piece.at(-1).end }); piece = []; size = 0; left -= 1; }
    });
  }
  return pieces;
}

const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000); const p = (v, n = 2) => String(v).padStart(n, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export const toSrt = (pieces) => pieces.map((p, i) => `${i + 1}\n${stamp(p.start)} --> ${stamp(p.end)}\n${p.words.map((w) => w.word).join(' ')}\n`).join('\n');

// YouTube only shows chapters when there are three or more, the first is 0:00
// and each lasts at least 10 seconds.
export function chapters(script, timeline) {
  const list = [];
  timeline.scenes.forEach((s, i) => {
    const start = i === 0 ? 0 : Math.floor(s.start);
    if (list.length && start - list.at(-1).start < 10) return;
    list.push({ start, title: script.scenes[i].heading });
  });
  if (list.length > 1 && timeline.seconds - list.at(-1).start < 10) list.pop();
  return list.length >= 3 ? list.map((c) => ({ ...c, at: `${Math.floor(c.start / 60)}:${String(c.start % 60).padStart(2, '0')}` })) : [];
}
