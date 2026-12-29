// The page's side of the Shorts cutter and the boring check. index.js checks the key before
// anything gets here, except for shortFrames: picture tags can't send the key.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { canCut, aboutPick, changePicks, readFinished, readPlan, savePlan } from './shorts.js';
import { planShort } from '../agents/shorts-agent.js';
import { checkVideo, ignoreSpot, keepSecond, savedCheck } from './boring-check.js';
import { askForShorts, askWhereItDrags } from './second-opinion.js';
import { pickWriter } from './writers.js';
import { buildTimeline, clock } from './timeline.js';
import { VideoPainter } from './scenes.js';
import { smallJpeg } from './preview.js';
import { RATE } from './tts.js';
import { loadSettings, paths } from './config.js';
import { UserError } from './logger.js';
import { reactOf } from './react.js';

const oneAtATime = () => { let line = Promise.resolve(); return (work) => { const mine = line.then(work); line = mine.catch(() => {}); return mine; }; };
const find = (db, id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
const parentOf = (db, id) => { const v = find(db, id); const no = canCut(v); if (no) throw new UserError(no, 'wrong_state'); return v; };

export function shortsRoutes({ db, jobs, fetchImpl = fetch }) {
  const r = express.Router(); const inTurn = oneAtATime(); const looking = oneAtATime();
  const helper = async () => { try { return (await pickWriter({ fetchImpl }))?.name ?? null; } catch { return null; } };
  const answer = async (video, finished, plan) => ({
    lines: finished.lines.map(({ n, scene, text, start }) => ({ n, scene, text, at: clock(start) })), scenes: finished.script.scenes.map((s, i) => s.heading || `Part ${i + 1}`), lost: finished.lost, helper: await helper(),
    picks: plan.picks.map((p) => { const made = p.made ? db.video(p.made) : null; return { ...aboutPick(finished, p), made: made && made.status !== 'failed' ? { id: made.id, status: made.status } : null }; }),
  });
  const load = (id) => { const video = parentOf(db, id); const finished = readFinished(video, { format: 'short' }); if (finished.over && reactOf(video.folder)) throw new UserError('Shorts can\'t be cut from a reaction yet. Press Change it and pick Short, or record a shorter one.', 'wrong_state'); if (finished.over) throw new UserError('This one is your voice over your own video, so there are no scenes to draw again in the tall shape. Shorts can\'t be cut from it yet.', 'wrong_state'); return { video, finished, plan: readPlan(video, finished) }; };

  r.get('/videos/:id/shorts', async (req, res) => { res.json(await inTurn(async () => { const { video, finished, plan } = load(req.params.id); return answer(video, finished, plan); })); });
  r.post('/videos/:id/shorts', async (req, res) => { res.json(await inTurn(async () => { const { video, finished, plan } = load(req.params.id); return answer(video, finished, savePlan(video, { ...plan, picks: changePicks(finished, plan.picks, req.body?.picks) })); })); });
  r.post('/videos/:id/shorts/ask', async (req, res) => {
    const { finished } = load(req.params.id); const { picks } = await askForShorts(finished, { fetchImpl });
    // Yours and the finished ones stay. A part that is nearly the same as one of them is left out.
    res.json(await inTurn(async () => { const { video, finished: now, plan } = load(req.params.id); const stay = plan.picks.filter((p) => p.made || p.by === 'you'); const fresh = picks.filter((p) => stay.every((s) => Math.min(p.to, s.to) - Math.max(p.from, s.from) + 1 < 0.6 * (p.to - p.from + 1))); return answer(video, now, savePlan(video, { ...plan, picks: [...stay, ...fresh].sort((a, b) => a.from - b.from) })); }));
  });
  r.post('/videos/:id/shorts/make', (req, res) => {
    const { video, plan } = load(req.params.id); const ids = req.body?.ids; if (!Array.isArray(ids) || !ids.length) throw new UserError('Tick at least one Short first.'); if (ids.length > 10 || new Set(ids).size !== ids.length || !ids.every((id) => plan.picks.some((p) => p.id === id))) throw new UserError('That list changed a moment ago. Look at it again.', 'wrong_state');
    const first = plan.picks.find((p) => p.id === ids[0]); res.status(202).json(jobs.start('Making Shorts', ['shorts', video.id, ...ids], { title: ids.length > 1 ? `${ids.length} Shorts` : first.title, format: 'short' }));
  });
  // The owner's own note that the link in YouTube Studio is done. Nothing here can see it.
  r.post('/videos/:id/related', (req, res) => { const v = find(db, req.params.id); if (!v.details?.from) throw new UserError('That isn\'t a Short cut from a longer video.', 'wrong_state'); db.update(v.id, { details: { ...v.details, related: req.body?.done === true } }); res.json({ ok: true }); });

  const ready = (id) => { const v = find(db, id); if (['making', 'waiting', 'failed'].includes(v.status)) throw new UserError('Finish this video first.', 'wrong_state'); return v; };
  const show = async (check) => ({ ...check, helper: await helper() });
  r.get('/videos/:id/check', async (req, res) => { res.json(await show(await looking(async () => { const v = ready(req.params.id); return savedCheck(v) ?? checkVideo(v); }))); });
  r.post('/videos/:id/check/ask', async (req, res) => { const v = ready(req.params.id); const check = await looking(() => savedCheck(v) ?? checkVideo(v)); const second = await askWhereItDrags(readFinished(v), check.spots, { fetchImpl }); res.json(await show(await looking(() => keepSecond(v, second) ?? checkVideo(v)))); });
  r.post('/videos/:id/check/ignore', async (req, res) => { const v = ready(req.params.id); const { key, on } = req.body ?? {}; const check = await looking(() => ignoreSpot(v, key, on !== false)); if (!check) throw new UserError('That list changed a moment ago. Reload the page.', 'wrong_state'); res.json(await show(check)); });
  // A script the AI wrote sits in the video's folder. To change it, it has to be with yours.
  r.post('/videos/:id/script-copy', (req, res) => {
    const v = ready(req.params.id); if (v.details?.from) throw new UserError('Change the script of the full video, then cut the Short again.', 'wrong_state'); const text = fs.readFileSync(path.join(v.folder, 'script.md'), 'utf8'); fs.mkdirSync(paths.scripts, { recursive: true });
    const same = fs.readdirSync(paths.scripts).filter((f) => f.endsWith('.md')).find((f) => fs.readFileSync(path.join(paths.scripts, f), 'utf8') === text); if (same) { res.json({ file: same, folder: paths.scripts }); return; }
    const base = v.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '') || 'script';
    for (let n = 1; n < 100; n += 1) { const file = `${base}${n > 1 ? `-${n}` : ''}.md`; const to = path.join(paths.scripts, file); try { fs.writeFileSync(to, text, { flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; continue; } res.json({ file, folder: paths.scripts }); return; }
    throw new UserError('There are too many copies of that script in your scripts folder already.');
  });
  return r;
}

// Real frames of a Short that isn't made yet, drawn by the same code. Only the pauses are a guess.
export function shortFrames({ db }) {
  const r = express.Router(); const inTurn = oneAtATime(); let ready = { key: '' };
  r.get('/short-frame/:id/:from/:to/:scene', async (req, res) => {
    const video = parentOf(db, req.params.id); const [from, to, scene] = ['from', 'to', 'scene'].map((k) => Number(req.params[k])); const finished = readFinished(video, { format: 'short' });
    if (![from, to, scene].every((n) => Number.isInteger(n) && n >= 0) || from > to || to >= finished.lines.length || to - from > 200 || scene > 100) throw new UserError('No such preview.', 'not_found');
    res.type('jpeg').send(await inTurn(async () => {
      const settings = loadSettings(); const key = JSON.stringify([video.id, video.updated_at, from, to, settings.accent, settings.burnCaptions]);
      if (ready.key !== key) { ready.painter?.close(); ready = { key: '' }; const plan = await planShort(video, finished, { from, to, title: 'x' }, settings); let n = from; const timeline = await buildTimeline(plan.script, async () => { const l = finished.lines[n]; n += 1; return new Int16Array(Math.round((l.end - l.start) * RATE)); }, undefined, plan.pace); ready = { key, timeline, painter: await new VideoPainter({ script: plan.script, timeline, theme: plan.theme, format: 'short', captions: settings.burnCaptions !== false, endLine: settings.endLine }).prepare() }; }
      const s = ready.timeline.scenes[Math.min(scene, ready.timeline.scenes.length - 1)]; const t = Math.max(0, s.sentences.at(-1).end - 0.35); await ready.painter.seek(t); ready.painter.draw(t); const picture = await smallJpeg(ready.painter.canvas, 360); ready.painter.close(); return picture;
    }));
  });
  return r;
}
