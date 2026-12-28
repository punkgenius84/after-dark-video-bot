// Music, effects and captions on the page: the choices, a listen to each song, and your own songs.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { loadSettings, paths, saveSettings } from './config.js';
import { addSong, LIMITS, mySongs, ownSong, removeSong } from './my-music.js';
import { SONGS } from './music.js';
import { soundChoices, soundSettings } from './sound-choices.js';
import { UserError } from './logger.js';

// Twenty seconds of a song. Made in its own process the first time, then kept.
async function songSample(mood) {
  const version = crypto.createHash('sha256').update(fs.readFileSync(path.join(paths.root, 'utils', 'music.js'))).digest('hex').slice(0, 8); const folder = path.join(paths.data, 'song-samples'); const file = path.join(folder, `${mood}-${version}.wav`); if (fs.existsSync(file)) return file;
  fs.mkdirSync(folder, { recursive: true }); const temp = `${file}.${crypto.randomBytes(3).toString('hex')}`; try { await promisify(execFile)(process.execPath, [path.join(paths.root, 'cli.js'), 'song', mood, temp], { windowsHide: true, timeout: 120000 }); fs.renameSync(temp, file); } catch { throw new UserError('That song couldn\'t be played. data/logs/agent.log says why.'); } finally { fs.rmSync(temp, { force: true }); } return file;
}

export function soundRoutes({ jobs, sample = songSample }) {
  const r = express.Router(); let adding = false; const playing = new Map();
  r.get('/', (req, res) => { res.json(soundChoices(loadSettings())); });
  r.post('/defaults', (req, res) => { saveSettings(soundSettings(req.body)); res.json({ ok: true }); });
  r.get('/play/:id', async (req, res) => {
    const { id } = req.params; if (Object.hasOwn(SONGS, id)) { if (!playing.has(id)) playing.set(id, sample(id).finally(() => playing.delete(id))); const file = await playing.get(id); res.type('audio/wav').send(fs.readFileSync(file)); return; }
    const own = ownSong(id); res.sendFile('song.ogg', { root: path.dirname(own.file), dotfiles: 'allow', headers: { 'Content-Type': 'audio/ogg' } });
  });
  // The file goes straight to disk. It is only kept after it turns out to be music.
  r.post('/songs', async (req, res) => {
    const { name, credit, mine } = req.query; if (mine !== 'yes') throw new UserError('Tick the box first. It has to be music you\'re allowed to use in videos that earn money.', 'needs_answer'); if (req.get('Content-Type') !== 'application/octet-stream') throw new UserError('Send the file as it is.'); if (adding) throw new UserError('Still adding your last song. Try again in a moment.', 'busy');
    const most = `That file is over ${Math.round(LIMITS.bytes / 1e6)} MB. That's the most for a song.`; if (Number(req.get('Content-Length') ?? 0) > LIMITS.bytes) { res.set('Connection', 'close'); throw new UserError(most); }
    adding = true; const folder = path.join(paths.data, 'my-music'); const temp = path.join(folder, `new.${crypto.randomBytes(6).toString('hex')}`); fs.mkdirSync(folder, { recursive: true });
    try { let bytes = 0; await pipeline(req, async function* watch(chunks) { for await (const c of chunks) { bytes += c.length; if (bytes > LIMITS.bytes) throw new UserError(most); yield c; } }, fs.createWriteStream(temp)); if (!bytes) throw new UserError('That file is empty.'); const s = await addSong(temp, { name: path.parse(String(name ?? '')).name, credit: String(credit ?? ''), mine: true }); res.json({ id: s.id, name: s.name, seconds: s.seconds }); } finally { adding = false; fs.rmSync(temp, { force: true }); }
  });
  r.post('/songs/:id/delete', (req, res) => { if (jobs.current?.music === `own:${req.params.id}`) throw new UserError('The video that is being made now uses that song. Delete it when that is done.', 'busy'); removeSong(req.params.id); if (loadSettings().music === `own:${req.params.id}`) saveSettings({ music: 'auto' }); res.json({ ok: true, left: mySongs().length }); });
  return r;
}
