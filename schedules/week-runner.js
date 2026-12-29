// Makes the drafts of a planned week, one at a time, while the dashboard is open. It looks every
// few seconds: is one being made, did it work, what is next. All it knows is in the bot's file, so
// after a restart it goes on where it was. One that fails is written down and the next one starts.
//
// It never approves. An upload runs only for a video the owner approved and pressed Upload for,
// and only waits here for its turn. When YouTube or Google says "no more today", it says so and
// doesn't try to get around it.
import path from 'node:path';
import { loadSettings, paths } from '../utils/config.js';
import { argsFor, currentWeek, dayById, daysOf, markTopic, paidTool, saveDay, saveWeek, uploadsAsked } from '../utils/week.js';
import { canGoOn, clearStale } from '../pipeline.js';
import { alive } from '../utils/lock.js';
import fs from 'node:fs';
import { listTrends, resetsAt } from '../utils/trends.js';
import { Logger, UserError } from '../utils/logger.js';

const log = new Logger('week'); const MINUTE = 60000; const TRIES = 3; const IN_A_ROW = 3;
const SOON = new Set(['busy', 'slow', 'offline', 'unreadable']); // the writer may well answer a little later
const STOPS = new Set(['no_voice', 'no_writer', 'bad_sample']); // nothing else would work either
const SUBJECT = new Set(['no_research', 'needs_page', 'not_found', 'too_long', 'bad_script', 'ai_refused', 'no_trend']); // that one's subject or script, and not the bot
const timeOf = (at, now) => new Date(at).toLocaleString('en-US', { ...(new Date(at).toDateString() === new Date(now).toDateString() ? {} : { weekday: 'long' }), hour: 'numeric', minute: '2-digit' });
const NEXT = { draft: 1, waiting: 1, approved: 1, uploading: 1, uploaded: 1 }; // the bot's part of these is done
export const UPLOADS_FULL = /uploadLimitExceeded|quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i;

export class WeekRunner {
  constructor({ db, jobs, now = Date.now, settings = loadSettings, lock = path.join(paths.data, 'making.lock') }) { Object.assign(this, { db, jobs, now, settings, lock }); }
  start(every = 3000) { this.timer = setInterval(() => { try { this.tick(); } catch (error) { log.error(`Your week: ${error.message}`, error); } }, every); this.timer.unref?.(); return this; }
  stop() { clearInterval(this.timer); }

  tick() {
    const week = currentWeek(this.db); if (week) { const day = daysOf(this.db, week.id).find((d) => d.state === 'making'); if (day && !this.settle(day)) return; }
    this.settleUpload(); if (this.jobs.current) return; if (this.upload()) return; const now = currentWeek(this.db); if (now?.state === 'making') this.next(now);
  }

  /* the one being made */
  settle(day) {
    const { current, last } = this.jobs; const mine = (j) => j?.weekDay === day.id && j.weekTry === day.data.startedAt; const seen = (mine(current) ? current : mine(last) ? last : null)?.video ?? day.video ?? this.found(day); if (seen && seen !== day.video) day = saveDay(this.db, day.id, { video: seen }); if (mine(current)) return false;
    const ended = mine(last) ? last : null; if (!ended && !day.video && this.busyElsewhere()) return false; clearStale(this.db); const v = day.video ? this.db.video(day.video) : null; if (v?.status === 'making') return false; // its program is still running, though this page was closed
    if (v && NEXT[v.status]) { const t = v.details?.trend ?? v.details?.plan?.trend; const other = day.data.key && t?.key && t.key !== day.data.key; saveDay(this.db, day.id, { state: 'made', error: null, after: null, ...(other ? { key: t.key, subject: t.subject, instead: day.data.subject } : {}) }); log.ok(`Your week: "${v.title}" is ready to watch`); return true; }
    // The bot was closed halfway through it: the words are there, so it goes on with them.
    const tries = (day.data.tries ?? 0) + 1; if (!ended && v && canGoOn(v) && tries < TRIES && !this.jobs.current && !this.busyElsewhere()) { const at = this.now(); saveDay(this.db, day.id, { tries, startedAt: at }); this.jobs.start('Making a video', ['goon', v.id], { title: v.title, video: v.id, written: true, format: day.data.format, weekDay: day.id, weekTry: at }); return false; }
    this.failed(day, ended, v); return true;
  }
  // A restart lost the job's messages. Only one video is made at a time, so the first one after this day began is this day's.
  found(day) { const from = new Date(day.data.startedAt).toISOString(); const taken = (id) => this.db.db.prepare('SELECT 1 FROM week_days WHERE video = ? AND id <> ?').get(id, day.id); return this.db.videos().filter((v) => v.created_at >= from && !taken(v.id) && !this.jobs.current).at(-1)?.id ?? null; }
  busyElsewhere() { try { return alive(Number(fs.readFileSync(this.lock, 'utf8'))); } catch { return false; } }

