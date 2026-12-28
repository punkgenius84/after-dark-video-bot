// The page's side of real footage: the free keys, the clips of a script or of a finished
// video, and swapping them. The key check of index.js comes before footageApi. footageFiles
// only shows pictures and clips that the page was told about.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env, loadSettings, paths, saveSettings } from './config.js';
import { THEMES } from './draw.js';
import { UserError } from './logger.js';
import { checkPlan, placeMedia } from './media-plan.js';
import { forgetFrames, frameOf } from './preview.js';
import { readScript } from './script-file.js';
import { setEnvLine } from './setup-routes.js';
import { canSee } from './footage-eyes.js';
import { clipId, clipOf } from './footage-clips.js';
import { HOME, SITES, ready, search } from './footage-sources.js';
import { choose, currentPlan, loadPlan, moreFor, previewFootage, savePlan, setMode, showPlan, thumbOf, tidyFootage } from './footage.js';

const KEYS = { pexels: 'PEXELS_API_KEY', pixabay: 'PIXABAY_API_KEY' };

// A script in the scripts folder, or the one kept with a finished video.
function target(db, { script, video, format }) {
  if (video !== undefined) { const v = db.video(String(video)); if (!v) throw new UserError('That video is gone.', 'not_found'); const file = path.join(v.folder, 'script.md'); if (!fs.existsSync(file) || !v.details?.format) throw new UserError('The script of that video is gone, so its clips can\'t be changed.', 'not_found'); return { file, format: v.details.format, video: v }; }
  let names = []; try { names = fs.readdirSync(paths.scripts); } catch { /* none */ } if (typeof script !== 'string' || !script.endsWith('.md') || !names.includes(script)) throw new UserError('Pick a script first.', 'not_found'); if (!['wide', 'short'].includes(format)) throw new UserError('Pick a shape first.'); return { file: path.join(paths.scripts, script), format };
}
// The words of a kept script can hold [image] lines whose files are gone. They only matter for the drawing.
const read = (t) => readScript(t.file);

