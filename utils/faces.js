// The optional talking face. Off unless you turn it on. This decides which scenes get
// a face, says what a paid one costs, and never spends without an approved amount.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env, paths, writeJsonFile } from './config.js';
import { probe } from './ffmpeg.js';
import { facePhoto, faceVideo, fileKey } from './my-face.js';
import { HeyGen, PRICES, pickEngine } from './heygen.js';
import { museTalkProblem, runMuseTalk } from './musetalk.js';
import { writeWav } from './wav.js';
import { RATE } from './tts.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('face');
export const FACES = ['off', 'local', 'heygen'];
const LONGEST = 600; // HeyGen takes 10 minutes of sound at most

// Null when it can be used, else what is missing.
export function faceProblem(kind) {
  if (kind === 'local') return museTalkProblem() ?? (faceVideo() || facePhoto() ? null : 'Add your face first: node cli.js my-face "C:\\path\\to\\me.mp4" --mine yes');
  if (kind === 'heygen') return !env.heygenKey ? 'The HeyGen face needs HEYGEN_API_KEY in .env (paid).' : env.heygenAvatar || facePhoto() ? null : 'Add a photo first: node cli.js my-face "C:\\path\\to\\me.jpg" --mine yes   Or set HEYGEN_AVATAR_ID in .env.';
  return null;
}
export function chooseFace(kind = 'off') {
  if (!FACES.includes(kind)) throw new UserError(`The face must be one of: ${FACES.join(', ')}`, 'no_face');
  const problem = faceProblem(kind); if (problem) throw new UserError(problem, 'no_face'); return kind;
}

export const canHoldFace = (scene) => !['compare', 'image', 'clip', 'source', 'chart'].includes(scene.kind);

// The scenes marked [face] in the script. With none marked, the first and the last.
export function faceScenes(script) {
  const marked = script.scenes.map((s, i) => (s.face ? i : -1)).filter((i) => i >= 0); if (marked.length) return marked;
  const able = script.scenes.map((s, i) => (canHoldFace(s) ? i : -1)).filter((i) => i >= 0); return [...new Set([able[0], able.at(-1)])].filter((i) => i !== undefined);
}

export class NeedsSpending extends UserError {
  constructor(quote, allowed) { super(`HeyGen would charge about $${quote.dollars.toFixed(2)} for ${Math.round(quote.seconds)} seconds of talking face${allowed ? `, and you approved $${allowed.toFixed(2)}` : ''}. Nothing new has been spent.`, 'needs_spending'); this.quote = quote; }
}

export class FaceMaker {
  constructor({ heygen, runLocal = runMuseTalk } = {}) { this.heygen = heygen; this.runLocal = runLocal; }

  // Returns { sceneIndex: { file, from } }. "allowed" is the most the owner approved, in dollars.
  async make({ kind, script, timeline, format, allowed = 0, onProgress = () => {} }) {
    if (kind === 'off') return {};
    const cache = path.join(paths.data, 'face-cache', kind); fs.mkdirSync(cache, { recursive: true });
    const jobs = faceScenes(script).map((index) => {
      const spoken = timeline.scenes[index].sentences; const from = spoken[0].start; const to = spoken.at(-1).end; const full = script.scenes[index].kind === 'face';
      return { index, from, seconds: to - from, samples: timeline.audio.slice(Math.round(from * RATE), Math.round(to * RATE)), shape: full ? (format === 'short' ? '9:16' : '16:9') : '1:1', resolution: full ? '1080p' : '720p' };
    });
    if (kind === 'heygen') await this.#paid(jobs, cache, allowed, onProgress); else await this.#free(jobs, cache, onProgress);
    return Object.fromEntries(jobs.map((j) => [j.index, { file: j.file, from: j.from }]));
  }

  #name(job, cache, ...parts) { const key = crypto.createHash('sha256').update([...parts, ''].join('\n')).update(Buffer.from(job.samples.buffer, job.samples.byteOffset, job.samples.byteLength)).digest('hex').slice(0, 24); job.key = key; job.file = path.join(cache, `${key}.mp4`); job.done = fs.existsSync(job.file); }

