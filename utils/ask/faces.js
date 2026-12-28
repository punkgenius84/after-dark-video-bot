// Where you and other people are in a video, second by second. See look-worker.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { env, paths } from '../config.js';
import { Logger, UserError } from '../logger.js';

const HOME = path.join(paths.root, 'assets', 'look'); const WORKER = fileURLToPath(new URL('./look-worker.mjs', import.meta.url));
const SIDE = 640; const log = new Logger('ask');
async function look(job, { w, h, onSeen = () => {} }) {
  const threads = Math.max(1, Math.min(4, os.cpus().length - 2)); const long = Math.max(w, h); const box = (b) => ({ x: b[0] * long, y: b[1] * long, w: b[2] * long, h: b[3] * long, p: b[4] }); const seen = []; let rest = ''; let err = ''; let done = false; const child = spawn(process.execPath, [WORKER, JSON.stringify({ folder: HOME, threads, ...job })], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  await new Promise((resolve, reject) => { child.on('error', reject); child.stdout.on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop(); for (const l of lines) { const o = JSON.parse(l); if (o.done) done = true; else if (!o.none) { seen.push({ t: o.t, faces: o.faces.map(box), people: o.people?.map(box) ?? null }); onSeen(seen.length); } } }); child.on('close', resolve); });
  if (!done) { log.error(`The face finder stopped: ${err}`); throw new UserError('I couldn\'t look for faces in your video, so nothing was put on it. Try again.', 'no_faces'); } return seen;
}
// spans: [{ from, to, fps, people }]. Gives [{ t, faces, people }] with boxes in the video's own pixels.
export async function lookAt(file, spans, { w, h, onProgress = () => {} }) { if (!spans.length) return []; const total = spans.reduce((n, s) => n + Math.max(1, (s.to - s.from) * s.fps), 0); return look({ ffmpeg: env.ffmpeg, file, spans }, { w, h, onSeen: (n) => onProgress(Math.min(1, n / total)) }); }
// The same for frames the bot draws itself. draw(t) gives a canvas.
export async function lookAtFrames(times, draw, { w, h }) {
  if (!times.length) return []; const file = path.join(paths.data, `look-${process.pid}-${Date.now()}.raw`); const small = createCanvas(SIDE, SIDE); const g = small.getContext('2d'); const s = SIDE / Math.max(w, h); fs.mkdirSync(paths.data, { recursive: true }); const fd = fs.openSync(file, 'w');
  try { try { for (const t of times) { g.fillStyle = '#727272'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(await draw(t), 0, 0, w * s, h * s); const px = g.getImageData(0, 0, SIDE, SIDE).data; const rgb = Buffer.alloc(SIDE * SIDE * 3); for (let i = 0; i < SIDE * SIDE; i += 1) { rgb[i * 3] = px[i * 4]; rgb[i * 3 + 1] = px[i * 4 + 1]; rgb[i * 3 + 2] = px[i * 4 + 2]; } fs.writeSync(fd, rgb); } } finally { fs.closeSync(fd); } return await look({ frames: file, times }, { w, h }); } finally { fs.rmSync(file, { force: true }); }
}
