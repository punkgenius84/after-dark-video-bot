// Your own songs. A file is checked by what is in it, turned into one plain format and kept on
// this PC. Its name is only ever text.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths, writeJsonFile } from './config.js';
import { ffmpeg, probe } from './ffmpeg.js';
import { UserError } from './logger.js';

export const LIMITS = { bytes: 150e6, shortest: 8, longest: 3 * 3600, songs: 100 };
const folder = () => path.join(paths.data, 'my-music');
const line = (t, n) => String(t ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// The reader is named, so ffmpeg never guesses, and never follows a playlist to somewhere else.
export function kindOf(head) {
  const t = (a, z) => head.toString('latin1', a, z); if (t(0, 4) === 'RIFF' && t(8, 12) === 'WAVE') return 'wav'; if (t(0, 4) === 'fLaC') return 'flac'; if (t(0, 4) === 'OggS') return 'ogg'; if (t(4, 8) === 'ftyp') return 'mov'; if (t(0, 3) === 'ID3') return 'mp3';
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return (head[1] & 0x06) === 0 ? 'aac' : 'mp3'; return null;
}
const about = (id) => { try { const m = JSON.parse(fs.readFileSync(path.join(folder(), id, 'about.json'), 'utf8')); const file = path.join(folder(), id, 'song.ogg'); return fs.existsSync(file) ? { ...m, id, file } : null; } catch { return null; } };
export function mySongs() { let list = []; try { list = fs.readdirSync(folder()); } catch { /* none yet */ } return list.filter((d) => /^[a-f0-9]{16}$/.test(d)).map(about).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)); }
export function ownSong(id) { const s = /^[a-f0-9]{16}$/.test(id) ? about(id) : null; if (!s) throw new UserError('That song isn\'t on this PC any more. Pick another one, or add it again.', 'no_media'); return s; }

export async function addSong(file, { name, credit = '', mine } = {}) {
  if (mine !== true) throw new UserError('Tick the box first. It has to be music you\'re allowed to use in videos that earn money.', 'needs_answer');
  let size; try { ({ size } = fs.statSync(file)); } catch { throw new UserError('That music file isn\'t there.', 'not_found'); } if (size > LIMITS.bytes) throw new UserError(`That file is ${Math.round(size / 1e6)} MB. ${Math.round(LIMITS.bytes / 1e6)} MB is the most for a song.`); if (mySongs().length >= LIMITS.songs) throw new UserError(`You have ${LIMITS.songs} songs here. Delete one first.`);
  const f = fs.openSync(file, 'r'); const head = Buffer.alloc(16); fs.readSync(f, head, 0, 16, 0); fs.closeSync(f); const kind = kindOf(head); if (!kind) throw new UserError('That isn\'t a music file I can read. Use .mp3, .wav, .m4a, .flac or .ogg.');
  const hash = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file)) hash.update(c); const id = hash.digest('hex').slice(0, 16); const home = path.join(folder(), id); const temp = path.join(folder(), `${id}.${process.pid}.ogg`); fs.mkdirSync(folder(), { recursive: true });
  try {
    try { await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', kind, '-i', file, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-t', String(LIMITS.longest), '-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '160k', '-f', 'ogg', temp], { timeoutMs: 600000 }); } catch (error) { if (error.code === 'missing_program') throw error; throw new UserError('That file has no music I can read. It may be damaged. Try saving it as .mp3 or .wav.'); }
    const seconds = Number((await probe(temp)).format.duration); if (!(seconds >= LIMITS.shortest)) throw new UserError(`That song is only ${Math.max(0, seconds || 0).toFixed(0)} seconds long. It needs at least ${LIMITS.shortest}.`);
    fs.mkdirSync(home, { recursive: true }); fs.renameSync(temp, path.join(home, 'song.ogg')); writeJsonFile(path.join(home, 'about.json'), { name: line(name, 80) || 'My song', credit: line(credit, 300), seconds, allowed: true, addedAt: new Date().toISOString() }); return about(id);
  } finally { fs.rmSync(temp, { force: true }); }
}
export function removeSong(id) { ownSong(id); fs.rmSync(path.join(folder(), id), { recursive: true, force: true, maxRetries: 3 }); }
