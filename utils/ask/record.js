// A recording of you coming in, voice or video, and the video of you with the requests cut out.
// It all stays in the video's own folder on this PC.
import fs from 'node:fs';
import path from 'node:path';
import { env, paths, writeJsonFile } from '../config.js';
import { ffmpeg, run } from '../ffmpeg.js';
import { LOCAL, addMediaFile } from '../media.js';
import { readWav, writeWav } from '../wav.js';
import { RATE } from '../tts.js';
import { UserError } from '../logger.js';

export const LONGEST = 45 * 60; const LEAST = 4;
const KINDS = { wav: 'wav', mp3: 'mp3', flac: 'flac', ogg: 'ogg', mp4: 'mov,mp4,m4a,3gp,3g2,mj2', webm: 'matroska,webm', aac: 'aac' };
// The first bytes say what it is. ffmpeg then opens it as that and as nothing else.
export function soundKind(b) {
  const at = (i, t) => b.toString('latin1', i, i + t.length) === t; if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav'; if (at(0, 'fLaC')) return 'flac'; if (at(0, 'OggS')) return 'ogg'; if (at(4, 'ftyp') || ['moov', 'mdat', 'wide', 'free', 'skip'].some((t) => at(4, t))) return 'mp4'; if (b.length > 3 && b.readUInt32BE(0) === 0x1a45dfa3) return 'webm'; if (at(0, 'ID3')) return 'mp3'; if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac'; if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'mp3'; return null;
}
const REFUSED = 'That isn\'t a recording I can read. A voice recording can be MP3, M4A, WAV, OGG or FLAC, and a video MP4, MOV or WebM.';
export async function aboutRecording(file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new UserError(`There is no file at ${file}`, 'not_found'); const fd = fs.openSync(file, 'r'); const head = Buffer.alloc(64); const n = fs.readSync(fd, head, 0, 64, 0); fs.closeSync(fd); const kind = soundKind(head.subarray(0, n)); if (!kind) throw new UserError(REFUSED, 'bad_media'); let info;
  try { const { stdout } = await run(env.ffprobe, ['-v', 'error', ...LOCAL, '-format_whitelist', KINDS[kind], '-print_format', 'json', '-show_format', '-show_streams', file], { timeoutMs: 120000 }); info = JSON.parse(stdout); } catch (error) { if (error instanceof UserError) throw error; throw new UserError('That recording can\'t be read. Play it on this PC first, and save it again if it plays.', 'bad_media'); }
  if (!info.streams.some((s) => s.codec_type === 'audio')) throw new UserError('There is no sound in that file, so there is nothing to listen to.', 'bad_media'); const seconds = Number(info.format.duration) || 0; if (seconds > LONGEST) throw new UserError(`That recording is ${Math.round(seconds / 60)} minutes long. ${LONGEST / 60} minutes at most, so cut it in parts first.`, 'too_long');
  return { kind, video: info.streams.some((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width && kind !== 'mp3'), seconds };
}
// The sound the way the rest of the bot wants it, from the first moment of the file, so it stays with the picture. A quiet recording is turned up, evenly.
export async function soundOf(file, kind, to) {
  await ffmpeg(['-v', 'error', ...LOCAL, '-format_whitelist', KINDS[kind], '-i', file, '-map', '0:a:0', '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(RATE), '-t', String(LONGEST + 1), '-c:a', 'pcm_s16le', '-f', 'wav', '-bitexact', to]); const { samples } = readWav(to); if (samples.length < RATE * LEAST) throw new UserError('That recording is shorter than 4 seconds.', 'nothing_said');
  let top = 0; for (const v of samples) top = Math.max(top, Math.abs(v)); if (top < 60) throw new UserError('That recording is silent. Check that the right microphone is picked, and record it again.', 'nothing_said'); if (top < 9000) { const up = Math.min(30, 22000 / top); for (let i = 0; i < samples.length; i += 1) samples[i] = Math.round(samples[i] * up); writeWav(to, samples, RATE); } return samples;
}
const at = (folder, name) => path.join(folder, 'recording', name);
export const talkSound = (folder) => { try { return readWav(at(folder, 'voice.wav')).samples; } catch { throw new UserError('The recording of this video isn\'t in its folder any more, so it can\'t be made again.', 'not_found'); } };
export const talkWords = (folder) => { try { return JSON.parse(fs.readFileSync(at(folder, 'words.json'), 'utf8')); } catch { return null; } };
export const talkVideo = (folder) => (fs.existsSync(at(folder, 'video.mp4')) ? at(folder, 'video.mp4') : null);

// Takes the recording into the video's folder. A video goes the way of all your videos, so it plays anywhere after.
export async function bringIn(file, folder, onProgress = () => {}) {
  const about = await aboutRecording(file); fs.mkdirSync(path.join(folder, 'recording'), { recursive: true }); let size = {}; let from = file; let { kind } = about;
  if (about.video) { const item = await addMediaFile(file, (p) => onProgress(p ?? 0)); if (!item.sound) throw new UserError('The sound of that video couldn\'t be read. Save it as MP4 and try again.', 'bad_media'); const to = at(folder, 'video.mp4'); fs.rmSync(to, { force: true }); try { fs.linkSync(item.file, to); } catch { fs.copyFileSync(item.file, to); } size = { w: item.w, h: item.h }; from = to; kind = 'mp4'; }
  const samples = await soundOf(from, kind, at(folder, 'voice.wav')); return { samples, video: about.video, seconds: samples.length / RATE, ...size };
}
export const keepWords = (folder, heard) => writeJsonFile(at(folder, 'words.json'), heard);

// The video of you without the pieces that were cut. After every second cut the picture is a
// touch closer, so a cut looks meant. fps is 30 and the pieces start on whole frames.
export const CLOSER = 1.07;
export async function cutVideo(file, pieces, to, { w, h, onProgress = () => {} }) {
  const s = Math.min(1, 1920 / Math.max(w, h)); const [W, H] = [w, h].map((v) => Math.round(v * s / 2) * 2); const frames = pieces.map((p) => [Math.round(p.from * 30), Math.round(p.to * 30) - 1]); let k = 0; const near = []; frames.forEach(([a, z], i) => { const n = z - a + 1; if (i % 2) near.push([k, k + n - 1]); k += n; });
  const zoom = near.length ? `,scale=w='trunc(${W}*if(${near.map(([a, z]) => `between(n,${a},${z})`).join('+')},${CLOSER},1)/2)*2':h='trunc(${H}*if(${near.map(([a, z]) => `between(n,${a},${z})`).join('+')},${CLOSER},1)/2)*2':eval=frame:flags=bicubic,crop=${W}:${H}:(in_w-${W})/2:(in_h-${H})*0.3` : '';
  const picture = `fps=30:start_time=0,select='${frames.map(([a, z]) => `between(n,${a},${z})`).join('+')}',setpts=N/30/TB,scale=${W}:${H}:flags=bicubic,setsar=1${zoom},format=yuv420p`; onProgress(0); // 40 requests at most, so it always fits on the command line
  await ffmpeg(['-v', 'error', ...LOCAL, '-i', file, '-an', '-sn', '-dn', '-vf', picture, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '60', '-map_metadata', '-1', '-movflags', '+faststart', to]); return { w: W, h: H };
}
export const takesHome = () => path.join(paths.data, 'talk');
// What the page sent and nobody used. Gone after a day.
export function tidyTakes(now = Date.now()) { try { for (const f of fs.readdirSync(takesHome())) { const p = path.join(takesHome(), f); if (now - fs.statSync(p).mtimeMs > 864e5) fs.rmSync(p, { force: true }); } } catch { /* there are none */ } }
