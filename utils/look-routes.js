// The page's side of the looks: their moving samples, trying other colors, and keeping yours.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, saveSettings } from './config.js';
import { aboutLook, colorsFrom, LOOK_IDS, lookFor, withColors } from './looks.js';
import { makeSample } from './look-sample.js';
import { UserError } from './logger.js';

const KEEP = 60; // samples in your colors that stay on the disk
const folder = () => path.join(paths.data, 'look-samples'); let turn = Promise.resolve(); const wanted = new Map();
const known = (id) => { if (!LOOK_IDS.includes(id)) throw new UserError('There is no look with that name. Pick one from the list.'); return id; }; const version = () => { try { return JSON.parse(fs.readFileSync(path.join(paths.root, 'package.json'), 'utf8')).version; } catch { return '0'; } };

// One at a time, and the same one asked for twice is drawn once.
export function sampleIn(id, format, colors) {
  const name = `${id}-${format}-${['back', 'main', 'second'].map((k) => colors[k]?.slice(1) ?? 'x').join('-')}-${version()}.mp4`; const file = path.join(folder(), name); if (fs.existsSync(file)) { const now = new Date(); try { fs.utimesSync(file, now, now); } catch { /* it's being read */ } return Promise.resolve(file); } if (wanted.has(name)) return wanted.get(name);
  const work = async () => { fs.mkdirSync(folder(), { recursive: true }); const half = `${file}.${process.pid}.tmp`; try { await makeSample({ theme: lookFor({ theme: id, lookColors: { [id]: colors } }), format, file: half }); fs.renameSync(half, file); } finally { fs.rmSync(half, { force: true }); } tidy(); return file; };
  const mine = turn.then(work); turn = mine.catch(() => {}); wanted.set(name, mine); mine.finally(() => wanted.delete(name)).catch(() => {}); return mine;
}
function tidy() { const list = fs.readdirSync(folder()).filter((f) => f.endsWith('.mp4')).map((f) => { const file = path.join(folder(), f); return { file, at: fs.statSync(file).mtimeMs }; }).sort((a, b) => b.at - a.at); for (const { file } of list.slice(KEEP)) try { fs.rmSync(file, { force: true }); } catch { /* next time */ } }

export function lookFiles() {
  const r = express.Router(); const shipped = path.join(paths.root, 'dashboard', 'looks'); const names = new Set(LOOK_IDS.flatMap((id) => ['wide', 'short'].flatMap((s) => [`${id}-${s}.mp4`, `${id}-${s}.jpg`])));
  const send = (res, root, name) => res.sendFile(name, { root, dotfiles: 'allow', headers: { 'Content-Type': name.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4' } }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That sample isn\'t there.' }); });
  r.get('/looks/:name', (req, res) => { if (!names.has(req.params.name)) throw new UserError('No such file.', 'not_found'); send(res, shipped, req.params.name); });
  r.get('/looks/try/:id/:format/:colors', async (req, res) => { const id = known(req.params.id); const { format } = req.params; if (!['wide', 'short'].includes(format) || !req.params.colors.endsWith('.mp4')) throw new UserError('Pick a look and a shape first.'); const file = await sampleIn(id, format, colorsFrom(req.params.colors.slice(0, -4))); send(res, folder(), path.basename(file)); });
  return r;
}
// Behind the page's key.
export function lookApi() { const r = express.Router(); r.post('/colors', (req, res) => { const { look, colors } = req.body ?? {}; known(look); const { lookColors } = saveSettings({ lookColors: withColors(loadSettings(), look, colors) }); res.json(aboutLook(look, { lookColors })); }); return r; }