  failed(day, ended, v) {
    const now = this.now(); const week = currentWeek(this.db); const tries = (day.data.tries ?? 0) + 1; const back = (more) => saveDay(this.db, day.id, { state: 'planned', video: null, ...more }); const pause = (why) => { saveWeek(this.db, week, { state: 'paused', why }); log.warn(`Your week is paused: ${why}`); };
    if (ended?.stopped) { markTopic(this.db, day.data.topicId, 'waiting'); back({}); pause('You stopped it. Press Go on when you want the rest.'); return; }
    const said = ended?.error ?? v?.error ?? 'It was stopped before it finished.'; const why = ended?.why ?? null;
    if (why === 'limit') { this.limit(week); back({}); return; }
    if (!ended && tries < TRIES) { back({ tries }); log.info('Your week: the bot was closed halfway through a video, so that one starts over'); return; }
    if (why === 'key' || STOPS.has(ended?.code)) { back({}); pause(said); return; }
    if (SOON.has(why) && tries < TRIES) { back({ tries, after: now + tries * 10 * MINUTE, error: `${said.slice(0, 300)} I'll try it again by itself.` }); return; }
    markTopic(this.db, day.data.topicId, 'waiting'); saveDay(this.db, day.id, { state: 'failed', error: said.slice(0, 600), failCode: ended?.code ?? null, failWhy: ended?.why ?? null }); log.warn(`Your week: one didn't work, so on to the next: ${said}`);
    const row = daysOf(this.db, week.id).filter((d) => ['made', 'failed'].includes(d.state)).sort((a, b) => (b.data.startedAt ?? 0) - (a.data.startedAt ?? 0)).slice(0, IN_A_ROW); if (row.length === IN_A_ROW && row.every((d) => d.state === 'failed' && !SUBJECT.has(d.data.failCode)) && this.open(week).length) pause(`${IN_A_ROW} in a row didn't work, so something else may be wrong. See what they say, then press Go on.`);
  }
  // Google doesn't publish how many free requests there are. Some come back within a minute, the
  // daily ones at midnight in California. So: 10 minutes first, and after that until the next day.
  limit(week) {
    const now = this.now(); const again = week.data.limitAt && now - week.data.limitAt < 60 * MINUTE; const until = again ? resetsAt(now) + 5 * MINUTE : now + 10 * MINUTE;
    saveWeek(this.db, week, { limitAt: now, hold: { until, text: `Your free Gemini requests are used up for now. I'll go on at ${timeOf(until, now)} if this window stays open. Videos from your own scripts don't need Gemini, so they go on.` } }); log.info(`Your week: out of free Gemini requests until ${new Date(until).toLocaleString()}`);
  }

