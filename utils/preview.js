// Real frames for the dashboard: what a script will look like before it is made, drawn
// by the same code that makes the video. Only the timing is a guess at this point.
import { createCanvas } from '@napi-rs/canvas';
import { VideoPainter } from './scenes.js';
import { parseScript, readScript } from './script-file.js';
import { buildTimeline } from './timeline.js';
import { lookFor } from './looks.js';
import { variantOf } from './looks/vary.js';
import { RATE } from './tts.js';
import { soundFor } from './sound-choices.js';
import { OVER_FRAMES, overPicture } from './media-plan.js';

// Shown in the look buttons, and while a topic has no script yet.
const SAMPLE = parseScript('title: Sample\n## Your next video\n[title]\n[icon] bulb\nThis is how it looks.');

export async function smallJpeg(canvas, width) {
  const w = Math.round(width / 2) * 2; const h = Math.round(width * canvas.height / canvas.width / 2) * 2; const small = createCanvas(w, h); const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, w, h); return small.encode('jpeg', 86);
}

const captionsFor = (settings) => soundFor({ music: 'off', musicVolume: 'normal', soundEffects: false, captions: settings.captions ?? 'pop', burnCaptions: settings.burnCaptions }).captions;
let ready = { key: '' }; let turn = Promise.resolve();

// file: a script on disk, or null for the sample. One at a time, because the frames
// share a canvas. The last script stays laid out, so paging through it is quick.
// own: { key, place } puts your own pictures and videos in, before anything is drawn.
export function frameOf({ file, version, theme, format, settings, scene, own = null }) {
  const work = async () => {
    const key = JSON.stringify([file, version, theme, format, settings.accent, settings.lookColors?.[theme], settings.endLine, settings.burnCaptions, settings.captions, own?.key, new Date().toDateString()]);
    if (ready.key !== key) {
      ready.painter?.close(); ready = { key: '' }; const base = file ? readScript(file) : SAMPLE; const script = own ? own.place(base) : base;
      const timeline = await buildTimeline(script, async (text) => new Int16Array(Math.round(text.split(/\s+/).length * 0.3 * RATE)));
      const shown = script.over ? overPicture(script, timeline) : { script, timeline };
      ready = { key, timeline, over: Boolean(script.over), painter: await new VideoPainter({ script: shown.script, timeline: shown.timeline, theme: lookFor({ ...settings, theme }), format, captions: shown.captions === false ? 'off' : captionsFor(settings), endLine: settings.endLine, variant: file || own ? variantOf(base.title) : null }).prepare() };
    }
    const { painter, timeline } = ready; const s = timeline.scenes[Math.min(scene, timeline.scenes.length - 1)]; const t = ready.over ? timeline.seconds * (Math.min(scene, OVER_FRAMES - 1) + 0.5) / OVER_FRAMES : Math.max(s.start, s.sentences.at(-1).end - 0.35);
    await painter.seek(t); painter.draw(t); return smallJpeg(painter.canvas, format === 'short' ? 540 : 960);
  };
  const mine = turn.then(work); turn = mine.catch(() => {}); return mine;
}

// Lets go of any video it has open, so Windows lets you delete that file.
export function forgetFrames() { const mine = turn.then(() => { ready.painter?.close(); ready = { key: '' }; }); turn = mine.catch(() => {}); return turn; }
