// What is being watched on your topics right now. It only makes a list: nothing here writes,
// makes or uploads a video. It reads titles, public counts and the address of YouTube's own small
// picture, never a description or a clip, and other people's titles are shown as evidence only.
// trend-names.js makes each group readable, and trend-make.js turns one into a draft when asked.
//
// YouTube's API rules (read December 28, 2026) shape three things here:
// - Section III.E.4.h: no new figures worked out from theirs unless YouTube approved the project
//   for it. So the list shows and sorts by the counts as they come. "Views in an hour" and "times
//   its subscribers" run only with trendRatios, which is off until YouTube has said yes.
// - Section III.E.4: public data may be kept for 30 days at most. It is deleted after 7 here.
// - Quota: 100 searches a day in a bucket of their own, 10,000 units for the rest.
import { youtube as youtubeApi } from '@googleapis/youtube';
import { loadSettings, saveSettings } from './config.js';
import { htmlToText } from './research.js';
import { alive } from './lock.js';
import { AUTO, pickLook, recentLooks } from './looks.js';
import { alike, checkName, isForeign, NAMES, namesPrompt, plainName, split, topicName, wordsOf } from './trend-names.js';
import { readChannel, STARTERS, suggestTopics } from './trend-topics.js';
import { freeWriter, whyNot } from './writers.js';
import { ownerOf } from './owner.js';
import { getAuth } from './youtube-auth.js';
import { plain as decoded } from './youtube-says.js';
import { Logger, UserError } from './logger.js';

export { checkName, namesPrompt, wordsOf };
const log = new Logger('trends');
const HOUR = 3600000; const DAY = 24 * HOUR;
export const MAX_TOPICS = 8; export const SEARCHES = 100; const UNITS = 10000;
export const FRESH = 3 * HOUR; const WINDOW = 7 * DAY; const KEEP = 7 * DAY; const FLOOR = 2000; const ROWS = 20; const NAMED = 12; const LONG = 4; const PATIENCE = 110000; const MODEL_WAIT = 28000; // for one question, and for one model before the next is tried
// Not topics, so they start with a colon: Google's list of top searches, and what your own channel says it is about.
export const GOOGLE = ':google'; const CHANNEL = ':channel'; const DRAFTED = ':drafted';

const ready = new WeakSet();
function open(db) {
  if (!ready.has(db)) { db.db.exec('CREATE TABLE IF NOT EXISTS trend_looks (topic TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS trend_names (video TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS trend_calls (day TEXT PRIMARY KEY, searches INTEGER NOT NULL DEFAULT 0, units INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS trend_now (one INTEGER PRIMARY KEY CHECK (one = 1), stage TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 0, pid INTEGER NOT NULL, at INTEGER NOT NULL);'); ready.add(db); }
  return db.db;
}
export const TRANSCRIPT = ':transcript:'; // one that the owner pasted, for one video
export function forgetOld(db, now = Date.now()) { const d = open(db); d.prepare(`DELETE FROM trend_looks WHERE topic LIKE '${TRANSCRIPT}%' AND at < ?`).run(now - DAY); for (const t of ['trend_looks', 'trend_names']) d.prepare(`DELETE FROM ${t} WHERE at < ?`).run(now - KEEP); d.prepare('DELETE FROM trend_calls WHERE day < ?').run(quotaDay(now - 7 * DAY));
  // A draft remembers which video its row came from, so the list can say it was made. That goes too.
  d.prepare("UPDATE videos SET details = json_remove(details, '$.trend.key', '$.plan.trend.key') WHERE created_at < ? AND coalesce(json_extract(details, '$.trend.key'), json_extract(details, '$.plan.trend.key')) IS NOT NULL").run(new Date(now - KEEP).toISOString()); }
export const keepLook = (db, topic, at, data) => { open(db).prepare('INSERT OR REPLACE INTO trend_looks VALUES (?, ?, ?)').run(topic, at, JSON.stringify(data)); };
export const looks = (db) => new Map(open(db).prepare('SELECT * FROM trend_looks').all().map((r) => [r.topic, { at: r.at, data: JSON.parse(r.data) }]));

