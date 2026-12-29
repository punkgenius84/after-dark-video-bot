// What the Your week page can do. It plans, changes and starts drafts. It can't approve one.
import express from 'express';
import { loadSettings } from './config.js';
import { againDay, changeDay, currentWeek, daysOf, dropDay, paidTool, planWeek, saveDay, saveWeek, swapDay, WAYS, weekView, dayById, dayText } from './week.js';
import { askUpload } from '../schedules/week-runner.js';
import { canMake } from './trend-make.js';
import { findTrends, listTrends } from './trends.js';
import { LENGTHS } from './lengths.js';
import { getAuth } from './youtube-auth.js';
import { chooseEngine } from './tts.js';
import { UserError } from './logger.js';
import { channelArgs } from './made-for.js';

export function weekRoutes({ db, jobs, youtube, fetchImpl, pick, voiceReady = null, now = Date.now, auth = getAuth }) {
  const r = express.Router(); const net = fetchImpl ? { fetchImpl } : {}; const list = () => listTrends({ db, now: now() });
  const signIn = () => { if (youtube) return null; try { auth(); return null; } catch (error) { if (error instanceof UserError) return error.message; throw error; } };
  const view = () => { const t = list(); const [problem, open] = [signIn(), t.rows.filter((x) => !x.made).length]; return { week: weekView({ db, now: now() }), today: dayText(new Date(now())), ways: Object.entries(WAYS).map(([id, w]) => ({ id, name: w.name })), lengths: LENGTHS, trends: { open, topics: t.topics.length, fresh: t.fresh, problem }, saved: db.topics().filter((x) => x.status === 'waiting').length }; };
  const send = (res, more = {}) => { res.json({ ...view(), ...more }); }; const act = (work) => async (req, res) => { await work(req); send(res); };
  r.get('/', (req, res) => { send(res); });
  // Looks on YouTube first when Trends should fill days and its list is old. What it can't find stays an empty day.
  r.post('/plan', async (req, res) => {
    const { days, time, ideas = [], scripts = [], trends = true, saved = true, format, looks, channel } = req.body ?? {}; channelArgs(channel); if (looks !== undefined && !['vary', 'mine'].includes(looks)) throw new UserError('Pick how the looks go.'); const given = (Array.isArray(ideas) ? ideas.length : 0) + (Array.isArray(scripts) ? scripts.length : 0); let note = null;
    if (trends === true && given < (days?.length ?? 0)) { const t = list(); const problem = signIn(); if (problem) note = t.rows.length ? null : `Trends couldn't fill the open days: ${problem}`; else if (!t.topics.length) note = 'Trends has no topics yet, so it couldn\'t fill the open days. Add a few on the Trends page.'; else if (!t.fresh && !t.busy) { const found = await findTrends({ db, now: now(), youtube, ...net, ...(pick ? { pick } : {}) }).catch((error) => { if (!(error instanceof UserError)) throw error; return { problem: { text: error.message } }; }); note = found.problem?.text ?? null; } }
    const week = planWeek({ db, days, time, ideas, scripts, trends: trends === true, saved: saved === true, format, looks, channel, now: now() }); if (note) saveWeek(db, week, { notes: [...week.data.notes, note] }); send(res);
  });
  const mine = (id) => { const d = dayById(db, id); const w = currentWeek(db); if (!d || d.state === 'dropped' || !w || (d.week !== w.id && !d.video)) throw new UserError('That day isn\'t in your week anymore. Reload the page.', 'not_found'); return d; };
  r.post('/days/:id', act((req) => changeDay({ db, id: mine(req.params.id).id, changes: req.body ?? {}, now: now() })));
  r.post('/days/:id/swap', act((req) => swapDay({ db, id: mine(req.params.id).id, now: now() })));
  r.post('/days/:id/drop', act((req) => dropDay({ db, id: mine(req.params.id).id })));
  r.post('/days/:id/again', act((req) => { againDay({ db, id: mine(req.params.id).id }); const w = currentWeek(db); if (['done', 'paused'].includes(w.state)) return go(w); return null; }));
  r.post('/days/:id/upload', act((req) => { askUpload(db, mine(req.params.id).id, now()); }));
  r.post('/days/:id/upload-later', act((req) => { const d = mine(req.params.id); if (d.data.send === 'asked') saveDay(db, d.id, { send: null }); }));
  async function go(w) {
    const open = daysOf(db, w.id).filter((d) => d.state === 'planned' && d.data.subject); if (!open.length) throw new UserError('There is nothing left to make in this week. Pick a subject for a day first.', 'wrong_state'); const s = loadSettings(); const paid = paidTool(s);
    if (paid) throw new UserError(`Your ${paid} is a paid one, and I never run a whole week on that. Pick a free one in Setup, or make these videos one by one.`, 'wrong_state'); if (open.some((d) => d.data.from !== 'script')) { const ready = await canMake({ ...net, voiceReady }); if (!ready.ok) throw new UserError(ready.why, 'needs_setup'); } else if (voiceReady) voiceReady(s); else chooseEngine(s);
    for (const d of open) if (d.data.after) saveDay(db, d.id, { after: null }); saveWeek(db, w, { state: 'making', hold: null, limitAt: null, why: null });
  }
  const week = () => { const w = currentWeek(db); if (!w) throw new UserError('Plan a week first.', 'not_found'); return w; };
  r.post('/make', act(() => go(week())));
  // The one being made is finished first. Stopping that one too is the Stop button on Make.
  r.post('/pause', act(() => { const w = week(); if (w.state !== 'making') throw new UserError('It isn\'t making anything right now.', 'wrong_state'); saveWeek(db, w, { state: 'paused', why: jobs.current?.weekDay ? 'Paused. The one being made is finished first.' : 'Paused.' }); }));
  r.post('/clear', act(() => { const w = week(); if (daysOf(db, w.id).some((d) => d.state === 'making')) throw new UserError('One video is still being made. Press Stop on the Make page first, or wait for it.', 'wrong_state'); saveWeek(db, w, { state: 'gone' }); }));
  return r;
}
