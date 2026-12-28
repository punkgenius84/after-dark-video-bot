// The thumbnail chooser's side of the page. index.js checks the key before anything gets here.
import express from 'express';
import { chooseThumbnail, thumbnailsOf } from './thumbnail-choices.js';
import { UserError } from './logger.js';

export function thumbnailRoutes({ db }) {
  const r = express.Router(); const need = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
  let line = Promise.resolve(); const inTurn = (work) => { const mine = line.then(work); line = mine.catch(() => {}); return mine; }; // one at a time, so two drawings never write the same file
  r.get('/videos/:id/thumbnail', async (req, res) => { need(req.params.id); res.json(await inTurn(() => thumbnailsOf(need(req.params.id)))); });
  r.post('/videos/:id/thumbnail', async (req, res) => {
    const { words, choice, over, picture, checked } = req.body ?? {}; need(req.params.id); if ([words, picture].some((v) => v !== undefined && v !== null && typeof v !== 'string')) throw new UserError('That isn\'t something I can put on a thumbnail.');
    res.json(await inTurn(() => { const v = need(req.params.id); const { status } = v; return chooseThumbnail(v, { words, choice, over, picture, checked }, () => (need(v.id).status === status ? null : 'This video changed a moment ago. Look at it again.')); }));
  });
  return r;
}
