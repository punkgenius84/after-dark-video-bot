// The Quit button. In the middle of something it asks first: keep what is done and go on next time,
// or drop the video that is being made. Finished videos and your own recordings are never dropped.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadSettings, paths, writeJsonFile } from './config.js';
import { deleteVideo } from './delete-video.js';
import { alive } from './lock.js';
import { UserError } from './logger.js';
import { canGoOn, clearStale } from '../pipeline.js';
import { currentWeek, daysOf } from './week.js';

const file = () => path.join(paths.data, 'unfinished.json'); const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return null; } };
const VIDEO = 'Making a video'; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// What the bot is in the middle of, in words for the question.
export function inTheMiddle({ db, jobs }) {
  const job = jobs.current; if (!job) return null; const { args = [] } = jobs; const about = { title: job.title ?? null, step: job.step, percent: job.percent, video: job.video ?? null };
  if (job.kind === 'Uploading') return { kind: 'upload', ...about, says: `"${job.title}" is on its way to YouTube.`, save: 'YouTube keeps the part it has. Next time you go on from there, and it can\'t end up on your channel twice.', now: 'The video stays on this PC, approved and not on YouTube yet. Press Upload on its page when you want it.' };
  if (job.kind === 'Making Shorts') return { kind: 'shorts', ...about, says: 'Your Shorts are being cut.', save: 'The Shorts that are done stay. The one it was on starts over when you press it again.', now: 'The Shorts that are done stay.' };
  if (job.kind !== VIDEO) return { kind: 'other', ...about, says: `It's still busy: ${job.kind.toLowerCase()}.`, save: 'You start that again next time.', now: 'You start that again next time.' };
  if (args[0] === 'spend') return { kind: 'paid', ...about, says: `"${job.title}" is being made with a paid face.`, save: 'What you paid for isn\'t charged twice. Open the video next time and press Carry on.', now: 'What you paid for isn\'t charged twice. Open the video next time and press Carry on.' };
  if (args[0] === 'asked') return { kind: 'recording', ...about, says: `"${job.title}" is being made from your recording.`, save: 'Your recording, your list and what was found are kept. Drawing the video starts over next time.', now: 'Your recording and your list are kept. Open the video and press Make the video when you want it.' };
  if (args[0] === 'talk') return { kind: 'listening', ...about, says: 'It\'s listening to your recording.', save: 'Your recording is kept. It listens again from the start next time.', now: 'It forgets this recording. A file you picked stays where it is on your PC.' };
  const v = job.video ? db.video(job.video) : null; const written = v && fs.existsSync(path.join(v.folder, 'plan-now.json'));
  return { kind: 'video', ...about, says: `"${v?.title ?? job.title}" is being made${job.percent ? `: ${job.step.toLowerCase()}, ${job.percent}%` : ''}.`, save: written ? 'The script, the voice and the clips are kept. Drawing the video starts over next time.' : 'The script isn\'t written yet, so next time it starts from the beginning.', now: 'It drops this one video. Your finished videos stay.' };
}
// What needs the bot open, for the page you see after it's off.
export function afterwards({ db }) {
  const out = []; const week = currentWeek(db); const left = week && ['making', 'paused'].includes(week.state) ? daysOf(db, week.id).filter((d) => ['planned', 'making'].includes(d.state) && d.data.subject).length : 0; if (left) out.push(`Your week has ${left} ${left === 1 ? 'video' : 'videos'} left to make. ${week.state === 'paused' ? 'It\'s paused, so press Go on there when you want the rest.' : 'It goes on by itself when you open the bot again.'}`);
  const s = loadSettings(); if (s.trendDaily === true) out.push(`The daily look at your topics${s.trendAutoDraft === true ? ' and the daily draft need' : ' needs'} the bot open. ${s.trendAutoDraft === true ? 'They happen' : 'It happens'} the next time it's open after 7 in the morning.`);
  const now = Date.now(); const timed = db.videos().filter((v) => v.status === 'uploaded' && v.approval?.publishAt && Date.parse(v.approval.publishAt) > now).length; if (timed) out.push(`${timed === 1 ? 'One video is' : `${timed} videos are`} on YouTube already with a time. ${timed === 1 ? 'It goes' : 'They go'} public by ${timed === 1 ? 'itself' : 'themselves'}, also with the bot and this PC off.`);
  const ready = db.videos().filter((v) => v.status === 'approved').length; if (ready) out.push(`${ready === 1 ? 'One approved video isn\'t' : `${ready} approved videos aren't`} on YouTube yet. That needs the bot open and your press on Upload.`); return out;
}

// Stops what runs and writes down what to go on with. how: 'save' or 'now'.
export async function settle({ db, jobs, how }) {
  const doing = inTheMiddle({ db, jobs }); fs.rmSync(file(), { force: true }); if (!doing) return null; const job = jobs.current; const args = [...(jobs.args ?? [])]; const child = jobs.child?.pid; jobs.stop(); for (let i = 0; i < 80 && (jobs.current || (child && alive(child))); i += 1) await wait(100);
  if (job.topicId) db.returnTopic(job.topicId); clearStale(db); const video = job.video && db.video(job.video); const keep = (more) => writeJsonFile(file(), { kind: doing.kind, title: video?.title ?? doing.title, at: Date.now(), about: { title: video?.title ?? job.title, writing: job.writing, talk: job.talk, trend: job.trend, face: job.face, format: job.format }, ...more });
  if (how === 'save') {
    if (doing.kind === 'upload') keep({ video: video.id, args: ['upload', video.id], job: 'Uploading' }); else if (doing.kind === 'recording') keep({ video: video.id, args: ['asked', video.id] }); else if (doing.kind === 'video' && video && canGoOn(video)) keep({ video: video.id, args: ['goon', video.id], week: Boolean(job.weekDay) });
    else if (['video', 'listening'].includes(doing.kind)) { if (video) await deleteVideo({ db, id: video.id }).catch(() => {}); hold(args); keep({ args, week: Boolean(job.weekDay) }); } return doing;
  }
  // "Quit now" drops the half-made one. One that was finished before, or that holds your recording, stays.
  if (video && ['video', 'listening'].includes(doing.kind) && video.status === 'failed' && !video.youtube_id && !fs.existsSync(path.join(video.folder, 'video.mp4')) && args[0] !== 'opening') await deleteVideo({ db, id: video.id }).catch(() => {}); return doing;
}
// Files that wait for this start are tidied up after a day. These may wait for a month.
function hold(args) { const later = new Date(Date.now() + 30 * 864e5); for (const a of args) { const p = a.startsWith('--') ? a.slice(a.indexOf('=') + 1) : a; if (path.isAbsolute(p) && path.resolve(p).startsWith(path.resolve(paths.data) + path.sep)) try { fs.utimesSync(p, later, later); } catch { /* it isn't one of those */ } } }

// What the page offers at the next start.
export function unfinished({ db }) {
  const u = read(); if (!u || u.week) return null; if (u.video) { const v = db.video(u.video); if (!v || (u.kind === 'upload' ? v.status !== 'uploading' : v.status !== 'failed')) { fs.rmSync(file(), { force: true }); return null; } }
  return { title: u.title, kind: u.kind, video: u.video ?? null };
}
export const forget = () => fs.rmSync(file(), { force: true });

// end(): closes the bot for real, a moment after the page got its answer.
export function quitRoutes({ db, jobs, sharer = null, end = () => {} }) {
  const sending = () => (sharer?.busy() ? { kind: 'share', says: 'A Short is on its way to another place.', save: 'If the file isn\'t there yet, nothing is posted. Next time you open its page and press Send again.', now: 'If the file isn\'t there yet, nothing is posted. Next time you open its page and press Send again.' } : null);
  const r = express.Router(); let going = false; r.get('/quit', (req, res) => { res.json({ doing: inTheMiddle({ db, jobs }) ?? sending() }); });
  r.post('/quit', async (req, res) => { const { how } = req.body ?? {}; if (!['save', 'now', 'idle'].includes(how)) throw new UserError('Pick how to quit.'); if (how === 'idle' && jobs.current) throw new UserError('Something just started. Look again before you quit.', 'busy'); if (going) { res.json({ ok: true, notes: [] }); return; } going = true; try { await sharer?.calm(); await settle({ db, jobs, how }); } catch (error) { going = false; throw error; } res.json({ ok: true, notes: afterwards({ db }), kept: how === 'save' && Boolean(read()) }); setTimeout(end, 400).unref?.(); });
  r.post('/unfinished', (req, res) => { const u = read(); if (!u) throw new UserError('There is nothing left to go on with.', 'not_found'); if (req.body?.go !== true) { forget(); res.json({ ok: true }); return; } const job = jobs.start(u.job ?? VIDEO, u.args, { ...u.about, ...(u.video ? { video: u.video } : {}) }); forget(); res.status(202).json(job); });
  r.post('/videos/:id/goon', (req, res) => { const v = db.video(req.params.id); if (!v || !canGoOn(v)) throw new UserError('That one can\'t go on any more. Press Change it, and it\'s made again.', 'wrong_state'); const job = jobs.start(VIDEO, ['goon', v.id], { title: v.title, video: v.id, written: true, format: v.details?.how?.format ?? null }); if (read()?.video === v.id) forget(); res.status(202).json(job); });
  return r;
}