export function footageApi({ db, jobs, plans, pictures, writeEnv = setEnvLine, how = {} }) {
  const r = express.Router(); tidyFootage(); let line = Promise.resolve(); const inTurn = (work) => { const mine = line.then(work); line = mine.catch(() => {}); return mine; }; // two changes at once would lose one
  const idle = () => { if (jobs.current && ['Finding footage', 'Making a video'].includes(jobs.current.kind)) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); };
  const answer = (t, script, plan, media, more = {}) => {
    if (!plan) return { plan: null, key: null, ...more }; const own = t.video ? null : checkPlan(media); for (const c of Object.values(plan.clips)) { pictures.delete(clipId(c.key)); pictures.set(clipId(c.key), c); } while (pictures.size > 3000) pictures.delete(pictures.keys().next().value);
    const { mtimeMs: version } = fs.statSync(t.file); const key = crypto.createHash('sha256').update(JSON.stringify([t.file, version, t.format, own, plan.modes, plan.shots.map((s) => [s.pick, s.none])])).digest('hex').slice(0, 24); plans.delete(key); plans.set(key, { file: t.file, version, format: t.format, plan, own }); if (plans.size > 20) plans.delete(plans.keys().next().value); return { plan: showPlan(plan, script), key, ...more };
  };
  r.get('/', (req, res) => { const s = loadSettings(); res.json({ on: s.footage !== 'off', ai: s.footageAi === true, eyes: canSee(), sites: Object.keys(SITES).map((id) => ({ id, name: SITES[id], home: HOME[id], needsKey: Boolean(KEYS[id]), ready: ready(id) })) }); });
  r.post('/ai', (req, res) => { if (typeof req.body?.on !== 'boolean') throw new UserError('Say on or off.'); saveSettings({ footageAi: req.body.on }); res.json({ ok: true }); });
  // The key goes in here, is tried once, and never comes back out.
  r.post('/key', async (req, res) => {
    const { site, key } = req.body ?? {}; if (!Object.hasOwn(KEYS, site ?? '')) throw new UserError('That isn\'t a site that needs a key.'); const value = String(key ?? '').trim(); if (!/^[\w-]{20,120}$/.test(value)) throw new UserError(`That doesn't look like a whole key. Copy it again from ${SITES[site]}'s page.`); const before = env[`${site}Key`]; process.env[KEYS[site]] = value;
    // A question it wasn't asked today, or an answer from yesterday's key would do.
    try { await search(site, `ocean ${crypto.randomInt(1e6)}`, how); } catch (error) { process.env[KEYS[site]] = before; throw new UserError(error.code === 'bad_key' ? `${SITES[site]} didn't accept that key, so it wasn't saved. Copy it again.` : `${SITES[site]} couldn't be asked (${error.message}), so the key wasn't saved. Try again in a moment.`); } writeEnv(KEYS[site], value); res.json({ ok: true });
  });
  r.post('/plan', (req, res) => { const t = target(db, req.body ?? {}); const script = read(t); res.json(answer(t, script, currentPlan(script, t.format, loadPlan(t.file, t.format)), req.body.media)); });
  r.post('/find', (req, res) => { const t = target(db, req.body ?? {}); read(t); res.status(202).json(jobs.start('Finding footage', ['footage', `--script=${t.file}`, `--format=${t.format}`, ...(req.body.again === true ? ['--again'] : [])], { title: t.video?.title ?? null })); });
  const change = (work) => async (req, res) => { idle(); const body = req.body ?? {}; const t = target(db, body); res.json(await inTurn(async () => { await forgetFrames(); const script = read(t); let plan = currentPlan(script, t.format, loadPlan(t.file, t.format)); if (!plan) throw new UserError('Press Find footage first.', 'not_found'); const more = await work(plan, script, body); plan = savePlan(t.file, t.format, currentPlan(script, t.format, plan)); return answer(t, script, plan, body.media, more); })); };
  r.post('/choose', change(async (plan, script, b) => { await choose(plan, b.shot, b, how); }));
  r.post('/more', change((plan, script, b) => moreFor(plan, script, b.shot, b.words, { page: Number.isInteger(b.page) && b.page > 0 && b.page < 20 ? b.page : 1, ...how })));
  r.post('/mode', change(async (plan, script, b) => { setMode(plan, b.scene, b.mode); }));
  // A finished video again, with the clips as they are now. It becomes a new draft, and the old one stays.
  r.post('/remake', (req, res) => {
    const t = target(db, { video: req.body?.video }); const d = t.video.details; const media = path.join(t.video.folder, 'media.json'); const voice = d.voice === 'your own' ? 'mine' : d.voice; res.status(202).json(jobs.start('Making a video', ['make', `--script=${t.file}`, `--format=${t.format}`, `--theme=${d.theme}`, `--face=${d.face ?? 'off'}`, '--footage=on', ...(voice ? [`--voice=${voice}`] : []), ...(fs.existsSync(media) ? [`--media=${media}`] : [])], { title: t.video.title, face: d.face ?? null, format: t.format }));
  });
  return r;
}

export function footageFiles({ plans, pictures, how = {} }) {
  const r = express.Router(); const gone = () => new UserError('No such file.', 'not_found'); const id = (req) => { if (!/^[a-f0-9]{16}$/.test(req.params.id)) throw gone(); return req.params.id; };
  r.get('/picture/:id', async (req, res) => { const mine = clipOf(id(req)); if (mine) { res.type('jpeg').send(fs.readFileSync(mine.thumb)); return; } const c = pictures.get(id(req)); if (!c?.thumb) throw gone(); let b; try { b = await thumbOf(c, how); } catch { throw gone(); } res.type(b[0] === 0xff ? 'jpeg' : b[0] === 0x89 ? 'png' : 'webp').send(b); });
  r.get('/clip/:id', (req, res) => { const c = clipOf(id(req)); if (!c) throw gone(); res.sendFile(path.basename(c.file), { root: path.dirname(c.file), dotfiles: 'allow', headers: { 'Content-Type': 'video/mp4' } }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That file isn\'t there.' }); }); });
  r.get('/frame/:key/:theme/:scene', async (req, res) => {
    const { key, theme } = req.params; const scene = Number(req.params.scene); const p = plans.get(key); if (!p || !Object.hasOwn(THEMES, theme) || !Number.isInteger(scene) || scene < 0 || scene > 500) throw new UserError('That preview is gone. Pick the scene again.', 'not_found');
    const place = (base) => previewFootage(p.own ? placeMedia(base, p.own, { format: p.format }) : base, p.plan); res.type('jpeg').send(await frameOf({ file: p.file, version: p.version, theme, format: p.format, scene, settings: loadSettings(), own: { key: `footage ${key}`, place } }));
  });
  return r;
}
