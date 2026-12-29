// A week of drafts, planned first and made later. This file holds the plan: which day gets which
// subject, told how and in which look. schedules/week-runner.js makes them, one at a time. Nothing
// here approves a video, and an upload starts only after the owner pressed the button for that one.
//
// YouTube doesn't pay for channels full of videos that look made from one mold ("inauthentic
// content", https://support.google.com/youtube/answer/1311392, read December 28, 2026). So each day
// gets another subject, another way of telling it and another look, and the page asks for your take.
import fs from 'node:fs';
import path from 'node:path';
import { env, loadSettings, paths } from './config.js';
import { AUTO, isLook, LOOK_IDS, LOOKS, pickLook, recentLooks } from './looks.js';
import { openScript } from './script-file.js';
import { inFolder } from './plain-script.js';
import { alike, KINDS, plainName, wordsOf } from './trend-names.js';
import { bestFirst, checkPages, checkSubject, listTrends } from './trends.js';
import { UserError } from './logger.js';
import { checkLength, lengthFor } from './lengths.js';
import { channels } from './channels.js';
import { channelArgs } from './made-for.js';

export const MOST = 7; const DAY = 86400000; const AHEAD = 60; const KEEP_KEYS = 7 * DAY; const RECENT = 30 * DAY;

// The ways a video can be told, for subjects that don't come from a trend with a way of its own.
export const WAYS = {
  explainer: { name: 'One question answered', ask: 'Answer the one question most people have about it, then show how it works.' },
  mistakes: { name: 'Mistakes to avoid', ask: 'Go through the mistakes people make with it, and what to do about each one.' },
  howto: { name: 'Step by step', ask: 'Take the viewer through what to do, in order, and how to check that it worked.' },
  story: { name: 'As a story', ask: 'Tell it as a story: how it starts, what goes wrong, and what the viewer can take from it. Use a real case only when a page has one.' },
  compare: { name: 'Side by side', ask: 'Put the two main choices side by side, and say who each one is for.' },
  news: { name: 'What is going on', ask: 'Say what happened, who says so, and what it means for the viewer.' },
  reaction: { name: 'What to make of it', ask: 'Say what people claim about it, what the pages show, and where that leaves the viewer.' },
};
const TURNS = ['explainer', 'mistakes', 'story', 'howto', 'compare']; // the ones any subject can take

/* kept in the bot's own file */
const ready = new WeakSet(); const now_ = () => new Date().toISOString();
function open(db, now = Date.now()) {
  if (!ready.has(db)) { db.db.exec('CREATE TABLE IF NOT EXISTS weeks (id INTEGER PRIMARY KEY, state TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS week_days (id INTEGER PRIMARY KEY, week INTEGER NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL, video TEXT, data TEXT NOT NULL, created_at TEXT NOT NULL);'); ready.add(db); }
  // Which YouTube video a trend began with goes after 7 days, like everywhere else.
  db.db.prepare("UPDATE week_days SET data = json_remove(data, '$.key') WHERE created_at < ? AND json_extract(data, '$.key') IS NOT NULL").run(new Date(now - KEEP_KEYS).toISOString()); return db.db;
}
const row = (r) => (r ? { ...r, data: JSON.parse(r.data) } : null);
export const currentWeek = (db) => row(open(db).prepare("SELECT * FROM weeks WHERE state <> 'gone' ORDER BY id DESC LIMIT 1").get());
export const daysOf = (db, week) => open(db).prepare("SELECT * FROM week_days WHERE week = ? AND state <> 'dropped' ORDER BY day, id").all(week).map(row);
export const dayById = (db, id) => row(open(db).prepare('SELECT * FROM week_days WHERE id = ?').get(Number(id)));
export function saveWeek(db, week, { state = week.state, ...data }) { open(db).prepare('UPDATE weeks SET state = ?, data = ? WHERE id = ?').run(state, JSON.stringify({ ...week.data, ...data }), week.id); return currentWeek(db); }
export function saveDay(db, id, { state, video, day, ...data }) { const d = dayById(db, id); open(db).prepare('UPDATE week_days SET state = ?, video = ?, day = ?, data = ? WHERE id = ?').run(state ?? d.state, video === undefined ? d.video : video, day ?? d.day, JSON.stringify({ ...d.data, ...data }), d.id); return dayById(db, id); }
// Uploads the owner asked for, in the order they were asked. An older week's count too.
export const uploadsAsked = (db) => open(db).prepare("SELECT * FROM week_days WHERE state <> 'dropped' AND json_extract(data, '$.send') IS NOT NULL ORDER BY json_extract(data, '$.sendAt')").all().map(row);