  /* the next one */
  open(week) { return daysOf(this.db, week.id).filter((d) => d.state === 'planned' && d.data.subject); }
  next(week) {
    const now = this.now(); const list = this.open(week); if (!list.length) { saveWeek(this.db, week, { state: 'done', hold: null, why: null }); log.ok('Your week is made. Watch each video and approve it.'); return null; } if (this.busyElsewhere()) return null;
    const held = week.data.hold?.until > now; const day = list.find((d) => !(d.data.after > now) && !(held && d.data.from !== 'script')); if (!day) return null; const settings = this.settings(); const paid = paidTool(settings); if (paid) { saveWeek(this.db, week, { state: 'paused', why: `Your ${paid} is a paid one, and a whole week never runs on that by itself. Pick a free one in Setup.` }); return null; }
    const startedAt = now; let args; try { args = argsFor(day, { rows: listTrends({ db: this.db, now }).rows, not: daysOf(this.db, week.id).filter((d) => d.id !== day.id).map((d) => d.data.key).filter(Boolean), settings }); } catch (error) { if (!(error instanceof UserError)) throw error; saveDay(this.db, day.id, { state: 'failed', error: error.message, failCode: 'not_found', startedAt }); return null; }
    saveDay(this.db, day.id, { state: 'making', startedAt, error: null, after: null, video: null }); markTopic(this.db, day.data.topicId, 'used');
    try { return this.jobs.start('Making a video', args, { title: day.data.subject, writing: day.data.from !== 'script', ...(day.data.from === 'script' ? {} : { trend: null }), media: [], face: ['off', 'heygen', undefined].includes(settings.face) ? null : settings.face, format: day.data.format, weekDay: day.id, weekTry: startedAt }); } catch (error) { saveDay(this.db, day.id, { state: 'planned' }); if (error.code === 'busy') return null; throw error; }
  }

  /* uploads the owner pressed for */
  settleUpload() {
    for (const d of uploadsAsked(this.db)) if (d.data.send === 'now') {
      const { current, last } = this.jobs; const mine = (j) => j?.weekUpload === d.id && j.weekTry === d.data.sendAt; if (mine(current)) continue; const v = this.db.video(d.video); if (!v || v.status === 'uploaded') { saveDay(this.db, d.id, { send: null, sendError: null }); continue; }
      const said = (mine(last) ? last.error : null) ?? v.error ?? 'It was stopped before it finished.'; if (UPLOADS_FULL.test(said)) { this.full(said, v.approval?.channel?.id); continue; } saveDay(this.db, d.id, { send: null, sendError: said.slice(0, 400) });
    }
  }
  // Google's daily limit is for all your channels together. YouTube's own is for one channel.
  full(said, channel) {
    const now = this.now(); const project = /quotaExceeded|dailyLimitExceeded/i.test(said); const when = timeOf(project ? resetsAt(now) : now + 24 * 60 * MINUTE, now);
    const text = project ? `Your Google project has used what YouTube allows it for today. Press Upload again after ${when}.` : `YouTube takes no more videos from your channel right now. It has a daily limit and doesn't say how high it is. Press Upload again after ${when}.`; for (const d of uploadsAsked(this.db)) if (project || !channel || (this.db.video(d.video)?.approval?.channel?.id ?? channel) === channel) saveDay(this.db, d.id, { send: null, sendError: text }); log.warn(text);
  }
  upload() {
    for (const d of uploadsAsked(this.db)) {
      const v = this.db.video(d.video); const no = (text) => saveDay(this.db, d.id, { send: null, sendError: text }); if (!v || !['approved', 'uploading'].includes(v.status)) { no('It changed after you pressed Upload. Open it, look again and approve it.'); continue; }
      // A time that is over would make it public the moment it lands.
      if (v.status === 'approved' && v.approval?.publishAt && Date.parse(v.approval.publishAt) < this.now() + 5 * MINUTE) { no('Its publish time is over, so I didn\'t send it: it would be public right away. Open it and approve it again with a new time.'); continue; }
      const sendAt = d.data.sendAt; saveDay(this.db, d.id, { send: 'now', sendError: null }); this.jobs.start('Uploading', ['upload', v.id], { title: v.title, video: v.id, weekUpload: d.id, weekTry: sendAt }); return true;
    } return false;
  }
}
// The owner's press on Upload. When the bot is busy it takes its turn before the next draft.
export function askUpload(db, id, now = Date.now()) {
  const d = dayById(db, id); const v = d?.video ? db.video(d.video) : null; if (!v) throw new UserError('There is no finished video on that day.', 'not_found'); if (!['approved', 'uploading'].includes(v.status)) throw new UserError(v.status === 'uploaded' ? 'It is on YouTube already.' : 'Watch it and approve it first.', 'wrong_state'); if (d.data.send) return d;
  return saveDay(db, d.id, { send: 'asked', sendAt: now, sendError: null });
}
