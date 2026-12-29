// A reaction: a video you bring and your recording, put into one picture. Where each of them goes
// comes from the same sums the page previews with (dashboard/react-layout.js). Everything stays in
// the video's own folder on this PC, and so it can be put together again with you in another place.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import '../dashboard/react-layout.js';
import { ffmpeg } from './ffmpeg.js';
import { film, LOCAL, mediaItem, shownName } from './media.js';
import { writeJsonFile } from './config.js';
import { UserError } from './logger.js';

export const layout = globalThis.reactLayout; const FILE = 'react.json'; const MOST_SPOTS = 40; const MOST_PLAYS = 600; const SOUNDS = ['on', 'low', 'off'];
export const reactOf = (folder) => { try { return JSON.parse(fs.readFileSync(path.join(folder, FILE), 'utf8')); } catch { return null; } };
export const keepReact = (folder, about) => { fs.mkdirSync(folder, { recursive: true }); writeJsonFile(path.join(folder, FILE), about); return about; };
export const mainFile = (folder) => path.join(folder, 'recording', 'main.mp4'); export const mineFile = (folder) => path.join(folder, 'recording', 'video.mp4');
const line = (t, most) => String(t ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

// What the page or a command asks for, checked. Nothing else gets through.
export function checkReact(raw, { format }) {
  if (!raw || typeof raw !== 'object') throw new UserError('Pick the video you react to first.'); if (!['wide', 'short'].includes(format)) throw new UserError('Pick a shape first.'); if ((raw.spots?.length ?? 0) > MOST_SPOTS) throw new UserError(`That is more than ${MOST_SPOTS} moves. Take some off.`); if ((raw.plays?.length ?? 0) > MOST_PLAYS) throw new UserError('That video was stopped and started too many times for one reaction. Make it in two parts.');
  // The credit is never needed: a video of your own has none. So something that is no address, like "mine", is left out and stops nothing.
  const at = String(raw.credit?.url ?? '').trim(); const full = /^[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/.test(at) ? `https://${at}` : at; const url = full.length <= 300 && URL.canParse(full) && /^https?:$/.test(new URL(full).protocol) ? full : '';
  return { spots: layout.cleanSpots(raw.spots, format), plays: Array.isArray(raw.plays) ? raw.plays.slice(0, MOST_PLAYS) : [], sound: SOUNDS.includes(raw.sound) ? raw.sound : 'on', captions: raw.captions === true, credit: { name: line(raw.credit?.name, 120), url: url ? new URL(url).href : '' } };
}
// The video you react to goes into the folder of the reaction. On the same drive that takes no extra room.
export function keepMain(id, folder) {
  const m = mediaItem(id); if (!m) throw new UserError('The video you react to isn\'t on this PC any more. Add it again.', 'no_media'); if (m.kind !== 'video') throw new UserError('Pick a video to react to. That one is a picture.');
  const to = mainFile(folder); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.rmSync(to, { force: true }); try { fs.linkSync(m.file, to); } catch { fs.copyFileSync(m.file, to); } return { id: m.id, name: shownName(m.name), w: m.w, h: m.h, seconds: m.seconds, sound: Boolean(m.sound) };
}

// Round corners, or a circle, and a thin light line around you, so you stand out from the video.
async function edges(b, folder, n) {
  const shape = createCanvas(b.w, b.h); const g = shape.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, b.w, b.h); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, b.w, b.h, b.r); g.fill(); const ring = createCanvas(b.w, b.h); const r = ring.getContext('2d'); const thick = Math.max(3, Math.round(Math.min(b.w, b.h) * 0.012)); r.lineWidth = thick; r.strokeStyle = 'rgba(255,255,255,0.92)'; r.beginPath(); r.roundRect(thick / 2, thick / 2, b.w - thick, b.h - thick, Math.max(0, b.r - thick / 2)); r.stroke();
  const out = [path.join(folder, `mask-${n}.png`), path.join(folder, `ring-${n}.png`)]; fs.writeFileSync(out[0], await shape.encode('png')); fs.writeFileSync(out[1], await ring.encode('png')); return out;
}
const COLORS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
// One piece, in which nothing moves its place. Exactly n frames come out, whatever the two videos do.
function pieceArgs({ p, place, main, mine, about, art, to }) {
  const n = p.to - p.from; const { W, H } = place; const still = !p.on; const from = Math.max(0, Math.min(p.at, about.main.seconds - 0.1)); const input = [...LOCAL, '-ss', from.toFixed(4), '-i', main, ...LOCAL, '-ss', (p.from / 30).toFixed(4), '-i', mine]; const chain = []; const fit = (b, how) => (how === 'cover' ? `scale=${b.w}:${b.h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${b.w}:${b.h}:(in_w-${b.w})/2:(in_h-${b.h})*0.4` : `scale=${b.w}:${b.h}:flags=bicubic`);
  // A stopped video is its one picture, held. A video that runs out holds its last one.
  const enough = `tpad=stop=${n + 5}:stop_mode=clone`; const mineLong = `fps=30:start_time=0,setpts=N/30/TB,${enough}`; const long = still ? `trim=end_frame=1,loop=loop=${n + 5}:size=1,setpts=N/30/TB` : mineLong;
  if (place.main) chain.push(`[0:v]${long},setsar=1${place.fill ? ',split[m][f]' : '[m]'}`); if (place.me) chain.push(`[1:v]${mineLong},setsar=1${!place.main && place.fill ? ',split[y][f]' : '[y]'}`); let now;
  // Whatever stays empty is filled with the same picture, soft and darker.
  if (place.fill) { const [w, h] = [W / 8, H / 8].map((v) => Math.round(v / 2) * 2); chain.push(`[f]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=7,eq=brightness=-0.14:saturation=0.85,scale=${W}:${H}:flags=bilinear,setsar=1,format=yuv420p[b]`); now = '[b]'; }
  const lay = (name, b, how) => { if (!now) { chain.push(`[${name}]${fit(b, how)},setsar=1,format=yuv420p[o${name}]`); now = `[o${name}]`; return; } chain.push(`[${name}]${fit(b, how)},setsar=1[s${name}]`, `${now}[s${name}]overlay=${b.x}:${b.y}:format=yuv420[o${name}]`); now = `[o${name}]`; };
  if (place.main) lay('m', place.main, 'whole');
  if (place.me) { const b = place.me; if (!art) lay('y', b, 'cover'); else { input.push('-loop', '1', '-framerate', '30', ...LOCAL, '-i', art[0], '-loop', '1', '-framerate', '30', ...LOCAL, '-i', art[1]); chain.push(`[y]${fit(b, 'cover')},setsar=1,format=yuva420p[yy]`, '[2:v]format=gray,setsar=1[k]', '[yy][k]alphamerge[cut]', `${now}[cut]overlay=${b.x}:${b.y}:format=yuv420[u]`, `[u][3:v]overlay=${b.x}:${b.y}:format=yuv420[oy]`); now = '[oy]'; } }
  chain.push(`${now}format=yuv420p[out]`); return [...input, '-filter_complex', chain.join(';'), '-map', '[out]', '-an', '-r', '30', '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '60', '-bf', '0', '-video_track_timescale', '15360', ...COLORS, '-map_metadata', '-1', to];
}

const RATE = 48000; const FRAME = 4; // two channels of 16 bits
// The sound of the video you react to, on the clock of your recording: it stops when you stopped the
// video, and it goes down while you talk. Null when it has none, or none of it is heard.
async function soundUnder({ list, main, voice, frames, folder, about }) {
  if (about.sound === 'off' || !about.main.sound) return null; const pcm = path.join(folder, 'main.pcm'); const part = path.join(folder, 'part.pcm'); const out = fs.openSync(pcm, 'w'); const quiet = Buffer.alloc(RATE * FRAME); const bytes = (f) => Math.round(f * RATE / 30) * FRAME; let at = 0; let heard = false; const silence = (upTo) => { while (at < upTo) { const n = Math.min(quiet.length, upTo - at); fs.writeSync(out, quiet, 0, n); at += n; } };
  // Pieces that follow each other without a stop are read in one go, or you would hear the joints.
  const runs = []; for (const p of list) { if (!p.on) continue; const last = runs.at(-1); if (last && last.to === p.from && Math.abs(last.at + (p.from - last.from) / 30 - p.at) < 0.06) last.to = p.to; else runs.push({ ...p }); }
  try {
    for (const r of runs) {
      silence(bytes(r.from)); const seconds = (r.to - r.from) / 30; await ffmpeg(['-v', 'error', ...LOCAL, '-ss', r.at.toFixed(4), '-t', (seconds + 0.2).toFixed(4), '-i', main, '-vn', '-af', `aresample=${RATE}:async=1:first_pts=0,aformat=sample_fmts=s16:channel_layouts=stereo,atrim=0:${seconds.toFixed(4)},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, seconds - 0.03).toFixed(4)}:d=0.03`, '-f', 's16le', part]);
      const from = fs.openSync(part, 'r'); const need = bytes(r.to) - at; let got = 0; const b = Buffer.alloc(1 << 20); try { while (got < need) { const n = fs.readSync(from, b, 0, Math.min(b.length, need - got), null); if (!n) break; fs.writeSync(out, b, 0, n); got += n; heard = true; } } finally { fs.closeSync(from); } at += got; silence(bytes(r.to));
    } silence(bytes(frames));
  } finally { fs.closeSync(out); fs.rmSync(part, { force: true }); }
  if (!heard) { fs.rmSync(pcm, { force: true }); return null; } const done = path.join(folder, 'main.m4a');
  await ffmpeg(['-v', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', pcm, ...LOCAL, '-i', voice, '-filter_complex', `[1:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad[v];[0:a]aformat=sample_fmts=fltp:channel_layouts=stereo[m];[m][v]sidechaincompress=threshold=0.04:ratio=5:attack=40:release=600:makeup=1[o]`, '-map', '[o]', '-t', (frames / 30).toFixed(4), '-c:a', 'aac', '-b:a', '256k', done]); fs.rmSync(pcm, { force: true }); return done;
}

// Puts it all together into recording/merged.mp4. seconds: how long the reaction is.
export async function mergeReact(folder, about, { seconds, voice, onProgress = () => {} }) {
  const [main, mine] = [mainFile(folder), mineFile(folder)]; if (!fs.existsSync(main) || !fs.existsSync(mine)) throw new UserError('The two videos of this reaction aren\'t both in its folder any more. Add them again.', 'not_found'); const work = path.join(folder, 'recording', 'work'); const to = path.join(folder, 'recording', 'merged.mp4'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
  const free = fs.statfsSync(work); const need = seconds * 3.2e6 + 2e8; if (free.bavail * free.bsize < need) throw new UserError(`There isn't enough room on this drive. A reaction this long needs about ${(need / 1e9).toFixed(1)} GB while it is made. Free some space first.`, 'no_space');
  try {
    const plays = layout.cleanPlays(about.plays, about.main.seconds); const list = layout.pieces({ spots: about.spots, plays, seconds: about.main.seconds, length: seconds }); const frames = Math.round(seconds * 30); const art = new Map(); const files = []; let done = 0; onProgress(0);
    for (const [i, p] of list.entries()) {
      const place = layout.place(about.format, about.main, about.me, about.spots[p.spot]); const b = place.me; let pics = null; if (b?.r) { const k = `${b.w}x${b.h}x${b.r}`; if (!art.has(k)) art.set(k, await edges(b, work, art.size)); pics = art.get(k); }
      const file = path.join(work, `${String(i).padStart(4, '0')}.mp4`); await film(pieceArgs({ p, place, main, mine, about, art: pics, to: file }), { seconds: (p.to - p.from) / 30, onProgress: (x) => onProgress((done + (x ?? 0) * (p.to - p.from)) / frames * 0.95) }); files.push(file); done += p.to - p.from; onProgress(done / frames * 0.95);
    }
    const names = path.join(work, 'list.txt'); fs.writeFileSync(names, files.map((f) => `file '${path.basename(f)}'`).join('\n')); const sound = await soundUnder({ list, main, voice, frames, folder: work, about });
    await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', names, ...(sound ? [...LOCAL, '-i', sound] : []), '-map', '0:v', ...(sound ? ['-map', '1:a', '-c:a', 'copy'] : []), '-c:v', 'copy', '-movflags', '+faststart', to]); onProgress(1); return { file: to, sound: Boolean(sound), pieces: list.length };
  } finally { fs.rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); }
}
