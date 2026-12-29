// "Send it to other places" on a Short's page, and its part of Setup. The Buffer key goes in and
// never comes back out. index.js checks the page's key before anything gets here.
import express from 'express';
import { execFile } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { loadSettings, saveSettings } from './config.js';
import { hasKey, listAccounts, readKey } from './buffer.js';
import { markOf, PLACES, placeOf, whyNotShare } from './share.js';
import { setEnvLine } from './setup-routes.js';
import { UserError } from './logger.js';

// The folder of a video, with the file picked, so it can be dragged into a page. The path is ours and goes as an argument.
function showFile(file) { const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [`/select,"${file}"`]] : process.platform === 'darwin' ? ['open', ['-R', file]] : ['xdg-open', [path.dirname(file)]]; return new Promise((ok) => { execFile(cmd, args, { windowsVerbatimArguments: true }, () => ok()); setTimeout(ok, 1500); }); } // Explorer answers 1 also when it worked

export function shareRoutes({ db, sharer, writeEnv = setEnvLine, openFile = showFile }) {
  const r = express.Router(); const find = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; }; const on = () => hasKey() && loadSettings().shareOn === true;
  const names = (list) => list.map((a) => ({ id: a.id, name: a.name, service: a.service, place: placeOf(a.service)?.name ?? null, off: a.off }));
  const setup = async (fresh) => { let accounts = []; let problem = null; if (fresh ? hasKey() : on()) try { accounts = names(await sharer.list({ fresh })); } catch (error) { if (!(error instanceof UserError)) throw error; problem = error.message; } return { saved: hasKey(), on: on(), accounts, problem }; };
  r.get('/share', async (req, res) => { res.json(await setup(req.query.fresh === '1')); });
  r.post('/share/key', async (req, res) => { const key = readKey(req.body?.key); await listAccounts({ key, fetchImpl: sharer.fetchImpl }); /* says so when it doesn't work, and then nothing is saved */ writeEnv('BUFFER_API_KEY', key); process.env.BUFFER_API_KEY = key; sharer.forget(); saveSettings({ shareOn: true }); res.json(await setup(true)); });
  r.post('/share/switch', async (req, res) => { if (typeof req.body?.on !== 'boolean') throw new UserError('Say on or off.'); if (req.body.on && !hasKey()) throw new UserError('Add your Buffer key first.', 'no_key'); saveSettings({ shareOn: req.body.on }); res.json(await setup()); });
  r.post('/share/remove', async (req, res) => { if (sharer.busy()) throw new UserError('Something is on its way right now. Wait until that is done.', 'busy'); saveSettings({ shareOn: false }); writeEnv('BUFFER_API_KEY', ''); process.env.BUFFER_API_KEY = ''; sharer.forget(); res.json(await setup()); });

  const show = async (v) => { const no = whyNotShare(v); const rows = sharer.now(v.id).map(({ id, service, account, name, state, note, link, at }) => ({ id, service, place: placeOf(service)?.name ?? service, account, name, state, note, link, at })); return { no, on: on(), file: no ? null : await markOf(v), seconds: v.details?.seconds ?? null, rows, percent: sharer.percent, places: Object.entries(PLACES).map(([id, p]) => ({ id, name: p.name, letters: p.letters })), review: Boolean(v.facts?.needsReview && !v.approval?.factsReviewed), ai: v.approval?.realisticAi ?? null }; };
  r.get('/videos/:id/share', async (req, res) => { res.json(await show(find(req.params.id))); });
  r.post('/videos/:id/share', async (req, res) => { const v = find(req.params.id); const { to, ai, file, factsReviewed } = req.body ?? {}; await sharer.send(v, { to, ai, file, factsReviewed }); res.status(202).json(await show(v)); });
  r.post('/videos/:id/share/count', (req, res) => { const p = placeOf(req.body?.service); if (!p) throw new UserError('Pick a place from the list.'); res.json({ letters: p.count(String(req.body.words ?? '').slice(0, 20000)), most: p.letters }); });
  r.post('/videos/:id/share/hand', async (req, res) => { const v = find(req.params.id); const no = whyNotShare(v); if (no) throw new UserError(no, 'wrong_state'); sharer.byHand(v, req.body?.service, req.body?.on === true); res.json(await show(v)); });
  r.post('/videos/:id/share/file', async (req, res) => { const v = find(req.params.id); const file = path.join(v.folder, 'video.mp4'); if (!fs.existsSync(file)) throw new UserError('The file of this video is gone.', 'not_found'); await openFile(file); res.json({ ok: true }); });
  r.post('/videos/:id/share/:row/:what', async (req, res) => { const v = find(req.params.id); const row = sharer.row(Number(req.params.row)); if (!row || row.video !== v.id) throw new UserError('That one is gone from the list. Reload the page.', 'not_found'); if (req.params.what === 'settle') { if (typeof req.body?.there !== 'boolean') throw new UserError('Look there first, then say if it is there.'); sharer.settle(row.id, req.body.there); } else if (req.params.what === 'clear') sharer.clear(row.id); else if (req.params.what === 'look') await sharer.look(row.id); else throw new UserError('Not found', 'not_found'); res.json(await show(v)); });
  return r;
}
