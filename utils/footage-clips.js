// Gets one clip, checks it, and keeps a short clean piece of it in data/footage/clips. Then
// cuts the pieces of a scene together at exactly the length the voice needs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { env, writeJsonFile } from './config.js';
import { ffmpeg, run } from './ffmpeg.js';
import { kindOf, LOCAL, mediaItem, move } from './media.js';
import { download, footageHome } from './footage-net.js';
import { filesOf, inOrder } from './footage-sources.js';
import { alive } from './lock.js';

export const MOST = { pexels: 90e6, pixabay: 90e6, commons: 120e6, nasa: 150e6, archive: 180e6 }; // bytes of one download
const KEEP = 3e9; const OLD = 45 * 864e5; const LOOK = { w: 96, h: 54, fps: 4 }; const FPS = 30;
const home = () => path.join(footageHome(), 'clips'); const ID = /^[a-f0-9]{16}$/;
export const clipId = (key) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
export function clipOf(id) { if (!ID.test(id ?? '')) return null; const dir = path.join(home(), id); try { const about = JSON.parse(fs.readFileSync(path.join(dir, 'about.json'), 'utf8')); const file = path.join(dir, 'clip.mp4'); return fs.existsSync(file) ? { ...about, id, file, thumb: path.join(dir, 'thumb.jpg') } : null; } catch { return null; } }

async function look(file, as) { const { stdout } = await run(env.ffprobe, ['-v', 'error', ...LOCAL, '-f', as, '-print_format', 'json', '-show_format', '-show_streams', file], { timeoutMs: 60000 }); return JSON.parse(stdout); }

// Looks at four small gray frames of every second and finds the stretches between two cuts.
// Black, blank and standing pictures, like the title cards of an old film, are marked.
export function stretches(frames, { w, h, fps }) {
  const size = w * h; const n = Math.floor(frames.length / size); const facts = []; let last = null;
  for (let i = 0; i < n; i += 1) { const f = frames.subarray(i * size, (i + 1) * size); let sum = 0; let square = 0; let change = 0; for (let k = 0; k < size; k += 1) { sum += f[k]; square += f[k] * f[k]; if (last) change += Math.abs(f[k] - last[k]); } const light = sum / size; facts.push({ light, spread: Math.sqrt(Math.max(0, square / size - light * light)), change: change / size }); last = f; }
  const out = []; let from = 0; const calm = (i) => { const near = facts.slice(Math.max(0, i - 4), i).concat(facts.slice(i + 1, i + 4)).map((x) => x.change); return near.reduce((a, b) => a + b, 0) / Math.max(1, near.length); };
  const close = (to) => { const part = facts.slice(from, to); if (part.length > 1) { const mean = (k, list = part) => list.reduce((a, x) => a + x[k], 0) / list.length; out.push({ start: from / fps, end: to / fps, light: mean('light'), spread: mean('spread'), motion: mean('change', part.slice(1)), dark: part.filter((x) => x.light < 18 || x.spread < 4).length / part.length }); } from = to; };
  for (let i = 1; i < n; i += 1) if (facts[i].change > 22 && facts[i].change > calm(i) * 3) close(i); close(n); return out;
}
// The best piece for this many seconds: inside one stretch, not black, and it moves.
export function bestPiece(list, seconds, need, { wild = false } = {}) {
  const edge = seconds > 60 ? seconds * 0.06 : 0; const ok = list.filter((s) => s.dark < 0.25 && s.light < 242 && (!wild || s.motion > 0.35)).map((s) => { const start = Math.max(s.start + (s.start > 0 ? 0.25 : 0), edge); const end = Math.min(s.end - (s.end < seconds - 0.3 ? 0.35 : 0.05), seconds - edge, seconds - 0.05); return { ...s, start, end, long: end - start }; }).filter((s) => s.long > 1.2);
  if (!ok.length) return null; const score = (s) => Math.min(1, s.long / need) * 3 + Math.min(1, s.spread / 45) + Math.min(1, s.motion / 2.5) - Math.max(0, s.motion - 9) * 0.15; const best = ok.reduce((a, b) => (score(b) > score(a) + 1e-9 ? b : a)); const take = Math.min(best.long, 16, Math.max(need + 1.5, 9)); return { start: best.start + (best.long - take) / 3, seconds: take };
}
async function smallFrames(file, as, seconds, { w, h, fps } = LOOK) {
  const child = spawn(env.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...LOCAL, '-f', as, '-t', String(Math.min(seconds, 480)), '-i', file, '-an', '-vf', `fps=${fps},scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); const timer = setTimeout(() => child.kill(), 120000); const parts = []; try { for await (const c of child.stdout) parts.push(c); } finally { clearTimeout(timer); } return Buffer.concat(parts);
}

// From a file that just came in to a clean one: H.264, 30 frames, no sound, nothing else in it.
export async function prepare(original, folder, { need, wild = false }) {
  const fd = fs.openSync(original, 'r'); const head = Buffer.alloc(4096); const got = fs.readSync(fd, head, 0, 4096, 0); fs.closeSync(fd); const { kind, as } = kindOf(head.subarray(0, got)); if (kind !== 'video') throw new Error('it isn\'t a video');
  const info = await look(original, as); const v = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width); const seconds = Number(info.format.duration) || Number(v?.duration) || 0; if (!v || !(seconds > 1)) throw new Error('it has no picture');
  if (v.width * v.height > 9e6) throw new Error('its picture is too big'); const piece = bestPiece(stretches(await smallFrames(original, as, seconds), LOOK), Math.min(seconds, 480), need, { wild }); if (!piece) throw new Error('it has no stretch that can be used');
  const hdr = ['arib-std-b67', 'smpte2084'].includes(v.color_transfer) ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : ''; const clip = path.join(folder, 'clip.mp4'); const woven = /^(?:tt|bb|tb|bt)$/.test(v.field_order ?? '') ? 'yadif,' : '';
  await ffmpeg(['-v', 'error', ...LOCAL, '-f', as, '-ss', piece.start.toFixed(3), '-t', piece.seconds.toFixed(3), '-i', original, '-map', `0:${v.index}`, '-an', '-sn', '-dn', '-vf', `${woven}scale=w='trunc(iw*max(1,sar)/2)*2':h=ih,setsar=1,scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${FPS}:start_time=0,${hdr}format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-g', '30', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', clip], { timeoutMs: 240000 });
  const made = await look(clip, 'mov'); const s = made.streams.find((x) => x.codec_type === 'video'); const long = Number(s?.duration) || 0; if (!(long > 0.9)) throw new Error('the cut came out empty'); for (const [k, part] of [0.12, 0.5, 0.88].entries()) await ffmpeg(['-v', 'error', ...LOCAL, '-ss', (long * part).toFixed(3), '-i', clip, '-frames:v', '1', '-vf', 'scale=480:480:force_original_aspect_ratio=decrease', '-q:v', '4', '-update', '1', path.join(folder, `look-${k}.jpg`)], { timeoutMs: 60000 });
  fs.copyFileSync(path.join(folder, 'look-1.jpg'), path.join(folder, 'thumb.jpg')); return { seconds: long, w: s.width, h: s.height, at: piece.start };
}

