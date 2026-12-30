// The thumbnail chooser's side of the page. index.js checks the key before anything gets here.
import express from 'express';
import { canPaint, checkPaintKey } from './ai-picture.js';
import { setEnvLine } from './setup-routes.js';
import { chooseThumbnail, paintThumbnail, thumbnailsOf } from './thumbnail-choices.js';
import { UserError } from './logger.js';

export function thumbnailRoutes({ db, fetchImpl = fetch, painter, writeEnv = setEnvLine }) {
  const r = express.Router(); const need = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
  let line = Promise.resolve(); const inTurn = (work) => { const mine = line.then(work); line = mine.catch(() => {}); return mine; }; // one at a time, so two drawings never write the same file
  r.get('/videos/:id/thumbnail', async (req, res) => { need(req.params.id); res.json(await inTurn(() => thumbnailsOf(need(req.params.id)))); });
  r.post('/videos/:id/thumbnail', async (req, res) => {
    const { words, choice, over, picture, checked } = req.body ?? {}; need(req.params.id); if ([words, picture].some((v) => v !== undefined && v !== null && typeof v !== 'string')) throw new UserError('That isn\'t something I can put on a thumbnail.');
    res.json(await inTurn(() => { const v = need(req.params.id); const { status } = v; return chooseThumbnail(v, { words, choice, over, picture, checked }, () => (need(v.id).status === status ? null : 'This video changed a moment ago. Look at it again.')); }));
  });
  // One at a time for each video. It takes ten seconds or more, so the rest of the page isn't kept waiting for it.
  const painting = new Set();
  r.post('/videos/:id/thumbnail/paint', async (req, res) => {
    const v = need(req.params.id); const { status } = v; if (painting.has(v.id)) throw new UserError('A picture is being made already. Give it a moment.', 'busy'); painting.add(v.id);
    try { res.json(await paintThumbnail(v, { ...(painter ? { painter } : {}), store: (wish) => inTurn(() => chooseThumbnail(need(v.id), wish, () => (need(v.id).status === status ? null : 'This video changed a moment ago. Look at it again.'))) })); } finally { painting.delete(v.id); }
  });
  r.get('/paint', (req, res) => { res.json({ ready: canPaint() }); });
  // Both go in here, are tried once without using up a picture, and never come back out.
  r.post('/paint/key', async (req, res) => { const { account, key } = await checkPaintKey(req.body ?? {}, { fetchImpl }); writeEnv('CLOUDFLARE_ACCOUNT_ID', account); writeEnv('CLOUDFLARE_API_TOKEN', key); res.json({ ready: true }); });
  r.post('/paint/remove', (req, res) => { writeEnv('CLOUDFLARE_ACCOUNT_ID', ''); writeEnv('CLOUDFLARE_API_TOKEN', ''); res.json({ ready: false }); });
  return r;
}
