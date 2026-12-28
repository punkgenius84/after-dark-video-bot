// Reads a finished video back: its script, and the exact time of every spoken line. The
// captions file holds those times, so this works for videos made by older versions too.
import fs from 'node:fs';
import path from 'node:path';
import { parseScript, sentences } from './script-file.js';
import { placeMedia } from './media-plan.js';
import { paths } from './config.js';
import { UserError } from './logger.js';

const seconds = (t) => { const [h, m, s] = t.replace(',', '.').split(':').map(Number); return h * 3600 + m * 60 + s; };
const words = (t) => t.split(/\s+/).filter(Boolean);
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

export function readCaptions(text) {
  return text.replace(/^\uFEFF/, '').trim().split(/\r?\n\r?\n/).filter(Boolean).map((block) => {
    const [, time, ...said] = block.split(/\r?\n/); const [from, to] = String(time).split(' --> ').map(seconds);
    if (!(to > from)) throw new Error(`a caption has no time: ${block.slice(0, 60)}`); return { start: from, end: to, words: words(said.join(' ')) };
  });
}

// A caption never crosses from one sentence into the next, so the first and last caption of
// a sentence are its measured start and end.
export function timesFrom(script, captions, total) {
  let at = 0; const wrong = () => new UserError('The captions of this video don\'t match its script any more, so I can\'t tell when each line is spoken. Make the video again to use this.', 'no_times');
  const scenes = script.scenes.map((scene) => ({ sentences: sentences(scene.narration).map((text) => {
    const need = words(text); const got = []; const first = captions[at];
    while (got.length < need.length && captions[at]) { got.push(...captions[at].words); at += 1; }
    if (!first || got.join(' ') !== need.join(' ')) throw wrong(); return { text, start: first.start, end: captions[at - 1].end };
  }) }));
  if (at !== captions.length || !scenes.length) throw wrong();
  // A scene changes a little before its first line, the same as in buildTimeline.
  scenes.forEach((s, i) => { s.start = i ? s.sentences[0].start - 0.375 : 0; if (i) scenes[i - 1].end = s.start; }); scenes.at(-1).end = total ?? scenes.at(-1).sentences.at(-1).end + 1.4;
  return { seconds: scenes.at(-1).end, scenes };
}

// { script, timeline, lines, over }. "over" is your voice over one video of yours: it has no
// scenes to draw. "lost" names pictures that can't be found any more.
export function readFinished(video, { format = video.details?.format ?? 'wide' } = {}) {
  const { folder } = video; const at = (name) => path.join(folder, name);
  if (!['script.md', 'captions.srt', 'video.mp4'].every((f) => fs.existsSync(at(f)))) throw new UserError('Some files of this video are gone, so there is nothing to work from.', 'not_found');
  const plan = json(at('media.json')); const lost = []; let script = parseScript(fs.readFileSync(at('script.md'), 'utf8'), 'script.md');
  for (const s of script.scenes) if (['image', 'clip'].includes(s.kind)) {
    const file = [folder, paths.scripts].map((d) => path.join(d, path.basename(s[s.kind]))).find((f) => fs.existsSync(f));
    if (file) s[`${s.kind}File`] = file; else { lost.push(s[s.kind]); s.kind = 'statement'; }
  }
  const timeline = timesFrom(script, readCaptions(fs.readFileSync(at('captions.srt'), 'utf8')), json(at('wave.json'))?.seconds);
  if (plan?.items) script = placeMedia(script, plan, { format, root: at('media') });
  const lines = timeline.scenes.flatMap((s, scene) => s.sentences.map((x) => ({ ...x, scene }))).map((l, n) => ({ n, ...l }));
  return { script, timeline, lines, lost, over: Boolean(plan?.over) };
}

// The pages as they were read when the video was made: name, address, blank line, text.
export function savedSources(video, script) {
  return script.sources.map((s, i) => { let text = null; try { text = fs.readFileSync(path.join(video.folder, 'sources', `${i + 1}.txt`), 'utf8').split('\n').slice(3).join('\n'); } catch { /* it couldn't be read then either */ } return { ...s, text, ...(text ? {} : { error: 'it wasn\'t kept' }) }; });
}