// What is going on right now, kept in the file because a look can run in the page's program or in
// a job of its own. A program that stopped halfway leaves a line behind, and that one doesn't count.
export function working(db) { const row = open(db).prepare('SELECT * FROM trend_now').get(); return row && alive(row.pid) && Date.now() - row.at < 6 * 60000 ? { stage: row.stage, pending: row.pending } : null; }
export function start(db) { const d = open(db); if (!working(db)) d.exec('DELETE FROM trend_now'); return d.prepare('INSERT OR IGNORE INTO trend_now VALUES (1, ?, 0, ?, ?)').run('asking', process.pid, Date.now()).changes === 1; }
export const nowAt = (db, stage, pending = 0) => open(db).prepare('UPDATE trend_now SET stage = ?, pending = ?, at = ?').run(stage, pending, Date.now());
export const finished = (db) => open(db).exec('DELETE FROM trend_now');
export const draftedAt = (db) => looks(db).get(DRAFTED)?.at ?? null; export const markDrafted = (db, now = Date.now()) => keepLook(db, DRAFTED, now, 1);

/* the daily count. YouTube starts over at midnight in California. */
const california = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
export const quotaDay = (now) => california.format(now);
export function resetsAt(now) { let t = Math.floor(now / HOUR) * HOUR; const today = quotaDay(now); do t += HOUR; while (quotaDay(t) === today); return t; }
export function searchesLeft(db, now = Date.now()) { return Math.max(0, SEARCHES - (open(db).prepare('SELECT searches FROM trend_calls WHERE day = ?').get(quotaDay(now))?.searches ?? 0)); }
export const usedUp = (now) => new UserError(`Today's YouTube searches are used up. They start over at ${new Date(resetsAt(now)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. What was found before stays here until then.`, 'trends_quota');
// Counted before the call, so a crash or an error can't make the count too low.
export function count(db, kind, now) {
  const day = quotaDay(now); open(db).prepare('INSERT OR IGNORE INTO trend_calls (day) VALUES (?)').run(day);
  if (open(db).prepare(`UPDATE trend_calls SET ${kind} = ${kind} + 1 WHERE day = ? AND ${kind} < ?`).run(day, kind === 'searches' ? SEARCHES : UNITS).changes !== 1) throw usedUp(now);
}

/* what went wrong, in words with a next step */
export function explain(error, db, now) {
  if (error instanceof UserError) return error; const body = error.response?.data; const google = typeof body?.error === 'object' ? body.error : null; const why = google?.errors?.[0]?.reason ?? ''; const status = error.response?.status ?? error.status;
  if (body?.error === 'invalid_grant' || /invalid_grant/.test(error.message) || status === 401) return new UserError('Your YouTube sign-in has run out. Open Setup and press Sign in to YouTube again.', 'not_signed_in');
  if (['quotaExceeded', 'dailyLimitExceeded'].includes(why)) { open(db).prepare('UPDATE trend_calls SET searches = ? WHERE day = ?').run(SEARCHES, quotaDay(now)); return usedUp(now); } // another program may share the project
  if (why === 'accessNotConfigured' || /SERVICE_DISABLED|has not been used in project|it is disabled/.test(JSON.stringify(google ?? ''))) return new UserError('YouTube Data API v3 isn\'t turned on in your Google project. Open Setup, go to YouTube and press Enable in step 2. Wait a few minutes, then look again.', 'no_client');
  if (['rateLimitExceeded', 'userRateLimitExceeded'].includes(why) || status === 429) return new UserError('YouTube says that was too many questions in a row. Wait a minute, then look again.', 'trends_wait');
  if (['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'].includes(why)) return new UserError('Your sign-in doesn\'t cover this. Open Setup, sign in to YouTube again and tick both boxes.', 'not_signed_in');
  if (status) return new UserError(`YouTube answered ${status}: ${decoded(google?.message ?? error.message).slice(0, 200)} Try again in a few minutes.`, 'trends_failed');
  const code = String(error.cause?.code ?? error.code ?? ''); if (/^(E[A-Z_]+|UND_ERR\w*)$/.test(code) || ['AbortError', 'TimeoutError'].includes(error.name) || /fetch failed|network|timeout/i.test(error.message)) return new UserError('YouTube couldn\'t be reached. Check your internet and look again.', 'trends_offline');
  throw error; // a mistake in this program, not in the answer
}

