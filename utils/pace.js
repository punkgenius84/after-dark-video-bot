// How fast the voice really talks, in seconds for one word. Nobody reads at the same speed, and a
// copied voice is often much slower than the free ones. What a finished video showed is kept, so
// the next one is cut to the right length before a word of it is spoken.
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, writeJsonFile } from './config.js';

const file = () => path.join(paths.data, 'voice-pace.json'); const USUAL = { mine: 0.42 }; const OTHERS = 0.3;
const read = () => { try { const p = JSON.parse(fs.readFileSync(file(), 'utf8')); return p && typeof p === 'object' ? p : {}; } catch { return {}; } };
const keyOf = (s) => (s.voiceEngine === 'mine' ? 'mine' : ['kokoro', 'auto'].includes(s.voiceEngine) ? 'free' : s.voiceEngine ?? 'free');
export function paceOf(settings = loadSettings()) { const n = Number(read()[keyOf(settings)]); return n >= 0.2 && n <= 0.9 ? n : USUAL[keyOf(settings)] ?? OTHERS / (keyOf(settings) === 'free' ? settings.speed || 1 : 1); }

// timeline: the scenes with their sentences, as the voice spoke them. Rounded, so a small
// difference doesn't cut the same script another way each time.
export function keepPace(timeline, settings) {
  const all = timeline.scenes.flatMap((s) => s.sentences); const words = all.reduce((n, s) => n + String(s.text).split(/\s+/).filter(Boolean).length, 0); if (words < 60) return null;
  const each = Math.round(all.reduce((n, s) => n + s.end - s.start, 0) / words * 20) / 20; if (!(each >= 0.2 && each <= 0.9)) return null; writeJsonFile(file(), { ...read(), [keyOf(settings)]: each }); return each;
}

// Scenes that would stand there with hardly anything new on them, in words the writer can act on.
const LONGEST = 26; const NEW = 13; // seconds: for one scene, and between two new things on it
export function stillScenes(script, each = paceOf()) {
  return script.scenes.flatMap((s, i) => {
    const seconds = Math.round(s.narration.split(/\s+/).filter(Boolean).length * each); const lists = ['points', 'steps', 'compare'].includes(s.kind); const news = 1 + (lists ? s.items.length : 0); const name = `Scene ${i + 1}${s.heading ? `, "${s.heading}",` : ''}`;
    if (seconds > LONGEST) return [`${name} stays up for about ${seconds} seconds. Make it two scenes of different kinds, each with its own heading, or say it shorter.`];
    return seconds / news > NEW ? [`${name} has nothing new on screen for about ${Math.round(seconds / news)} seconds at a time. ${lists ? 'Give its list one short item for each thing the voice says, in the same order.' : 'Turn it into a list with one short item for each thing the voice says, or make it two scenes.'}`] : [];
  });
}
