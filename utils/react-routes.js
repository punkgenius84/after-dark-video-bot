// The page's side of a reaction: what your recording looks like, the two videos to place yourself
// in, and the start. index.js checks the key before anything gets to the api. Nothing here can
// approve, upload or spend.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { UserError } from './logger.js';
import { ffmpeg, probe, run } from './ffmpeg.js';
import { library, LOCAL, mediaItem } from './media.js';
import { env, writeJsonFile } from './config.js';
import { isLook } from './looks.js';
import { aboutRecording, soundKind, takesHome, withoutBars } from './ask/record.js';
import { checkReact, mainFile, mineFile, reactOf } from './react.js';
import { channelArgs } from './made-for.js';

const TAKE = /^[0-9a-f]{16}\.rec$/; const gone = () => new UserError('That file is gone. Reload the page.', 'not_found');
const headOf = (file) => { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(64); const n = fs.readSync(fd, b, 0, 64, 0); fs.closeSync(fd); return soundKind(b.subarray(0, n)); };
const lengthOf = async (file) => Number((await probe(file)).format.duration) || 0;
// What a browser records has no index, so you couldn't jump around in it. The same pictures and sound in a
// clean box can be. Not every phone video plays in a browser: false for those, and the page shows one picture.
async function playable(file, kind) {
  const { stdout } = await run(env.ffprobe, ['-v', 'error', ...LOCAL, '-show_entries', 'stream=codec_type,codec_name,pix_fmt', '-of', 'json', file], { timeoutMs: 60000 }); const v = JSON.parse(stdout).streams.find((s) => s.codec_type === 'video'); const as = v?.codec_name === 'h264' && v.pix_fmt?.startsWith('yuv') && !/10|12/.test(v.pix_fmt) ? 'mp4' : ['vp8', 'vp9'].includes(v?.codec_name) && kind === 'webm' ? 'webm' : null; if (!as) return false;
  try { await ffmpeg(['-v', 'error', ...LOCAL, '-i', file, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', ...(as === 'mp4' ? ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'] : ['-c:a', 'copy', '-cues_to_front', '1']), '-f', as, `${file}.play`], { timeoutMs: 600000 }); return true; } catch { fs.rmSync(`${file}.play`, { force: true }); return false; }
}

export function reactParts({ db, jobs }) {
  const api = express.Router(); const files = express.Router(); const take = (name) => { const file = path.join(takesHome(), String(name)); if (!TAKE.test(name ?? '') || !fs.existsSync(file)) throw new UserError('That recording isn\'t here any more. Record it again, or pick the file again.', 'not_found'); return file; };
  // One picture of it and its real size. A phone linked as a camera sends black bars, and those go, so the page has to know.
  const known = new Map(); const about = async (name) => {
    const file = take(name); if (known.has(name)) return known.get(name); const { kind, video, seconds } = await aboutRecording(file); if (!video) throw new UserError('There is only sound in that file. A reaction needs a video of you.', 'bad_media'); const shot = `${file}.png`; const picture = `${file}.jpg`;
    try { await ffmpeg(['-v', 'error', ...LOCAL, '-ss', String(Math.min(2, (seconds || 1) / 3)), '-i', file, '-frames:v', '1', '-vf', 'scale=trunc(iw*max(1\\,sar)/2)*2:ih,setsar=1', '-update', '1', shot], { timeoutMs: 60000 }); if (!fs.existsSync(shot)) await ffmpeg(['-v', 'error', ...LOCAL, '-i', file, '-frames:v', '1', '-update', '1', shot], { timeoutMs: 60000 }); const { width: w, height: h } = await loadImage(shot); await ffmpeg(['-v', 'error', '-i', shot, '-vf', 'scale=640:-2', '-q:v', '4', '-update', '1', picture]); const play = await playable(file, kind); const crop = await withoutBars(file, { w, h, seconds: seconds || 10, kind }).catch(() => null); const out = { w, h, crop, play, seconds: (play ? await lengthOf(`${file}.play`) : seconds) || seconds }; if (out.seconds && out.seconds < 4) throw new UserError('That recording is shorter than 4 seconds. Talk a little longer.', 'nothing_said'); known.set(name, out); return out; } catch (error) { if (error instanceof UserError) throw error; throw new UserError('That recording can\'t be read. Play it on this PC first, and save it as MP4 if it plays.', 'bad_media'); } finally { fs.rmSync(shot, { force: true }); }
  };
  api.get('/react/take/:name', async (req, res) => { res.json(await about(req.params.name)); });
  api.post('/react', (req, res) => {
    const { take: name, main, again, title, format, theme, channel, react } = req.body ?? {}; if (theme && !isLook(theme)) throw new UserError('Pick a look first.'); const want = checkReact(react, { format }); const called = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 100); let shown = called;
    if (again) { const v = db.video(String(again)); if (!v || !reactOf(v.folder)) throw new UserError('That reaction is gone.', 'not_found'); shown ||= v.title; } else { take(name); const m = mediaItem(main); if (m?.kind !== 'video') throw new UserError('Pick the video you react to first.'); }
    // The plan travels to the run as a small file of ours, because a command can only be so long.
    const file = path.join(library(), 'plans', `react-${crypto.randomBytes(8).toString('hex')}.json`); writeJsonFile(file, { ...(again ? { again: String(again) } : { take: name, main }), title: called, format, theme, react: want }); res.status(202).json(jobs.start('Making a video', ['react', file, ...channelArgs(channel)], { title: shown || 'Your reaction', talk: true, react: true, media: again ? [] : [main], format }));
  });
  const show = (res, file, type) => { if (!fs.existsSync(file)) throw gone(); res.sendFile(path.basename(file), { root: path.dirname(file), dotfiles: 'allow', headers: { 'Content-Type': type } }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That file isn\'t there.' }); }); };
  files.get('/react/take/:name', (req, res) => { show(res, `${take(req.params.name)}.jpg`, 'image/jpeg'); });
  files.get('/react/take/:name/video', (req, res) => { const f = `${take(req.params.name)}.play`; if (!fs.existsSync(f)) throw gone(); show(res, f, headOf(f) === 'webm' ? 'video/webm' : 'video/mp4'); });
  files.get('/react/video/:id/:which', (req, res) => { const v = db.video(req.params.id); const file = { main: mainFile, mine: mineFile }[req.params.which]; if (!v || !file || !reactOf(v.folder)) throw gone(); show(res, file(v.folder), 'video/mp4'); });
  return { api, files };
}