/* reading YouTube */
const number = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const seconds = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? ''); return m && m.slice(1).some(Boolean) ? (m[1] ?? 0) * 86400 + (m[2] ?? 0) * 3600 + (m[3] ?? 0) * 60 + Number(m[4] ?? 0) : null; };
const batches = (list) => Array.from({ length: Math.ceil(list.length / 50) }, (_, i) => list.slice(i * 50, i * 50 + 50));
export const ONCE = { retry: false, timeout: 20000 }; // a silent second try would use quota nobody counted
export const plain = (s, max) => String(s ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const picture = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && u.host === 'i.ytimg.com' ? u.href : null; } catch { return null; } };

// "any" keeps videos of any age, for YouTube's own charts. Videos made for kids are always left out:
// they may not be looked at the same way, and this bot doesn't make any.
export async function readVideos(youtube, db, now, ids, { any = false } = {}) {
  const items = []; const subscribers = new Map();
  // "fields" leaves out descriptions and tags, so they never reach this PC. Of the picture only the address comes along.
  for (const id of batches(ids)) { count(db, 'units', now); const { data } = await youtube.videos.list({ part: ['snippet', 'statistics', 'contentDetails', 'liveStreamingDetails', 'status'], id, fields: 'items(id,status/madeForKids,snippet(title,categoryId,channelId,channelTitle,publishedAt,liveBroadcastContent,defaultLanguage,defaultAudioLanguage,thumbnails/medium/url),statistics/viewCount,contentDetails/duration,liveStreamingDetails(scheduledStartTime,actualStartTime))' }, ONCE); items.push(...(data.items ?? [])); }
  const good = items.filter((v) => { const at = Date.parse(v.snippet?.publishedAt); const live = v.liveStreamingDetails || !['none', undefined].includes(v.snippet?.liveBroadcastContent); return /^[\w-]{11}$/.test(v.id) && !live && v.status?.madeForKids !== true && at <= now && (any || at > now - WINDOW - DAY) && number(v.statistics?.viewCount) >= FLOOR; });
  for (const id of batches([...new Set(good.map((v) => v.snippet.channelId).filter(Boolean))])) { count(db, 'units', now); const { data } = await youtube.channels.list({ part: ['statistics'], id, fields: 'items(id,statistics(subscriberCount,hiddenSubscriberCount))' }, ONCE); for (const c of data.items ?? []) subscribers.set(c.id, c.statistics?.hiddenSubscriberCount ? null : number(c.statistics?.subscriberCount)); }
  return new Map(good.map((v) => [v.id, { id: v.id, title: plain(v.snippet.title, 200), channel: plain(v.snippet.channelTitle, 100), posted: Date.parse(v.snippet.publishedAt), views: number(v.statistics.viewCount), subscribers: subscribers.get(v.snippet.channelId) ?? null, seconds: seconds(v.contentDetails?.duration), thumb: picture(v.snippet.thumbnails?.medium?.url), audio: v.snippet.defaultAudioLanguage ?? null, text: v.snippet.defaultLanguage ?? null, ...(v.snippet.categoryId ? { category: String(v.snippet.categoryId) } : {}) }]));
}

