// Your own pictures and videos. They are turned into something the video drawer can use
// when they arrive, get names that we make, and stay in data/media on this PC.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { env, paths, writeJsonFile } from './config.js';
import { ffmpeg, run, FFMPEG_HELP } from './ffmpeg.js';
import { alive } from './lock.js';
import { HEIC_HELP, openHeic } from './heic.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('media');
export const LIMITS = { picture: 60 * 1024 ** 2, video: 2 * 1024 ** 3 };
const PIXELS = 150e6; const LONGEST = 2560; // the drawer never needs more
const CONTAINERS = { mov: 'mov,mp4,m4a,3gp,3g2,mj2', matroska: 'matroska,webm' };
const ID = /^[a-f0-9]{16}$/;
export const LOCAL = ['-protocol_whitelist', 'file']; // ffmpeg may open this file, and nothing it points at

export const library = () => path.join(paths.data, 'media');
const clean = (error) => (/no space left|not enough space|ENOSPC/i.test(`${error.code} ${error.message}`) ? new UserError('This PC ran out of space while reading that file. Delete something, or set DATA_DIR in .env to another drive.', 'no_space') : error);

// Only ever shown. It never becomes part of a path or a command.
export function shownName(name) { return [...String(name ?? '').split(/[\\/]/).pop().replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, 100).join('') || 'No name'; }

/* what is there */
export function mediaItem(id, root = library()) {
  if (!ID.test(id ?? '')) return null; try { const about = JSON.parse(fs.readFileSync(path.join(root, id, 'about.json'), 'utf8')); const file = path.join(root, id, about.kind === 'video' ? 'video.mp4' : about.png ? 'picture.png' : 'picture.jpg'); return fs.existsSync(file) ? { ...about, id, file, thumb: path.join(root, id, 'thumb.jpg') } : null; } catch { return null; }
}
export function listMedia() { let names = []; try { names = fs.readdirSync(library()); } catch { /* nothing yet */ } return names.map((id) => mediaItem(id)).filter(Boolean).sort((a, b) => a.added - b.added); }

// Windows can hold on to a file that was just written, while it is scanned for viruses.
export async function move(from, to) { for (let i = 0; ; i += 1) { try { fs.renameSync(from, to); return; } catch (error) { if (i > 19 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error; await new Promise((r) => { setTimeout(r, 150); }); } } }
const away = (folder) => { try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); } catch { /* still open somewhere. The next start takes it away */ } };
export function removeMedia(id) {
  const item = mediaItem(id); if (!item) throw new UserError('That file is gone already.', 'not_found'); const folder = path.join(library(), id);
  // Without its note it isn't in the list any more, even if Windows holds on to the rest for a moment.
  fs.rmSync(path.join(folder, 'about.json'), { force: true, maxRetries: 5, retryDelay: 150 }); away(folder);
}
// What a crash left behind: half-read files, and folders that couldn't be deleted at the time.
export function tidyMedia() {
  let names = []; try { names = fs.readdirSync(library()); } catch { return; }
  for (const n of names) { const half = /^new-(\d+)-/.exec(n); if ((half && !alive(Number(half[1]))) || (ID.test(n) && !fs.existsSync(path.join(library(), n, 'about.json')))) away(path.join(library(), n)); if (n === 'plans') for (const f of fs.readdirSync(path.join(library(), n))) { const p = path.join(library(), n, f); try { if (Date.now() - fs.statSync(p).mtimeMs > 864e5) fs.rmSync(p, { force: true }); } catch { /* next time */ } } }
}