  // A clip only counts when it opens and is as long as the voice.
  async #accept(job, temp) {
    let seconds = 0; try { const info = await probe(temp); seconds = info.streams.some((s) => s.codec_type === 'video') ? Number(info.format.duration) : 0; } catch { /* says so below */ }
    if (!(Math.abs(seconds - job.seconds) < 1)) { fs.rmSync(temp, { force: true }); throw new UserError(`The talking face came out ${seconds.toFixed(1)} seconds long and the voice is ${job.seconds.toFixed(1)}, so I didn't use it.`, 'face_failed'); }
    fs.renameSync(temp, job.file); job.done = true;
  }

  async #free(jobs, cache, onProgress) {
    const face = faceVideo() ?? facePhoto(); for (const j of jobs) this.#name(j, cache, 'musetalk15', fileKey(face));
    const todo = jobs.filter((j) => !j.done); if (!todo.length) return; onProgress('Making the talking face on this PC', 0);
    const work = todo.map((j) => ({ job: j, wav: `${j.file}.${process.pid}.wav`, target: `${j.file}.${process.pid}.mp4` }));
    try { for (const w of work) writeWav(w.wav, w.job.samples, RATE); await this.runLocal({ face, jobs: work }); for (const w of work) await this.#accept(w.job, w.target); } finally { for (const w of work) { fs.rmSync(w.wav, { force: true }); fs.rmSync(w.target, { force: true }); } }
  }

  async #paid(jobs, cache, allowed, onProgress) {
    const heygen = this.heygen ?? new HeyGen({ key: env.heygenKey }); const avatarId = env.heygenAvatar; const photo = avatarId ? null : facePhoto();
    const tooLong = jobs.find((j) => j.seconds > LONGEST); if (tooLong) throw new UserError('One talking face scene is over 10 minutes and HeyGen takes 10 at most. Split the scene.', 'face_failed');
    const look = avatarId ? await heygen.look(avatarId) : null; const type = look ? look.avatar_type : 'photo'; const engine = pickEngine(type, look?.supported_api_engines, env.heygenEngine);
    for (const j of jobs) this.#name(j, cache, engine, avatarId || fileKey(photo), j.shape, j.resolution);
    const note = (j) => `${j.file}.order.json`; const order = (j) => { try { return JSON.parse(fs.readFileSync(note(j), 'utf8')); } catch { return { attempt: 0 }; } };
    const todo = jobs.filter((j) => !j.done); const fresh = todo.filter((j) => !order(j).videoId);
    const seconds = fresh.reduce((n, j) => n + Math.ceil(j.seconds), 0); const dollars = Math.ceil(seconds / 60 * PRICES[engine][type] * 100 - 1e-9) / 100;
    if (fresh.length && !(allowed + 1e-9 >= dollars)) throw new NeedsSpending({ dollars, seconds, scenes: fresh.length, engine }, allowed);
    let photoId; let n = 0; const tidy = new Set(); const forget = async (ids) => { for (const id of ids) { try { await heygen.forget(id); } catch (error) { log.warn(`HeyGen still has a file I uploaded: ${error.message}`); } } };
    try {
      for (const j of todo) {
        onProgress('HeyGen is making the talking face', n / todo.length); const now = order(j);
        if (!now.videoId) {
          const wav = `${j.file}.${process.pid}.wav`; let audio;
          try { writeWav(wav, j.samples, RATE); audio = await heygen.upload(wav, 'audio/wav'); } finally { fs.rmSync(wav, { force: true }); }
          if (photo && !photoId) photoId = await heygen.upload(photo, 'image/jpeg');
          now.videoId = await heygen.create({ avatarId, photo: photoId, audio, engine, shape: j.shape, resolution: j.resolution, once: `yta-${j.key}-${now.attempt}` });
          now.assets = [audio, photoId].filter(Boolean); writeJsonFile(note(j), { ...now, dollars: Math.ceil(Math.ceil(j.seconds) / 60 * PRICES[engine][type] * 100 - 1e-9) / 100, orderedAt: new Date().toISOString() }); log.info(`Ordered ${Math.ceil(j.seconds)} seconds of talking face from HeyGen (${engine})`);
        }
        const temp = `${j.file}.${process.pid}.mp4`;
        try { const made = await heygen.wait(now.videoId); await heygen.download(made.video_url, temp); await this.#accept(j, temp); } catch (error) { if (error.ended) writeJsonFile(note(j), { attempt: now.attempt + 1 }); if (error.ended) await forget(now.assets ?? []); throw error; } finally { fs.rmSync(temp, { force: true }); }
        (now.assets ?? []).forEach((id) => tidy.add(id)); n += 1;
      }
      // Done with them, so take your photo and voice off HeyGen's servers again.
      await forget(tidy);
    } finally { onProgress('HeyGen is making the talking face', 1); }
  }
}
