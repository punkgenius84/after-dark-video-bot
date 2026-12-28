// Everything behind "Your pictures and videos" on the page: files come in as they are and go
// straight to disk, get a thumbnail, and show up in real frames before a video is made.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { loadSettings, paths } from './config.js';
import { isLook } from './looks.js';
import { forgetFrames, frameOf } from './preview.js';
import { parseScript, readScript } from './script-file.js';
import { convert, LIMITS, listMedia, mediaItem, receive, removeMedia, tidyMedia } from './media.js';
import { aboutPlan, checkPlan, placeMedia, planIds, wordsToScript } from './media-plan.js';
import { checkSound } from './sound-choices.js';
import { hideSecrets, Logger, UserError } from './logger.js';

const log = new Logger('media');
const SAMPLE = parseScript('title: Sample\n## Your next video\nThis is how it looks.');
const noFile = () => new UserError('No such file.', 'not_found');

export function mediaRoutes({ jobs, token, limits = LIMITS }) {
  const r = express.Router(); const secret = Buffer.from(token); const arriving = new Map(); const plans = new Map(); const page = path.join(paths.root, 'dashboard'); tidyMedia();
  for (const f of ['media.js', 'media.css']) r.get(`/${f}`, (req, res) => { res.sendFile(path.join(page, f)); });

  const api = express.Router();
  // Checked here too, so these can't end up open if this is ever mounted somewhere else.
  api.use((req, res, next) => { const given = Buffer.from(req.get('X-Agent-Key') ?? ''); if (given.length !== secret.length || !crypto.timingSafeEqual(given, secret)) { res.status(403).json({ error: 'Reload the dashboard page.' }); return; } next(); });
  const about = ({ file, thumb, sha, ...m }) => m;
  api.get('/', (req, res) => { res.json({ items: listMedia().map(about), arriving: [...arriving.entries()].map(([id, { control, ...a }]) => ({ id, ...a })) }); });

  // The answer comes as soon as the file is in. Converting a long video goes on after that.
  api.post('/', async (req, res) => {
    if (req.get('Content-Type') !== 'application/octet-stream') throw new UserError('Send the file as it is.'); const length = Number(req.get('Content-Length') ?? 0); let got;
    try { got = await receive(req.iterator({ destroyOnReturn: false }), { name: req.query.name, length, limits }); } catch (error) { if (req.destroyed && !req.complete) return;
      // The browser only reads the answer once it has sent everything, so take the rest and drop it.
      if (!req.complete) { if (length > 0 && length <= limits.video) { req.resume(); await once(req, 'end').catch(() => {}); } else res.set('Connection', 'close'); } throw error; }
    if (got.same) { res.json({ item: about(got.same), same: true }); return; }
    const id = crypto.randomBytes(8).toString('hex'); const control = new AbortController(); const entry = { name: got.name, kind: got.kind, percent: null, error: null, done: null, control }; arriving.set(id, entry);
    convert(got, (p) => { entry.percent = p === null ? null : Math.round(p * 100); }, control.signal).then((item) => { entry.done = item.id; setTimeout(() => arriving.delete(id), 60000).unref(); }, (error) => { if (error.code === 'stopped') { arriving.delete(id); return; } const known = error instanceof UserError; if (!known) log.error(error.message, error); entry.error = known ? error.message : `That file couldn't be used. ${hideSecrets(error.message).slice(0, 200)}`; });
    res.status(202).json({ arriving: id });
  });
  // Deletes a file, stops one that is still being read, or clears a message about one that failed.
  api.post('/:id/delete', async (req, res) => {
    const { id } = req.params; const entry = arriving.get(id); if (entry && !entry.done) { if (entry.error) arriving.delete(id); else entry.control.abort(); res.json({ ok: true }); return; }
    if (jobs.current?.media?.includes(id)) throw new UserError('The video that is being made now uses that file. Delete it when that is done.', 'busy'); if (!mediaItem(id)) throw noFile(); plans.clear(); await forgetFrames(); removeMedia(id); res.json({ ok: true });
  });

  // Checks a plan and says what it comes to. The key it answers with opens the real frames.
  api.post('/plan', async (req, res) => {
    const { script, format, media } = req.body ?? {}; if (!['wide', 'short'].includes(format)) throw new UserError('Pick a shape first.'); const plan = checkPlan(media); let file = null; let version = 0;
    if (script) { let names = []; try { names = fs.readdirSync(paths.scripts); } catch { /* none */ } if (!names.includes(script) || !script.endsWith('.md')) throw new UserError('That script file isn\'t in the scripts folder.', 'not_found'); file = path.join(paths.scripts, script); version = fs.statSync(file).mtimeMs; }
    const words = plan?.over?.words ? wordsToScript(plan.over.words, plan.over.title || 'No title yet') : null; const base = words ?? (file ? readScript(file) : null); let what = {}; if (base) what = await aboutPlan(base, plan, format); else if (plan?.over) what = { voice: null, video: plan.over.end - plan.over.start };
    if (plan?.over && words) plan.over.title ||= 'No title yet'; let key = null; if (plan) { key = crypto.createHash('sha256').update(JSON.stringify([file, version, plan])).digest('hex').slice(0, 24); plans.delete(key); plans.set(key, { file, plan, words }); if (plans.size > 30) plans.delete(plans.keys().next().value); }
    res.json({ key, ...what });
  });
  r.use('/api/media', express.json({ limit: '100kb' }), api);

  const known = (id) => { const m = mediaItem(id); if (!m) throw noFile(); return m; }; const show = (res, file, type) => res.sendFile(path.basename(file), { root: path.dirname(file), dotfiles: 'allow', headers: { 'Content-Type': type } }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That file isn\'t there.' }); });
  r.get('/media/file/:id/thumb', (req, res) => { show(res, known(req.params.id).thumb, 'image/jpeg'); });
  r.get('/media/file/:id/video', (req, res) => { const m = known(req.params.id); if (m.kind !== 'video') throw noFile(); show(res, m.file, 'video/mp4'); });
  // A frame with your files in it, drawn by the same code as the video.
  r.get('/media/frame/:key/:theme/:format/:scene', async (req, res) => {
    const { key, theme, format } = req.params; const scene = Number(req.params.scene); const p = plans.get(key); if (!p || !isLook(theme) || !['wide', 'short'].includes(format) || !Number.isInteger(scene) || scene < 0 || scene > 500) throw new UserError('That preview is gone. Pick the scene again.', 'not_found');
    const { file, plan, words } = p; for (const id of planIds(plan)) known(id); const alone = !file && !plan.over; // a topic has no scenes yet, so each file shows on a sample
    const place = (base) => { if (alone) return placeMedia(SAMPLE, { items: [{ ...plan.items[Math.min(scene, plan.items.length - 1)], scene: 0 }] }, { format }); return placeMedia(words ?? (file ? base : wordsToScript('Your words show here.', 'Sample')), plan, { format }); };
    res.type('jpeg').send(await frameOf({ file, version: 0, theme, format, scene: alone ? 0 : scene, settings: { ...loadSettings(), ...checkSound({ captions: req.query.captions }) }, own: { key: alone ? `${key}/${scene}` : key, place } }));
  });
  return r;
}
