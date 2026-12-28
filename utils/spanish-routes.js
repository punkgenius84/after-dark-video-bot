// The page's side of the Spanish subtitles. index.js checks the key before anything gets here.
import express from 'express';
import { loadSettings, saveSettings } from './config.js';
import { approveSpanish, saveSpanish, viewSpanish, WAYS, whyNoSpanish } from './spanish.js';
import { pcReady } from './spanish-pc.js';
import { geminiWriter } from './writers.js';
import { UserError } from './logger.js';

export function spanishRoutes({ db, jobs }) {
  const r = express.Router(); const at = '/videos/:id/spanish';
  const find = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
  const still = (v) => { if (jobs.current?.video === v.id) throw new UserError(`Still busy with this video: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); return v; };
  r.get(at, (req, res) => { res.json(viewSpanish(find(req.params.id))); });
  r.post('/spanish/way', (req, res) => { const { way } = req.body ?? {}; if (!WAYS.includes(way)) throw new UserError('Pick one of the two, or off.'); if (way === 'gemini' && !geminiWriter()) throw new UserError('Add your free Gemini key in Setup first.', 'no_writer'); const job = way === 'pc' && !pcReady() ? jobs.start('Getting the Spanish translator', ['spanish', 'get']) : null; saveSettings({ spanish: way }); res.status(job ? 202 : 200).json({ ok: true, job }); });
  r.post(`${at}/make`, (req, res) => { const v = still(find(req.params.id)); const no = whyNoSpanish(v); if (no) throw new UserError(no, 'wrong_state'); const { spanish } = loadSettings(); if (spanish === 'off') throw new UserError('Turn Spanish subtitles on first.', 'wrong_state'); if (spanish === 'pc' && !pcReady()) throw new UserError('The Spanish translator isn\'t on this PC yet.', 'wrong_state'); res.status(202).json(jobs.start('Writing the Spanish subtitles', ['spanish', v.id], { title: v.title, video: v.id })); });
  r.post(`${at}/save`, (req, res) => { const v = still(find(req.params.id)); saveSpanish(v, req.body ?? {}); res.json(viewSpanish(v)); });
  r.post(`${at}/approve`, (req, res) => { const v = still(find(req.params.id)); approveSpanish(v, { seen: req.body?.seen, anyway: req.body?.anyway === true }); res.json(viewSpanish(v)); });
  r.post(`${at}/send`, (req, res) => { const v = still(find(req.params.id)); const { made } = viewSpanish(v); const { seen } = req.body ?? {}; if (v.status !== 'uploaded') throw new UserError('This video isn\'t on YouTube yet. The Spanish goes up with it.', 'wrong_state'); if (!made?.approved) throw new UserError('Read the Spanish and approve it first.', 'wrong_state'); if (seen !== made.seen) throw new UserError('The Spanish changed after this page showed it. Reload the page and look again.', 'wrong_state'); res.status(202).json(jobs.start('Sending the Spanish to YouTube', ['spanish', 'send', v.id, `--seen=${seen}`], { title: v.title, video: v.id })); });
  return r;
}
