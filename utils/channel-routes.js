// The Channel page's side: read your numbers, and keep or change what the writer is told.
import express from 'express';
import { changeLessons, channelView, forgetNumbers, readNumbers } from './channel.js';
import { channels } from './channels.js';
import { getAuth } from './youtube-auth.js';
import { UserError } from './logger.js';

export function channelRoutes({ db, analytics, now = Date.now, list = channels, auth = getAuth }) {
  const r = express.Router(); const reading = new Map(); forgetNumbers(db, { now: now(), list: list() });
  const why = () => { if (list().length) return null; try { auth(); return null; } catch (error) { if (error instanceof UserError) return { text: error.message, setup: true }; throw error; } };
  const which = (id) => (typeof id === 'string' && list().some((c) => c.id === id) ? id : (list().find((c) => c.main) ?? list()[0])?.id ?? undefined);
  const view = (id, problem = why()) => ({ ...channelView({ db, now: now(), list: list(), id }), reading: reading.has(id), problem: problem && { text: problem.text, setup: problem.setup } });
  r.get('/', (req, res) => { res.json(view(which(req.query.id))); });
  // Two presses share one round of questions.
  r.post('/look', async (req, res) => { const id = which(req.body?.id); const no = why(); if (no) { res.json(view(id, no)); return; } if (!reading.has(id)) reading.set(id, readNumbers({ db, analytics, now: now(), list: list(), id }).finally(() => { reading.delete(id); })); const problem = await reading.get(id); res.json(view(id, problem ?? why())); });
  r.post('/lessons', (req, res) => { const { add, remove, from, to } = req.body ?? {}; if ([add, remove, from, to].some((v) => v !== undefined && typeof v !== 'string') || [add, remove, from].filter((v) => v !== undefined).length !== 1) throw new UserError('Type what you want in your videos.'); res.json({ lessons: changeLessons({ add, remove, from, to }) }); });
  return r;
}