// Google's own feed of top searches. Its help page offers it as an export and asks for the
// source to be named. With each search come its size, when it started, and up to three news pages that say
// what it's about: their title, their paper and their address. Those go after 7 days, like everything here.
const newsAt = (url) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.href : null; } catch { return null; } };
const newsIn = (item) => [...item.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/g)].slice(0, 3).map(([, n]) => { const of = (tag, max) => plain(htmlToText(new RegExp(`<ht:news_item_${tag}>([\\s\\S]*?)</ht:news_item_${tag}>`).exec(n)?.[1] ?? ''), max); return { title: of('title', 200), paper: of('source', 80), url: newsAt(of('url', 1000)) }; }).filter((n) => n.title);
export async function readGoogle(region, fetchImpl) {
  const r = await fetchImpl(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(region)}`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`Google Trends answered ${r.status}`); const xml = (await r.text()).slice(0, 2_000_000);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 50).map(([, item]) => ({ term: plain(htmlToText(/<title>([\s\S]*?)<\/title>/.exec(item)?.[1] ?? ''), 100), size: /<ht:approx_traffic>\s*([\d,.]+[KM]?\+?)\s*</.exec(item)?.[1] ?? null, since: Date.parse(/<pubDate>([^<]*)</.exec(item)?.[1] ?? '') || null, news: newsIn(item) })).filter((t) => t.term);
}

// Newest day first, then by views: both are YouTube's own numbers. With YouTube's approval, by pace and by how far a video outgrew its channel.
const ageBand = (v) => (v.at - v.posted < DAY ? 0 : v.at - v.posted < 3 * DAY ? 1 : 2);
const pace = (v) => v.views / Math.max(1, (v.at - v.posted) / HOUR); const reach = (v) => (v.subscribers ? v.views / v.subscribers : null);
const score = (v) => Math.log(pace(v)) + Math.log(Math.max(0.05, reach(v) ?? 1));
const order = (ratios) => (a, b) => (ratios ? score(b) - score(a) : ageBand(a) - ageBand(b) || b.views - a.views) || a.id.localeCompare(b.id);

// The same title again, but for a word: one clip on many channels. When the topic is itself a title, less is enough.
const twins = (a, b, topic) => { const both = [...a].filter((w) => b.has(w)).length; return both >= 3 && both / (a.size + b.size - both) >= (topic >= LONG ? 0.6 : 0.8); };
// Each group is held to its first and strongest video, so one odd title can't chain two subjects together.
export function group(videos, { ratios = false } = {}) {
  const groups = [];
  for (const v of [...videos].sort(order(ratios))) {
    const own = wordsOf(v.topic); const words = new Set([...wordsOf(v.title)].filter((w) => !own.has(w)));
    const all = wordsOf(v.title); const home = groups.find((g) => (words.size > 1 && g.words.size > 1 && alike(g.words, words)) || twins(g.all, all, own.size)); if (home) home.videos.push(v); else groups.push({ topic: v.topic, words, all, videos: [v] });
  }
  return groups;
}

const amount = (n) => n.toLocaleString('en-US');
export function ageText(ms) { const h = Math.floor(ms / HOUR); if (h < 1) return 'less than an hour'; if (h < 48) return h === 1 ? '1 hour' : `${h} hours`; return `${Math.floor(h / 24)} days`; }
export function whyHot(v, { ratios = false } = {}) {
  const age = ageText(v.at - v.posted); if (ratios) { const times = reach(v); return `${amount(v.views)} views in ${age}${times >= 1.5 ? `, ${times < 10 ? Number(times.toFixed(1)) : amount(Math.round(times))} times its channel's subscribers` : v.subscribers === null ? '. Its channel\'s subscribers are not known' : `, on a channel with ${amount(v.subscribers)} subscribers`}.`; }
  return `${amount(v.views)} views, ${age} after it went up. ${v.subscribers === null ? 'How many subscribers its channel has is not known.' : `Its channel has ${amount(v.subscribers)} subscribers.`}`;
}

/* names for the rows */
const answer = (text) => JSON.parse(String(text).replace(/^\s*```(?:json)?|```\s*$/g, ''));
const keepNames = (db, rows, text, now) => { const put = open(db).prepare('INSERT OR REPLACE INTO trend_names VALUES (?, ?, ?)'); let n = 0; const all = answer(text)?.subjects; for (const e of Array.isArray(all) ? all : []) { const row = rows[Number(e?.n) - 1]; const name = row && checkName(e, row); if (!name) continue; n += 1; for (const id of row.ids) put.run(id, now, JSON.stringify(name)); } return n; };
// Up to 12 rows a question, all asked at once, and each has its own wait. So a slow one doesn't use up the
// time of the next, and the whole of it never takes longer than one wait. Rows that already have a name are
// left alone, and one that has none is asked about again on the next look. A late answer is still kept.
const unnamed = new WeakMap(); const forgotten = new WeakMap(); // why some rows still go by a title, and how often the names were thrown away
const TITLES = ' You can use them as they are, and the next look tries those again.';
const SLOW = { slow: 'The AI writer took too long to name some subjects, so they go by a video\'s title for now.', busy: 'Google\'s AI is too busy right now to name some subjects, so they go by a video\'s title.' };
function notNamed(db, error) {
  const { why, text } = whyNot(error); const said = `${SLOW[why] ?? `${text} Until then, some subjects below come from the strongest title.`}${TITLES}`; unnamed.set(db, said);
  log.info('Some subjects on Trends go by a video\'s title for now. The next look tries to name them again.', why === 'odd' ? error : { answer: error.message }); return said; // the exact answer goes in the log file only
}
// Gives back { done } as soon as the question is on its way, or null when there is nothing to ask. "done" never fails: it says what the page should say, or null.
export async function nameThem(db, rows, { now, fetchImpl, pick, language, about = '', patience = PATIENCE }) {
  unnamed.delete(db); const left = rows.filter((r) => r.by === 'title'); if (!left.length) return null; let writer;
  try { writer = await pick({ fetchImpl }); } catch (error) { return { done: Promise.resolve(notNamed(db, error)) }; } if (!writer) return null;
  let waiting = left.length; nowAt(db, 'naming', waiting); const times = forgotten.get(db); const each = Math.max(1, Math.floor(Math.min(MODEL_WAIT, patience / 3)));
  const name = async (some) => {
    let timer; try {
      const asked = Promise.resolve(writer(namesPrompt(some, language, about), NAMES, { fetchImpl, quick: true, small: true, timeout: patience, each })).then(({ text }) => { if (forgotten.get(db) === times) keepNames(db, some, text, now); });
      asked.catch(() => {}); // it may still fail after nobody waits for it anymore
      await Promise.race([asked, new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('no answer in time'), { why: 'slow' })), patience); })]); return null;
    } catch (error) { return error; } finally { clearTimeout(timer); waiting -= some.length; nowAt(db, 'naming', waiting); }
  };
  const parts = Array.from({ length: Math.ceil(left.length / NAMED) }, (_, i) => left.slice(i * NAMED, (i + 1) * NAMED));
  return { done: Promise.all(parts.map(name)).then((all) => { const wrong = all.filter(Boolean); return wrong.length ? notNamed(db, wrong.find((e) => whyNot(e).why === 'key') ?? wrong[0]) : null; }) };
}

// What the bot takes when it picks by itself. A row that isn't about the channel, or that holds nothing
// to tell, is never one of them. The rest goes by how well it fits and how much there is to tell, both
// judged from the words of the titles. YouTube's own order, newest and most watched, settles a tie.
export const isOff = (r) => (r?.fits ?? 3) < 2 || (r?.pull ?? 3) < 1;
const worth = (r) => (r.by === 'ai' ? 10 : 0) + (r.fits ?? 2) * 2 + (r.pull ?? 1.5) * 1.5;
// all: with the fact check off nothing is left out, and those rows only come last.
export const bestFirst = (rows, { all = false } = {}) => rows.filter((r) => !r.made && (all || !isOff(r))).map((r, i) => ({ r, i })).sort((a, b) => (isOff(a.r) - isOff(b.r)) || worth(b.r) - worth(a.r) || a.i - b.i).map(({ r }) => r);
// After the owner changed what the channel is about, everything has to be judged again.
export const forgetNames = (db) => { forgotten.set(db, (forgotten.get(db) ?? 0) + 1); open(db).exec('DELETE FROM trend_names'); }; // an answer still on its way was judged the old way, so it isn't kept

// A topic that is really one video's title finds only that video. These are wider words to look for in its place.
function wider(topic) { const said = topic.normalize('NFKC').split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/[\u2019']s$/iu, '')); const names = []; let run = []; said.forEach((w, i) => { if (i && /^\p{Lu}/u.test(w) && wordsOf(w).size) run.push(w); else { if (run.length) names.push(run.join(' ')); run = []; } }); if (run.length) names.push(run.join(' ')); const caps = said.filter((w) => /^\p{Lu}/u.test(w)).length; const words = said.filter((w) => wordsOf(w).size); return [...new Set([...(caps < said.length * 0.7 ? names : []), words.slice(0, 2).join(' ')])].filter((t) => t && wordsOf(t).size < LONG).slice(0, 3); }

/* the list */
export function already(db) {
  const made = db.videos().filter((v) => v.status !== 'failed').map((v) => ({ words: wordsOf(v.title), title: v.title, at: v.created_at, key: v.details?.trend?.key ?? v.details?.plan?.trend?.key })); const waiting = db.topics().filter((t) => t.status === 'waiting').map((t) => ({ words: wordsOf(t.topic), title: t.topic, at: null }));
  // The words of the topic itself are on every row, so they say nothing about which one was made.
  const close = (a, b, own) => { const [x, y] = [a, b].map((s) => new Set([...s].filter((w) => !own.has(w)))); return x.size && y.size ? (Math.min(x.size, y.size) > 1 || x.size === y.size) && alike(x, y, 0.6) : !x.size && !y.size && alike(a, b, 0.6); };
  return (row) => { const own = wordsOf(row.topic); const about = [row.subject, ...row.examples.map((v) => v.title)].map(wordsOf); const hit = made.find((m) => m.key && row.examples.some((v) => v.id === m.key)) ?? [...made, ...waiting].find((m) => about.some((a) => close(a, m.words, own))); return hit ? { title: hit.title, at: hit.at } : null; };
}
export const cleanTopics = (list) => { const seen = new Map(); for (const t of Array.isArray(list) ? list : []) { const s = plain(t, 60).replace(/^[:\s]+/, ''); if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s); } return [...seen.values()].slice(0, MAX_TOPICS); };

function listed({ db, now, settings }) {
  forgetOld(db, now); const topics = cleanTopics(settings.trendTopics); const ratios = settings.trendRatios === true; const had = looks(db); const seen = new Set(); const videos = []; let foreign = 0;
  const names = namesIn(db);
  for (const topic of topics) for (const v of had.get(topic)?.data ?? []) if (!seen.has(v.id)) { seen.add(v.id); if (isForeign(v, settings.language)) foreign += 1; else videos.push({ ...v, topic, at: had.get(topic).at }); }
  const called = new Map(topics.map((t) => [t, topicName(t, videos.filter((v) => v.topic === t).map((v) => v.title))])); const before = already(db); const mine = settings.trendLook === 'mine' && settings.theme !== AUTO; const recent = recentLooks(db.videos());
  const rows = group(videos, { ratios }).slice(0, ROWS).map((g) => rowOf(g, { names, called: called.get(g.topic), mine, recent, settings, before, ratios }));
  return { rows, had, topics, ratios, foreign };
}
// The names the AI writer gave, by video.
export const namesIn = (db) => new Map(open(db).prepare('SELECT video, data FROM trend_names').all().map((r) => [r.video, JSON.parse(r.data)]).filter(([, n]) => n.v === 2)); // names from 2.4 had no takes or style, so they are asked for again. Ones from before 2.7 have no "fits", and that counts as not known
// One row of any list: the group's strongest video, a name, a feel, and what the maker needs later ("more").
export function rowOf(g, { names, called, mine = false, recent = [], settings, before, ratios = false }) {
    const examples = g.videos.slice(0, 3); const name = g.videos.map((v) => names.get(v.id)).find(Boolean); const rules = plainName({ topic: g.topic, called, examples }); const { style, length, takes, claim, search, questions } = name ?? rules;
    const row = { key: examples[0].id, topic: g.topic, subject: name?.subject ?? rules.subject, by: name?.subject ? 'ai' : 'title', takes, style, fits: name?.fits ?? null, pull: name?.pull ?? null, off: isOff(name), look: mine ? settings.theme : pickLook({ title: name?.subject ?? rules.subject, topic: g.topic, style, recent, settings }).id, length, why: whyHot(examples[0], { ratios }), count: g.videos.length, examples: examples.map(({ topic: _, at, audio, text, category, ...v }) => ({ thumb: null, ...v })) };
    return { ...row, made: before(row), more: { called, claim, search, questions, ids: g.videos.map((v) => v.id), titles: g.videos.map((v) => v.title) } };
}
export function listTrends({ db, now = Date.now(), settings = loadSettings(), full = false }) {
  const { rows, had, topics, ratios, foreign } = listed({ db, now, settings }); const doing = working(db);
  const open_ = rows.filter((r) => !r.made); const pick = bestFirst(rows, { all: settings.factCheck === 'off' })[0]?.key ?? null;
  const times = topics.map((t) => had.get(t)?.at).filter(Boolean); const about = topics.map(wordsOf); const google = had.get(GOOGLE);
  return { topics, max: MAX_TOPICS, auto: settings.trendTopicsBy === 'channel' && topics.length > 0, daily: settings.trendDaily === true, autoDraft: settings.trendAutoDraft === true, watch: settings.trendWatch === true, ratios,
    rows: full ? rows : rows.map(({ more, ...r }) => r), pick, hidden: { language: foreign }, about: ownerOf(settings).about, looked: times.length ? Math.min(...times) : null, fresh: topics.length > 0 && topics.every((t) => had.has(t) && now - had.get(t).at < FRESH), empty: topics.filter((t) => had.get(t)?.data.length === 0), narrow: topics.filter((t) => wordsOf(t).size >= LONG).map((topic) => ({ topic, instead: wider(topic).filter((w) => !topics.includes(w)) })), waiting: topics.filter((t) => !had.has(t)),
    suggest: suggestTopics({ channel: had.get(CHANNEL)?.data, videos: db.videos(), have: topics }), starters: STARTERS,
    google: google ? { of: google.data.length, terms: google.data.filter((t) => { const w = wordsOf(t.term); return about.some((a) => [...a].some((x) => w.has(x))); }).slice(0, 6).map(({ term, size }) => ({ term, size })) } : null, left: searchesLeft(db, now), of: SEARCHES, resets: resetsAt(now), busy: Boolean(doing), stage: doing?.stage ?? null, pending: doing?.pending ?? 0, later: !doing && rows.some((r) => r.by === 'title') ? unnamed.get(db) ?? null : null };
}

// Your own channel's keywords, read once a week. They fill the topic list by themselves only while
// nobody has touched it, and only with words the owner gave their channel.
const FILL = 4; const untouched = (s) => !s.trendTopicsBy ? cleanTopics(s.trendTopics).length === 0 : s.trendTopicsBy === 'channel';
export async function suggestFromChannel({ db, now = Date.now(), youtube }) {
  if (looks(db).has(CHANNEL)) return null; youtube ??= youtubeApi({ version: 'v3', auth: getAuth() });
  try { count(db, 'units', now); keepLook(db, CHANNEL, now, await readChannel(youtube, ONCE)); } catch (error) { const said = explain(error, db, now); log.warn(`Your channel's keywords didn't load: ${said.message}`); return said; }
  const settings = loadSettings(); if (!untouched(settings)) return null; const { topics, from } = suggestTopics({ channel: looks(db).get(CHANNEL).data, videos: [], have: [] });
  if (from === 'channel') saveSettings({ trendTopics: topics.slice(0, FILL), trendTopicsBy: 'channel' }); return null;
}

// One look. Topics read in the last 3 hours are left alone unless "again" is true. With "names" it
// asks YouTube nothing and only names the rows that still go by a title. Without "wait" the list comes
// back at once, and the names follow in the background: listTrends has them when they are there.
export async function findTrends({ db, topics, again = false, names = false, full = false, now = Date.now(), settings, youtube, fetchImpl = fetch, pick = freeWriter, patience, wait = true }) {
  if (!start(db)) throw new UserError('Still looking. Wait a moment.', 'busy'); const notes = []; let problem = null; let all; let naming = null;
  try {
    all = topics ? { ...(settings ?? loadSettings()), trendTopics: topics } : settings ?? loadSettings(); if (!settings && !topics && !names && untouched(all)) { problem = await suggestFromChannel({ db, now, youtube }); all = loadSettings(); }
    const list = cleanTopics(all.trendTopics); if (!list.length) throw problem ?? new UserError('Add a topic first. Pick one from the ideas, or type your own.', 'no_topics'); problem = null;
    forgetOld(db, now); const had = looks(db); const old = (t) => had.get(t)?.at ?? 0; const due = names ? [] : list.filter((t) => again || now - old(t) >= FRESH).sort((a, b) => old(a) - old(b));
    if (due.length) try {
      youtube ??= youtubeApi({ version: 'v3', auth: getAuth() }); const left = searchesLeft(db, now); if (!left) throw usedUp(now); if (left < due.length) notes.push(`Only ${left} of ${due.length} topics fit in today's searches.`);
      const found = new Map();
      for (const topic of due.slice(0, left)) {
        // A search that fails halfway keeps what the ones before it found.
        try { count(db, 'searches', now); const { data } = await youtube.search.list({ part: ['snippet'], fields: 'items/id/videoId', q: topic, type: ['video'], order: 'viewCount', publishedAfter: new Date(now - WINDOW).toISOString(), relevanceLanguage: all.language || 'en', regionCode: all.region || 'US', maxResults: 25 }, ONCE); found.set(topic, (data.items ?? []).map((i) => i.id?.videoId).filter(Boolean)); } catch (error) { problem = explain(error, db, now); break; }
      }
      const videos = found.size ? await readVideos(youtube, db, now, [...new Set([...found.values()].flat())]) : new Map(); nowAt(db, 'asking'); for (const [topic, ids] of found) keepLook(db, topic, now, ids.map((id) => videos.get(id)).filter(Boolean));
    } catch (error) { problem = explain(error, db, now); }
    if (!problem && !names && (again || now - old(GOOGLE) >= FRESH)) try { keepLook(db, GOOGLE, now, await readGoogle(all.region || 'US', fetchImpl)); } catch (error) { log.warn(`Google's top searches didn't load: ${error.message}`); notes.push('Google\'s list of top searches didn\'t load this time.'); }
    // Also when a search went wrong: what was found before still needs a name.
    naming = await nameThem(db, listed({ db, now, settings: all }).rows.map((r) => ({ ...r, called: r.more.called, ids: r.more.ids })), { now, fetchImpl, pick, language: all.language, about: ownerOf(all).about, patience }); if (naming && wait) { const said = await naming.done; if (said) notes.push(said); }
  } finally { if (!naming || wait) finished(db); else naming.done.finally(() => finished(db)).catch((error) => { log.info('The bot closed before the subjects on Trends had names. The next look names them.', { answer: error.message }); }); }
  if (problem) log.warn(problem.message); return { ...listTrends({ db, now, settings: all, full }), notes, problem: problem && { text: problem.message, setup: ['no_client', 'not_signed_in'].includes(problem.code) } };
}