/* arriving */
// The first bytes say what a file is, whatever its name says.
export function kindOf(head) {
  const at = (i, ...texts) => texts.includes(head.toString('latin1', i, i + texts[0].length));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: 'picture', as: 'jpeg_pipe' };
  if (at(0, '\x89PNG\r\n\x1a\n')) return { kind: 'picture', as: 'png_pipe' };
  if (at(0, 'RIFF') && at(8, 'WEBP')) return { kind: 'picture', as: 'webp_pipe' };
  if (at(0, 'GIF87a', 'GIF89a')) return { kind: 'picture', as: 'gif' };
  if (at(4, 'ftyp')) {
    const brands = head.toString('latin1', 8, Math.min(head.length, Math.max(16, head.readUInt32BE(0)))); if (/^(?:avi[fs])|^(?:mif1|msf1).*avi[fs]/s.test(brands)) throw new UserError('AVIF pictures can\'t be used yet. Open it and save it as JPG or PNG.', 'bad_media');
    return /^(?:hei[csmx]|hev[cx]|mif1|msf1)/.test(brands) ? { kind: 'picture', as: 'heic' } : { kind: 'video', as: 'mov' };
  }
  if (at(4, 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot')) return { kind: 'video', as: 'mov' };
  if (head.length > 3 && head.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'video', as: 'matroska' };
  if (/^\uFEFF?\s*(?:#EXTM3U|ffconcat|\[playlist\]|<\?xml|<MPD|<svg)/i.test(head.toString('utf8'))) throw new UserError('That file only points at other files, or draws itself from text, so it can\'t be used. Choose the picture or the video itself.', 'bad_media');
  throw new UserError('That isn\'t a picture or video I can use. JPG, PNG, WebP, GIF and HEIC pictures work, and MP4, MOV and WebM videos.', 'bad_media');
}
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
function checkSpace(kind, bytes) {
  const disk = fs.statfsSync(library()); const free = disk.bavail * disk.bsize; const need = kind === 'video' ? bytes * 2 + 300e6 : 200e6; // the file as it came and the one we make from it, for a moment
  if (free < need) throw new UserError(`There isn't enough space on this drive. ${size(free)} is free and this needs about ${size(need)}. Delete something, or set DATA_DIR in .env to another drive.`, 'no_space');
}

// Straight to disk, a piece at a time. Returns { folder, name, kind, as }, or { same } when
// this very file is here already.
export async function receive(source, { name, length = 0, limits = LIMITS }) {
  fs.mkdirSync(library(), { recursive: true }); if (length > limits.video) throw new UserError(`That file is ${size(length)}. A video can be ${size(limits.video)} at most, so cut it into parts or make it smaller first.`, 'too_big');
  const folder = path.join(library(), `new-${process.pid}-${crypto.randomBytes(8).toString('hex')}`); const hash = crypto.createHash('sha256'); let what = null; let bytes = 0; let head = Buffer.alloc(0);
  const look = () => { what = kindOf(head); if (length > limits[what.kind]) throw tooBig(what.kind); checkSpace(what.kind, length); }; const tooBig = (kind) => new UserError(kind === 'picture' ? `That picture is over ${size(limits.picture)}. Save a smaller copy and add that.` : `That video is over ${size(limits.video)}. Cut it into parts or make it smaller first.`, 'too_big');
  fs.mkdirSync(folder);
  try {
    await pipeline(source, async function* watch(chunks) {
      for await (const chunk of chunks) { bytes += chunk.length; hash.update(chunk); if (!what) { head = Buffer.concat([head, chunk]).subarray(0, 4096); if (head.length >= 64) look(); } if (bytes > limits[what?.kind ?? 'picture']) throw tooBig(what?.kind ?? 'picture'); yield chunk; }
    }, fs.createWriteStream(path.join(folder, 'original')));
    if (!bytes) throw new UserError('That file is empty.', 'bad_media'); if (!what) look();
  } catch (error) { away(folder); throw clean(error); }
  const sha = hash.digest('hex'); const same = listMedia().find((m) => m.sha === sha); if (same) { away(folder); return { same }; }
  return { folder, sha, name: shownName(name), ...what };
}

let line = Promise.resolve(); // one at a time, so a pile of videos doesn't choke the PC
// Checks and converts what arrived. onProgress gets 0 to 1, or null when it can't be told.
export function convert(arrived, onProgress = () => {}, signal) {
  const work = async () => {
    const { folder, sha, name, kind, as } = arrived; const original = path.join(folder, 'original');
    try {
      signal?.throwIfAborted(); const about = kind === 'picture' ? await picture(folder, original, as) : await video(folder, original, as, onProgress, signal);
      fs.rmSync(original, { force: true, maxRetries: 5, retryDelay: 150 }); writeJsonFile(path.join(folder, 'about.json'), { kind, name, sha, added: Date.now(), ...about });
      const id = crypto.randomBytes(8).toString('hex'); await move(folder, path.join(library(), id)); return mediaItem(id);
    } catch (error) { away(folder); if (signal?.aborted) throw new UserError('Stopped.', 'stopped'); throw clean(error); }
  };
  const mine = line.then(work); line = mine.catch(() => {}); return mine;
}
export async function addMediaFile(file, onProgress) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new UserError(`There is no file at ${file}`, 'not_found'); const arrived = await receive(fs.createReadStream(file), { name: path.basename(file), length: fs.statSync(file).size }); return arrived.same ?? convert(arrived, onProgress);
}

async function look(file, as) { const { stdout } = await run(env.ffprobe, ['-v', 'error', ...LOCAL, '-f', as, '-print_format', 'json', '-show_format', '-show_streams', file], { timeoutMs: 120000 }); return JSON.parse(stdout); }
const small = async (from, to, w = 320) => { const s = Math.min(1, w / Math.max(from.width, from.height)); const c = createCanvas(Math.max(1, Math.round(from.width * s)), Math.max(1, Math.round(from.height * s))); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#26323d'; g.fillRect(0, 0, c.width, c.height); g.drawImage(from, 0, 0, c.width, c.height); fs.writeFileSync(to, await c.encode('jpeg', 84)); };

/* pictures */
// How a phone held the camera: 1 to 8, from the EXIF note inside a JPG, WebP or PNG.
export function exifTurn(b) {
  let t = null;
  if (b[0] === 0xff) { for (let p = 2; p + 10 < b.length && b[p] === 0xff && b[p + 1] !== 0xda;) { if (b[p + 1] === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') { t = p + 10; break; } p += 2 + b.readUInt16BE(p + 2); } } else if (b.toString('latin1', 8, 12) === 'WEBP') { for (let p = 12; p + 8 < b.length;) { const n = b.readUInt32LE(p + 4); if (b.toString('latin1', p, p + 4) === 'EXIF') { t = p + 8 + (b.toString('latin1', p + 8, p + 12) === 'Exif' ? 6 : 0); break; } p += 8 + n + n % 2; } } else if (b[0] === 0x89) { for (let p = 8; p + 12 < b.length;) { if (b.toString('latin1', p + 4, p + 8) === 'eXIf') { t = p + 8; break; } p += 12 + b.readUInt32BE(p); } }
  try {
    if (t === null) return 1; const little = b.toString('latin1', t, t + 2) === 'II'; const u16 = (p) => (little ? b.readUInt16LE(p) : b.readUInt16BE(p)); const u32 = (p) => (little ? b.readUInt32LE(p) : b.readUInt32BE(p)); const dir = t + u32(t + 4);
    for (let i = 0; i < u16(dir); i += 1) if (u16(dir + 2 + i * 12) === 0x112) { const v = u16(dir + 10 + i * 12); return v >= 1 && v <= 8 ? v : 1; }
  } catch { /* a broken note means no note */ } return 1;
}
function turned(image, turn) {
  const { width: w, height: h } = image; const c = createCanvas(turn > 4 ? h : w, turn > 4 ? w : h); const g = c.getContext('2d');
  g.setTransform(...{ 1: [1, 0, 0, 1, 0, 0], 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[turn]); g.drawImage(image, 0, 0); return c;
}

async function picture(folder, original, as) {
  const work = path.join(folder, 'work.png'); const fitted = `scale=w='min(${LONGEST},iw)':h='min(${LONGEST},ih)':force_original_aspect_ratio=decrease:flags=lanczos,format=rgba`; let turns; let note;
  try {
    if (as === 'heic') {
      const heic = openHeic(original); if (heic.w * heic.h > PIXELS) throw new UserError('That picture has too many pixels. Save a smaller copy and add that.', 'too_big'); const stream = path.join(folder, 'tiles.hevc'); fs.writeFileSync(stream, heic.stream); turns = heic.turns;
      try { await ffmpeg(['-v', 'error', '-xerror', ...LOCAL, '-f', 'hevc', '-i', stream, '-vf', `${heic.cols * heic.rows > 1 ? `tile=${heic.cols}x${heic.rows},` : ''}crop=${heic.w}:${heic.h}:0:0:exact=1,${fitted}`, '-frames:v', '1', '-update', '1', work], { timeoutMs: 120000 }); } catch (error) { log.error(error.message); throw new UserError(HEIC_HELP, 'no_heic'); } finally { fs.rmSync(stream, { force: true }); }
    } else {
      const s = (await look(original, as)).streams.find((x) => x.codec_type === 'video'); if (!s?.width) throw new Error('no picture'); if (s.width * s.height > PIXELS) throw new UserError('That picture has too many pixels. Save a smaller copy and add that.', 'too_big');
      turns = [exifTurn(fs.readFileSync(original))]; if (as === 'gif' && Number(s.nb_frames ?? s.duration_ts) > 1) note = 'Only its first picture is used. Save it as MP4 to see it move.';
      await ffmpeg(['-v', 'error', '-noautorotate', ...LOCAL, '-f', as, '-i', original, '-vf', fitted, '-frames:v', '1', '-update', '1', work], { timeoutMs: 120000 });
    }
    let image = await loadImage(work); for (const t of turns) image = turned(image, t);
    const c = image.getContext ? image : turned(image, 1); const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let png = false; for (let i = 3; i < data.length; i += 4) if (data[i] < 250) { png = true; break; }
    fs.writeFileSync(path.join(folder, png ? 'picture.png' : 'picture.jpg'), await (png ? c.encode('png') : c.encode('jpeg', 93))); await small(c, path.join(folder, 'thumb.jpg')); return { w: c.width, h: c.height, ...(png ? { png } : {}), ...(note ? { note } : {}) };
  } catch (error) {
    if (error instanceof UserError || error.code === 'ENOSPC' || /no space/i.test(error.message)) throw error; log.error(error.message); throw new UserError('That picture can\'t be read. Its file may be damaged. Open it on the PC, save it as JPG or PNG, and add that.', 'bad_media');
  } finally { fs.rmSync(work, { force: true }); }
}

/* videos */
// Like ffmpeg() but it says how far it is and can be stopped.
export function film(args, { seconds, onProgress = () => {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(env.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL' }); let err = '';
    child.stdout.setEncoding('utf8').on('data', (t) => { const at = [...t.matchAll(/out_time_us=(\d+)/g)].at(-1); if (at) onProgress(seconds > 0 ? Math.min(0.99, Number(at[1]) / 1e6 / seconds) : null); }); child.stderr.on('data', (c) => { err = (err + c).slice(-4000); });
    child.on('error', (e) => { if (e.code === 'ENOENT') reject(new UserError(FFMPEG_HELP, 'missing_program')); }); child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped (exit ${code}): ${err.trim().slice(-800)}`))));
  });
}
const secondsOf = (info) => { const v = info.streams.find((s) => s.codec_type === 'video'); return Number(v?.duration ?? info.format.duration) || 0; };

async function video(folder, original, as, onProgress, signal) {
  const broken = () => new UserError('That video can\'t be read. Its file may be damaged or not finished. Play it on this PC first, and save it as MP4 if it plays.', 'bad_media'); let info; try { info = await look(original, as); } catch (error) { if (error instanceof UserError) throw error; log.error(error.message); throw broken(); }
  if (info.format.format_name !== CONTAINERS[as]) throw broken(); // the reader we asked for, and no other
  const v = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width); if (!v) throw new UserError('There is only sound in that file, no picture.', 'bad_media');
  const a = info.streams.find((s) => s.codec_type === 'audio' && s.codec_name && !['none', 'unknown'].includes(s.codec_name)); const seconds = Number(info.format.duration) || 0; const target = path.join(folder, 'video.mp4');
  const turn = Number(v.side_data_list?.find((x) => x.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0); const [n, d] = String(v.avg_frame_rate).split('/').map(Number); const square = !v.sample_aspect_ratio || ['1:1', '0:1'].includes(v.sample_aspect_ratio);
  const sound = (used) => (used ? ['-map', `0:${a.index}`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'] : ['-an']); const plain = ['-map_metadata', '-1', '-map_chapters', '-1', '-dn', '-sn', '-movflags', '+faststart', target]; // where a phone filmed it stays out of it too
  const input = [...LOCAL, '-f', as, '-i', original, '-map', `0:${v.index}`]; const make = (args) => film([...input, ...args, ...plain], { seconds, onProgress, signal });
  const hdr = ['arib-std-b67', 'smpte2084'].includes(v.color_transfer) ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : '';
  const again = (tone, withSound) => make(['-vf', `scale=w='trunc(iw*max(1,sar)/2)*2':h=ih,setsar=1,scale=w='min(${LONGEST},iw)':h='min(${LONGEST},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30,${tone}format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '30', ...sound(withSound)]);
  const check = async () => {
    const made = await look(target, 'mov'); const s = made.streams.find((x) => x.codec_type === 'video'); const long = secondsOf(made); if (!s || !(long >= 0.1)) throw broken(); const shot = path.join(folder, 'shot.png');
    try { await ffmpeg(['-v', 'error', ...LOCAL, '-ss', (long / 3).toFixed(3), '-i', target, '-frames:v', '1', '-vf', 'scale=640:640:force_original_aspect_ratio=decrease', '-update', '1', shot], { timeoutMs: 120000 }); await small(await loadImage(shot), path.join(folder, 'thumb.jpg')); } finally { fs.rmSync(shot, { force: true }); }
    return { w: s.width, h: s.height, seconds: long, sound: made.streams.some((x) => x.codec_type === 'audio') };
  };
  // Good as it is: only a clean box around it. Everything else is made again as H.264.
  const good = v.codec_name === 'h264' && ['yuv420p', 'yuvj420p'].includes(v.pix_fmt) && !turn && square && n / d <= 61 && v.width % 2 === 0 && v.height % 2 === 0 && Math.max(v.width, v.height) <= LONGEST && !/^(?:tt|bb|tb|bt)$/.test(v.field_order ?? '');
  const ways = [...(good ? [() => make(['-c:v', 'copy', ...sound(a)])] : []), ...(hdr ? [() => again(hdr, a)] : []), () => again('', a), ...(a ? [() => again('', null)] : [])]; let last;
  for (const [i, way] of ways.entries()) { try { await way(); const about = await check(); return i === ways.length - 1 && a ? { ...about, note: 'Its sound couldn\'t be read, so it has none here.' } : about; } catch (error) { signal?.throwIfAborted(); if (error.code === 'missing_program' || /no space/i.test(error.message)) throw error; last = error; } }
  log.error(last.message); throw last instanceof UserError ? last : broken();
}