/* days and times, as this PC's clock has them */
const two = (n) => String(n).padStart(2, '0'); export const dayText = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const slotOf = ({ day, data }) => new Date(`${day}T${data.time}`);
export function checkDay(day, now = Date.now()) {
  const at = /^\d{4}-\d\d-\d\d$/.test(day ?? '') ? new Date(`${day}T12:00:00`) : null; if (!at || Number.isNaN(at.getTime()) || dayText(at) !== day) throw new UserError('Pick a day from the calendar.');
  if (day < dayText(new Date(now))) throw new UserError('That day is over. Pick today or later.'); if (at.getTime() > now + AHEAD * DAY) throw new UserError(`Pick a day in the next ${AHEAD} days.`); return day;
}
export function checkTime(time) { if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time ?? '')) throw new UserError('Pick a time, like 17:00.'); return time; }

/* what could go on a day */
const wayOf = (subject) => plainName({ topic: subject, examples: [{ id: '', title: subject, seconds: null }] }).style;
const said = (subject, more = {}) => { const { kind, energy } = wayOf(subject); return { from: 'idea', subject, topic: subject, take: '', kind: kind === 'explainer' ? null : kind, energy, length: 'medium', ...more }; }; // an explainer is what the rules say when they can't tell
const fromRow = (r) => ({ from: 'trend', key: r.key, subject: r.subject, named: r.by === 'ai', topic: r.topic, take: '', kind: r.by !== 'ai' && r.style.kind === 'explainer' ? null : r.style.kind, energy: r.style.energy, words: r.style.words, length: r.length });
export function readOwn(name) { if (typeof name !== 'string' || path.basename(name) !== name || !inFolder(name)) throw new UserError('That script file isn\'t in the scripts folder.', 'not_found'); return openScript(path.join(paths.scripts, name)).script; }
function fromScript(name) { const s = readOwn(name); const { energy } = wayOf(s.title); return { from: 'script', script: name, subject: s.title || name, topic: s.title || name, take: '', kind: 'own', energy, length: null }; }
const waiting = (db) => db.topics().filter((t) => t.status === 'waiting'); const fromTopic = (t) => said(t.topic, { take: t.angle ?? '', topicId: t.id });
const close = (a, b) => { const [x, y] = [wordsOf(a), wordsOf(b)]; return Math.min(x.size, y.size) > 1 && alike(x, y, 0.6); };
const tooClose = (item, others) => others.some((o) => close(item.subject, o.subject) || (o.key && o.key === item.key));