// Your own point makes a video yours, so it is asked for, but not needed: without one, the first
// idea of the row is used. The facts have to come from somewhere else than a video.
const isVideo = (host) => /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com|instagram\.com)$/i.test(host);
export function checkPages(sources) {
  return (Array.isArray(sources) ? sources : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 20).map((s) => { let url; try { url = new URL(s); } catch { throw new UserError(`"${s.slice(0, 100)}" isn't a full web address. Start it with https://`); } if (!/^https?:$/.test(url.protocol)) throw new UserError(`"${s.slice(0, 100)}" isn't a web page.`); if (isVideo(url.hostname)) throw new UserError('The facts can\'t come from another video. Use an article or an official page.'); return url.href; });
}
export function checkSubject(subject) {
  const topic = plain(subject, 300); if (!split(topic).length) throw new UserError('Type what the video is about.'); if (/https?:|www\.|(youtu\.be|youtube|tiktok|instagram)\.?\w*\//i.test(topic)) throw new UserError('That is a link. Type the idea in your own words, because I can\'t read videos on other sites.'); return topic;
}
export function checkTake({ subject, angle, sources = [], ideas = [] } = {}) {
  const topic = checkSubject(subject); return { topic, angle: (String(angle ?? '').trim() || ideas[0] || '').slice(0, 2000), sources: checkPages(sources) };
}