// Gets the clip of a search result, or the one that is here already.
export async function getClip(c, { need = 6, sharp = 720, onBytes, ...how } = {}) {
  const id = clipId(c.key); const had = clipOf(id); if (had && had.seconds >= Math.min(need, had.whole ?? need) * 0.95 && Math.min(had.w, had.h) >= Math.min(sharp, had.best ?? sharp) * 0.95) { fs.utimesSync(path.join(home(), id, 'about.json'), new Date(), new Date()); return had; }
  const all = await filesOf(c, how); const files = inOrder(all, sharp, MOST[c.source]); if (!files.length) throw new Error('it has no file that fits'); fs.mkdirSync(home(), { recursive: true }); const disk = fs.statfsSync(home()); if (disk.bavail * disk.bsize < 1.5e9) throw Object.assign(new Error('this PC has less than 1.5 GB free'), { code: 'no_space' }); const folder = path.join(home(), `new-${process.pid}-${crypto.randomBytes(5).toString('hex')}`); let last;
  for (const f of files.slice(0, 3)) {
    fs.mkdirSync(folder, { recursive: true });
    try {
      const original = path.join(folder, 'original'); const bytes = await download(c.source, f.url, original, { most: MOST[c.source], onBytes, ...how }); const made = await prepare(original, folder, { need, wild: ['commons', 'nasa', 'archive'].includes(c.source) }); fs.rmSync(original, { force: true, maxRetries: 5, retryDelay: 150 });
      const { files: _, words, thumb, ...about } = c; writeJsonFile(path.join(folder, 'about.json'), { ...about, ...made, whole: c.seconds || null, best: Math.max(...all.map((x) => Math.min(x.w, x.h) || 0)) || null, bytes, got: new Date().toISOString() }); const to = path.join(home(), id); fs.rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); await move(folder, to); return clipOf(id);
    } catch (error) { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); how.signal?.throwIfAborted(); last = error; }
  } throw last;
}
// Clips that weren't used for a while go, and the oldest when there are too many.
export function tidyClips(keep = new Set(), now = Date.now(), most = KEEP) {
  let names = []; try { names = fs.readdirSync(home()); } catch { return; } const here = []; const away = (n) => { try { fs.rmSync(path.join(home(), n), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* open somewhere */ } };
  for (const n of names) { const half = /^new-(\d+)-/.exec(n); if (half) { if (!alive(Number(half[1]))) away(n); continue; } try { const at = fs.statSync(path.join(home(), n, 'about.json')).mtimeMs; here.push({ n, at, bytes: fs.statSync(path.join(home(), n, 'clip.mp4')).size }); } catch { away(n); } }
  let total = here.reduce((a, x) => a + x.bytes, 0); for (const x of here.sort((a, b) => a.at - b.at)) if (!keep.has(x.n) && (now - x.at > OLD || total > most)) { away(x.n); total -= x.bytes; }
}

// The clip a shot points at: one that was found, or a file of the owner's with its own start and end.
export function sourceOf(pick, root) {
  if (!pick) return null; if (pick.own) { const m = mediaItem(pick.own, root) ?? mediaItem(pick.own); if (!m) return null; return m.kind === 'video' ? { file: m.file, start: pick.start ?? 0, seconds: Math.min(pick.end ?? m.seconds, m.seconds) - (pick.start ?? 0), sound: m.sound ? pick.sound ?? 'off' : 'off', name: m.name } : { file: m.file, still: true, name: m.name }; }
  const c = clipOf(clipId(pick.key)); return c ? { file: c.file, start: 0, seconds: c.seconds, clip: c } : null;
}

// One file for one scene. Every shot gets its exact number of frames, so the cuts sit on the
// voice. A clip that is a little short is slowed down, by a third at most, and then stands still.
export async function cutScene(shots, { w, h, file }) {
  const even = (n) => Math.round(n / 2) * 2; const [W, H] = [even(w), even(h)]; const begin = Math.round(shots[0].start * FPS); const inputs = []; const chains = []; const fill = (x = W, y = H) => `scale=${x}:${y}:force_original_aspect_ratio=increase:flags=bicubic,crop=${x}:${y},setsar=1`;
  shots.forEach((s, i) => {
    const frames = Math.max(1, Math.round(s.end * FPS) - Math.round(s.start * FPS)); const { source } = s; const want = frames / FPS;
    if (source.still) { inputs.push('-loop', '1', '-framerate', String(FPS), '-t', (want + 0.1).toFixed(3), ...LOCAL, '-i', source.file); chains.push(`[${i}:v]${fill(W * 2, H * 2)},zoompan=z='1+0.07*on/${frames}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${W}x${H}:fps=${FPS},trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`); return; }
    const slow = Math.min(4 / 3, Math.max(1, want / source.seconds)); const spare = Math.max(0, source.seconds - want); inputs.push('-ss', (source.start + (source.clip ? Math.min(spare / 2, 1.5) : 0)).toFixed(3), '-t', Math.min(source.seconds, want + 0.3).toFixed(3), ...LOCAL, '-i', source.file);
    chains.push(`[${i}:v]setpts=(PTS-STARTPTS)*${slow.toFixed(5)},fps=${FPS}:start_time=0,${fill()},tpad=stop_mode=clone:stop_duration=${(want + 1).toFixed(2)},trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`);
  });
  await ffmpeg(['-v', 'error', ...inputs, '-filter_complex', `${chains.join(';')};${shots.map((_, i) => `[v${i}]`).join('')}concat=n=${shots.length}:v=1:a=0[out]`, '-map', '[out]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'superfast', '-crf', '20', '-g', '30', '-an', file], { timeoutMs: 600000 }); return { file, from: begin / FPS };
}

// How dark and how light each shot of a cut scene gets, on a scale of 0 to 255, so a look knows
// how much it has to put over it before words can be read on it.
export async function lightOf(file, shots) {
  const [w, h, fps] = [48, 28, 2]; const begin = shots[0].start; const all = await smallFrames(file, 'mov', shots.at(-1).end - begin, { w, h, fps }); const size = w * h; const n = Math.floor(all.length / size);
  return shots.map((s) => { const from = Math.min(n - 1, Math.floor((s.start - begin) * fps)); const to = Math.max(from + 1, Math.min(n, Math.ceil((s.end - begin) * fps))); let low = 255; let high = 0; for (let i = Math.max(0, from); i < to; i += 1) { const f = [...all.subarray(i * size, (i + 1) * size)].sort((a, b) => a - b); low = Math.min(low, f[Math.floor(size * 0.04)]); high = Math.max(high, f[Math.floor(size * 0.96)]); } return high < low ? {} : { low, high }; });
}
