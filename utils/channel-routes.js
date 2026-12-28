// The Channel page's side: read your numbers, and keep or change what the writer is told.
import express from 'express';
import { changeLessons, channelView, forgetNumbers, readNumbers } from './channel.js';
import { getAuth, whoIsIn } from './youtube-auth.js';
import { UserError } from './logger.js';

export function channelRoutes({ db, analytics, now = Date.now, who = whoIsIn, auth = getAuth }) {
  const r = express.Router(); let reading = null; forgetNumbers(db, { now: now(), who: who() });
  const why = () => { if (who()) return null; try { auth(); return null; } catch (error) { if (error instanceof UserError) return { text: error.message, setup: true }; throw error; } };
  const view = (problem = why()) => ({ ...channelView({ db, now: now(), who: who() }), reading: Boolean(reading), problem: problem && { text: problem.text, setup: problem.setup } });
  r.get('/', (req, res) => { res.json(view()); });
  // Two presses share one round of questions.
  r.post('/look', async (req, res) => { const no = why(); if (no) { res.json(view(no)); return; } reading ??= readNumbers({ db, analytics, now: now(), who: who() }).finally(() => { reading = null; }); const problem = await reading; res.json(view(problem ?? why())); });
  r.post('/lessons', (req, res) => { const { add, remove, from, to } = req.body ?? {}; if ([add, remove, from, to].some((v) => v !== undefined && typeof v !== 'string') || [add, remove, from].filter((v) => v !== undefined).length !== 1) throw new UserError('Type what you want in your videos.'); res.json({ lessons: changeLessons({ add, remove, from, to }) }); });
  return r;
}
