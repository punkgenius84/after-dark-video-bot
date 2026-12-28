// The short moving sample of a look: a title, a list with its marks, a big number, the way it goes
// from one scene to the next, and captions. No sound. Shipped in dashboard/looks, and drawn again
// on this PC for your own colors.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { env } from './config.js';
import { FFMPEG_HELP } from './ffmpeg.js';
import { smallJpeg } from './preview.js';
import { VideoPainter } from './scenes.js';
import { UserError } from './logger.js';

const scene = (kind, heading, more = {}) => ({ kind, heading, items: [], marks: [], narration: '', icon: '', big: '', label: '', image: '', clip: '', face: false, columns: [], ...more });
const script = { scenes: [scene('title', 'Your title goes here', { icon: 'bulb' }), scene('points', 'A list with marks', { items: ['This one works', 'This is a mistake', 'Be careful here'], marks: ['ok', 'bad', 'risk'], icon: 'check' }), scene('number', 'A big number', { big: '1,250', label: 'and what it means', icon: 'chart' })] };
const say = (text, start, end) => ({ text, start, end });
const timeline = { seconds: 5.4, scenes: [{ start: 0, end: 1.6, sentences: [say('This is how a title looks.', 0.15, 1.45)] }, { start: 1.6, end: 3.9, sentences: [say('This one works.', 1.8, 2.3), say('This is a mistake.', 2.35, 2.9), say('Be careful here.', 2.95, 3.6)] }, { start: 3.9, end: 5.4, sentences: [say('And big numbers land like this.', 4.0, 5.3)] }] };
export const SAMPLE_SIZE = { wide: [480, 270], short: [270, 480] }; const FPS = 24;

export async function makeSample({ theme, format, file, still = null, crf = 31, preset = 'veryfast' }) {
  const painter = await new VideoPainter({ script, timeline, theme, format, captions: true }).prepare(); const [w, h] = SAMPLE_SIZE[format]; const { W, H, canvas } = painter;
  const child = spawn(env.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-an', '-vf', `scale=${w}:${h}:flags=area:in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p`, '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-g', '240', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-f', 'mp4', file], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = ''; child.stderr.on('data', (c) => { errors = (errors + c).slice(-2000); }); child.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => { child.on('error', (e) => reject(e.code === 'ENOENT' ? new UserError(FFMPEG_HELP, 'missing_program') : e)); child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped (exit ${code}): ${errors.trim()}`)))); }); const stopped = done.then(() => true, () => true);
  for (let i = 0; i < Math.round(timeline.seconds * FPS); i += 1) { painter.draw(i / FPS); if (child.stdin.destroyed) break; if (!child.stdin.write(Buffer.from(canvas.data()))) await Promise.race([once(child.stdin, 'drain').catch(() => {}), stopped]); }
  child.stdin.end(); await done; if (still) { painter.draw(1.15); // everything is in, and the way to the next scene hasn't begun
    fs.writeFileSync(still, await smallJpeg(canvas, w)); }
}