// Trends you haven't covered, best first, and no more than a fair share for each of your topics.
function openRows(db, now, settings) { return bestFirst(listTrends({ db, now, settings }).rows, { all: settings?.factCheck === 'off' }).map(fromRow); }
function choose(list, many, had) {
  const out = []; const left = [...list]; const uses = new Map(); while (out.length < many && left.length) { let best = -1; let least = Infinity; left.forEach((x, i) => { if (tooClose(x, [...had, ...out])) return; const cost = (uses.get(x.topic) ?? 0) * 6 + i; if (cost < least) { least = cost; best = i; } }); if (best < 0) break; const [x] = left.splice(best, 1); uses.set(x.topic, (uses.get(x.topic) ?? 0) + 1); out.push(x); } return out;
}
// No two days in a row on one topic or told one way. News goes first, because it gets old.
export function arrange(items) {
  const left = [...items].sort((a, b) => (b.kind === 'news') - (a.kind === 'news')); const out = []; const used = new Map(); const kindFor = (x, last) => x.kind ?? [...TURNS].sort((a, b) => (a === last) - (b === last) || (used.get(a) ?? 0) - (used.get(b) ?? 0) || TURNS.indexOf(a) - TURNS.indexOf(b))[0];
  while (left.length) { const last = out.at(-1); const clash = (x) => (last ? (x.topic === last.topic ? 2 : 0) + (x.kind && x.kind !== 'own' && x.kind === last.kind ? 1 : 0) : 0); let at = 0; left.forEach((x, i) => { if (clash(x) < clash(left[at])) at = i; }); const [x] = left.splice(at, 1); const kind = kindFor(x, last?.kind); used.set(kind, (used.get(kind) ?? 0) + 1); out.push({ ...x, kind }); } return out;
}
// Another look each day: none twice in the week, and none that your last videos had.
function lookFor(item, { taken, before, settings }) {
  const script = item.script ? readOwn(item.script) : null; const off = new Set(Array.isArray(settings.looksOff) ? settings.looksOff : []); const free = LOOK_IDS.filter((id) => !taken.has(id) && !off.has(id)); const style = { kind: item.kind === 'own' ? undefined : item.kind, energy: item.energy };
  return pickLook({ title: item.subject, topic: item.topic, script, style, recent: before.slice(0, 8), settings, ...(free.length ? { only: free } : {}) }).id;
}
export function dress(items, { settings, recent }) {
  if (settings.weekLooks === 'mine') return items.map((x) => ({ ...x, theme: x.theme ?? settings.theme })); const taken = new Set(items.map((x) => x.theme).filter(Boolean)); let before = [...recent];
  return items.map((x) => { if (!x.subject) return x; const theme = x.theme ?? lookFor(x, { taken, before, settings }); taken.add(theme); before = [theme, ...before]; return { ...x, theme }; });
}

/* the plan */
const NOTHING = { from: 'none', subject: '', topic: '', take: '', kind: 'explainer', energy: 'steady', length: 'medium' };
export function planWeek({ db, days, time = '17:00', ideas = [], scripts = [], trends = true, saved = true, format, looks = 'vary', channel = null, now = Date.now(), settings = loadSettings() }) {
  const had = currentWeek(db); if (had && had.state === 'making') throw new UserError('The bot is still making this week. Pause it first.', 'wrong_state'); if (had && daysOf(db, had.id).some((d) => d.state === 'making')) throw new UserError('One video of this week is still being made. Wait for it, or press Stop.', 'wrong_state');
  if (!Array.isArray(days) || !days.length) throw new UserError('Pick at least one day.'); const on = [...new Set(days.map((d) => checkDay(d, now)))].sort(); if (on.length > MOST) throw new UserError(`${MOST} videos is the most for one week.`); checkTime(time); if (![undefined, null, 'wide', 'short'].includes(format)) throw new UserError('Pick wide or short.');
  if (!Array.isArray(ideas) || !Array.isArray(scripts) || [...ideas, ...scripts].some((x) => typeof x !== 'string')) throw new UserError('Send your ideas as a list.'); const shape = format ?? settings.format; const notes = [];
  const mine = [...scripts.slice(0, 50).map(fromScript), ...ideas.map((x) => x.trim()).filter(Boolean).slice(0, 50).map((x) => said(checkSubject(x)))]; if (mine.length > on.length) notes.push(`You gave ${mine.length} ideas for ${on.length} ${on.length === 1 ? 'day' : 'days'}, so the last ${mine.length - on.length === 1 ? 'one isn\'t' : `${mine.length - on.length} aren't`} in the plan.`);
  const chosen = mine.slice(0, on.length); const covered = db.videos().filter((v) => v.status !== 'failed' && now - Date.parse(v.created_at) < RECENT).map((v) => ({ subject: v.title }));
  if (saved) chosen.push(...choose(waiting(db).map(fromTopic), on.length - chosen.length, chosen)); if (trends) chosen.push(...choose(openRows(db, now, settings), on.length - chosen.length, [...chosen, ...covered]));
  const items = dress(arrange(chosen), { settings: { ...settings, weekLooks: looks }, recent: recentLooks(db.videos()) }); while (items.length < on.length) items.push({ ...NOTHING }); const d = open(db, now); const at = new Date(now).toISOString();
  if (had) d.prepare("UPDATE weeks SET state = 'gone' WHERE id = ?").run(had.id); const id = Number(d.prepare('INSERT INTO weeks (state, data, created_at) VALUES (?, ?, ?)').run('plan', JSON.stringify({ time, format: shape, looks, notes, skipped: [] }), at).lastInsertRowid);
  items.forEach((x, i) => { d.prepare("INSERT INTO week_days (week, day, state, data, created_at) VALUES (?, ?, 'planned', ?, ?)").run(id, on[i], JSON.stringify({ ...x, ...(channel ? { channel } : {}), ...(x.length ? { length: lengthFor(shape === 'short' ? null : x.length, shape).id } : {}), format: shape, time }), at); }); return currentWeek(db);
}

/* changing it */
const need = (db, id) => { const d = dayById(db, id); if (!d || d.state === 'dropped') throw new UserError('That day isn\'t in your week anymore. Reload the page.', 'not_found'); return d; };
const still = (d) => { if (!['planned', 'failed'].includes(d.state)) throw new UserError(d.state === 'making' ? 'That one is being made right now.' : 'That one is made already. Open it to change it.', 'wrong_state'); return d; };
const fresh = { state: 'planned', error: null, tries: 0, after: null, video: null };
const others = (db, d) => daysOf(db, d.week).filter((x) => x.id !== d.id && x.data.subject);
function put(db, d, item, { settings, theme = null }) {
  const rest = others(db, d); const taken = new Set(rest.map((x) => x.data.theme)); const week = row(open(db).prepare('SELECT * FROM weeks WHERE id = ?').get(d.week)); const before = [...rest.filter((x) => x.day < d.day).map((x) => x.data.theme).reverse(), ...recentLooks(db.videos())].filter(Boolean);
  const kinds = rest.map((x) => x.data.kind); const kind = item.kind ?? [...TURNS].sort((a, b) => kinds.filter((k) => k === a).length - kinds.filter((k) => k === b).length || TURNS.indexOf(a) - TURNS.indexOf(b))[0]; const next = { ...item, kind }; const { time, format } = d.data;
  const data = { ...next, ...(d.data.channel ? { channel: d.data.channel } : {}), theme: theme ?? (week.data.looks === 'mine' ? settings.theme : lookFor(next, { taken, before, settings })), time, format, length: item.from === 'script' ? item.length : lengthFor(format === 'short' ? null : item.length, format).id }; open(db).prepare("UPDATE week_days SET data = ?, state = 'planned', video = NULL WHERE id = ?").run(JSON.stringify(data), d.id); return dayById(db, d.id);
}
// Something else for that day, from your saved topics and the Trends list. What you passed over doesn't come back.
export function swapDay({ db, id, now = Date.now(), settings = loadSettings() }) {
  const d = still(need(db, id)); const week = currentWeek(db); const skipped = [...(week.data.skipped ?? []), ...(d.data.subject ? [d.data.subject] : [])]; const rest = others(db, d); const used = new Set(rest.map((x) => x.data.topicId).filter(Boolean)); const old = db.videos().filter((v) => v.status !== 'failed' && now - Date.parse(v.created_at) < RECENT).map((v) => ({ subject: v.title }));
  const list = [...openRows(db, now, settings), ...waiting(db).filter((t) => !used.has(t.id)).map(fromTopic)].filter((x) => !skipped.includes(x.subject)); const [next] = choose(list, 1, [...rest.map((x) => x.data), ...old, { subject: d.data.subject, key: d.data.key }]);
  if (!next) throw new UserError('There is nothing else on your lists that differs from the rest of the week. Look again on Trends, or type your own subject here.', 'no_trend'); saveWeek(db, week, { skipped: skipped.slice(-60) }); return put(db, d, next, { settings });
}
export function changeDay({ db, id, changes = {}, now = Date.now(), settings = loadSettings() }) {
  let d = need(db, id); const { subject, take, way, length, format, theme, script, time, day, pages } = changes; const text = (v, name) => { if (v !== undefined && typeof v !== 'string') throw new UserError(`Type the ${name} as text.`); };
  for (const [v, name] of [[subject, 'subject'], [take, 'take']]) text(v, name); for (const [v, all, name] of [[way, KINDS, 'way to tell it'], [format, ['wide', 'short'], 'shape']]) if (v !== undefined && !all.includes(v)) throw new UserError(`Pick a ${name} from the list.`); if (theme !== undefined && !isLook(theme)) throw new UserError('Pick a look from the list.');
  const slot = {}; if (time !== undefined) slot.time = checkTime(time); if (Object.keys(changes).some((k) => !['time', 'day'].includes(k))) still(d); const fixed = (x) => ['approved', 'uploading', 'uploaded'].includes(db.video(x.video ?? '')?.status);
  if ((slot.time || day !== undefined) && fixed(d)) throw new UserError('That one is approved for its time already. Open the video and approve it again with another time.', 'wrong_state');
  if (day !== undefined && day !== d.day) { checkDay(day, now); const there = daysOf(db, d.week).find((x) => x.day === day && x.id !== d.id); if (there) { if (fixed(there)) throw new UserError('The video on that day is approved already, so it stays there.', 'wrong_state'); saveDay(db, there.id, { day: d.day }); } slot.day = day; }
  if (script !== undefined) d = put(db, d, fromScript(script), { settings }); else if (subject !== undefined && checkSubject(subject) !== d.data.subject) d = put(db, d, said(checkSubject(subject), { take: take ?? '' }), { settings });
  const set = { ...slot }; if (take !== undefined) set.take = take.trim().slice(0, 2000); if (way !== undefined && d.data.from !== 'script') set.kind = way; if (theme !== undefined) set.theme = theme; if (pages !== undefined) set.pages = checkPages(pages); if (format !== undefined) set.format = format; const shape = set.format ?? d.data.format; if (d.data.from !== 'script') { if (length !== undefined) checkLength(length, shape); if (length !== undefined || format !== undefined) set.length = lengthFor(length ?? (shape === d.data.format ? d.data.length : null), shape).id; }
  const redo = d.state === 'failed' && Object.keys(changes).some((k) => !['time', 'day'].includes(k)); return saveDay(db, d.id, { ...set, ...(redo ? fresh : {}) });
}
export function dropDay({ db, id }) { const d = still(need(db, id)); saveDay(db, d.id, { state: 'dropped' }); const week = currentWeek(db); if (!daysOf(db, week.id).length) saveWeek(db, week, { state: 'gone' }); }
export function againDay({ db, id }) { const d = need(db, id); if (d.state !== 'failed') throw new UserError('That one didn\'t fail.', 'wrong_state'); return saveDay(db, d.id, fresh); }

/* what the page shows */
const short = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
// Days that come too close to each other, or to a video you made lately.
function warnings(d, list, videos, now) {
  const out = []; if (!d.data.subject) return out; const twin = list.find((x) => x.id !== d.id && x.data.subject && close(x.data.subject, d.data.subject)); if (twin) out.push(`Close to ${short(twin.day)}'s video.`);
  const before = videos.find((v) => v.id !== d.video && !list.some((x) => x.video === v.id) && v.status !== 'failed' && now - Date.parse(v.created_at) < RECENT && close(v.title, d.data.subject)); if (before) out.push(`You made one close to this: "${before.title}".`); return out;
}
export function weekView({ db, now = Date.now(), settings = loadSettings() }) {
  const week = currentWeek(db); if (!week) return null; const list = daysOf(db, week.id); const videos = db.videos(); const kinds = list.filter((d) => d.data.subject && d.data.from !== 'script').map((d) => d.data.kind); const top = [...new Set(kinds)].map((k) => [k, kinds.filter((x) => x === k).length]).sort((a, b) => b[1] - a[1])[0];
  const notes = [...(week.data.notes ?? [])]; if (top && top[1] > 2 && top[1] / kinds.length > 0.6) notes.push(`${top[1]} of these are told the same way: ${WAYS[top[0]].name.toLowerCase()}. A mix keeps your channel from looking mass-produced.`);
  return { id: week.id, state: week.state, notes, why: week.data.why ?? null, hold: week.data.hold && week.data.hold.until > now ? { until: week.data.hold.until, text: week.data.hold.text } : null, format: week.data.format, time: week.data.time, looks: week.data.looks,
    days: list.map((d) => { const v = d.video ? videos.find((x) => x.id === d.video) : null; const { key, topicId, tries, startedAt, named, sendAt, ...x } = d.data; return { id: d.id, day: d.day, state: d.state, ...x, length: x.from === 'script' ? null : lengthFor(x.length, x.format).id, way: x.from === 'script' ? null : WAYS[x.kind]?.name ?? null, look: LOOKS[x.theme]?.name ?? (x.theme === AUTO ? 'The bot picks' : null), late: slotOf(d).getTime() < now + 15 * 60000, warn: d.state === 'planned' ? warnings(d, list, videos, now) : [],
      video: v ? { id: v.id, title: v.title, status: v.status, choose: v.details?.choose ?? null, publishAt: v.approval?.publishAt ?? null, privacy: v.approval?.privacy ?? null, channel: v.approval?.channel ?? null, seconds: v.details?.seconds ?? null, needsReview: Boolean(v.facts?.needsReview), basis: v.facts?.basis ?? null, error: v.error ?? null } : null }; }) };
}
// The few words every page gets: how far it is, and the time each finished video was planned for.
export function weekLine(db) {
  const week = currentWeek(db); const slots = Object.fromEntries(open(db).prepare("SELECT video, day, data FROM week_days WHERE video IS NOT NULL AND state = 'made'").all().map(row).map((d) => [d.video, `${d.day}T${d.data.time}`])); if (!week) return { state: null, slots }; const list = daysOf(db, week.id).filter((d) => d.data.subject);
  return { state: week.state, made: list.filter((d) => d.state === 'made').length, of: list.length, slots };
}

/* what one day is made with */
// A trend without a page to back it gives its place to the next one on the list, but never to one
// that another day has. With your own take or pages on it, it stays what it is.
export function argsFor(d, { rows = [], not = [], settings = loadSettings() } = {}) {
  const x = d.data; const args = ['make']; if (x.from === 'script') { readOwn(x.script); args.push(`--script=${path.join(paths.scripts, x.script)}`); } else {
    const listed = x.key && rows.some((r) => r.key === x.key); if (x.from === 'trend' && !listed && !x.named) throw new UserError('This one isn\'t on the Trends list anymore. Swap it for another one.', 'not_found');
    args.push(`--trend=${listed ? x.key : ''}`); if (!listed) args.push(`--subject=${x.subject}`); args.push(`--way=${x.kind}`); const own = x.take || x.pages?.length; if (listed && !own) args.push('--or-next', ...not.filter((k) => k && k !== x.key).map((k) => `--not=${k}`)); else if (x.take || !listed) args.push(`--angle=${x.take || WAYS[x.kind].ask}`); for (const p of x.pages ?? []) args.push(`--source=${p}`); if (x.length) args.push(`--length=${lengthFor(x.length, x.format).id}`);
  }
  args.push(`--format=${x.format}`, `--theme=${x.theme ?? AUTO}`); if (settings.face === 'heygen') args.push('--face=off'); if (x.channel && channels().some((c) => c.id === x.channel)) args.push(...channelArgs(x.channel)); return args;
}
// A paid writer or voice runs when you press for one video, never for a whole week.
export function paidTool(settings = loadSettings()) { return env.writer === 'openai' ? 'writer' : settings.voiceEngine === 'elevenlabs' ? 'voice' : null; }
export const markTopic = (db, id, status) => { if (id) db.db.prepare('UPDATE topics SET status = ? WHERE id = ?').run(status, id); };
