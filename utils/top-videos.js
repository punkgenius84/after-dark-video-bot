// Two more lists on Trends: the top videos on broad subjects, and what people search for on Google.
// Both end in the same rows as your own topics, so one press makes a video of your own on it.
//
// What the lists are, and what they are not:
// - YouTube gives programs no list of the top videos of all of YouTube. Since July 21, 2025 its own
//   "mostPopular" chart holds only trending music, movies and gaming (its revision history). So this
//   searches broad subjects for the most watched videos of the last days, and says that on the page.
// - The most searched words on YouTube aren't given to programs either. Google's Trends API was still
//   for invited testers when this was written, so the page links to Google Trends set to YouTube.
// - YouTube's rules don't allow working new figures out of its numbers, or mixing them with others into
//   one. So a Google search shows the videos that go with it beside it, and never gets a score.
import { createHash } from 'node:crypto';
import { youtube as youtubeApi } from '@googleapis/youtube';
import { youtubeAnalytics as analyticsApi } from '@googleapis/youtubeanalytics';
import { loadSettings } from './config.js';
import { AUTO, recentLooks } from './looks.js';
import { ownerOf } from './owner.js';
import { already, cleanTopics, count, explain, finished, forgetOld, FRESH, GOOGLE, group, keepLook, looks, nameThem, namesIn, nowAt, ONCE, plain, readGoogle, readVideos, resetsAt, rowOf, SEARCHES, searchesLeft, start, usedUp, working } from './trends.js';
import { isForeign, topicName, wordsOf } from './trend-names.js';
import { freeWriter } from './writers.js';
import { getAuth } from './youtube-auth.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('trends'); const HOUR = 3600000; const DAY = 24 * HOUR;
export const TOP_FRESH = 6 * HOUR; const SINCE = 3 * DAY; const EACH = 6; const SHORTEST = 15; const ANALYTICS_DAYS = 28;
// Eight searches, and never more for one press. "|" means "or" in a YouTube search.
export const SUBJECTS = [
  { id: 'news', name: 'News', q: 'news|politics', category: '25' }, { id: 'money', name: 'Money', q: 'money|investing|economy|business' }, { id: 'tech', name: 'Tech', q: 'tech|AI|gadgets', category: '28' }, { id: 'science', name: 'Science', q: 'science|space|physics|discovery' },
  { id: 'crime', name: 'True crime', q: 'true crime|scam|murder case|cold case' }, { id: 'howto', name: 'How-to', q: 'how to|diy|fix|build', category: '26' }, { id: 'sports', name: 'Sports', q: 'explained|story|interview', category: '17' }, { id: 'people', name: 'Entertainment', q: 'explained|story|documentary|interview', category: '24' },
];
// YouTube's own three charts. A song or a film can only be watched: there is nothing in it this bot could make one like.
export const CHARTS = [{ id: 'gaming', name: 'Gaming chart', category: '20' }, { id: 'movies', name: 'Movies chart', category: '1', watch: true }, { id: 'music', name: 'Music chart', category: '10', watch: true }];
const SONGS = new Set(['1', '10', '18', '30', '44']); // film, music, short movies, movies, trailers
const CLIP = /\b(?:official (?:music |lyric |hd )?(?:video|audio|trailer|teaser)|lyrics?|music video|teaser|trailer|full (?:match|game|movie|episode|fight)|(?:match|game|extended|full) highlights|highlights|karaoke|live ?stream|gameplay)\b/i;
export const canImitate = (v) => !SONGS.has(v.category) && !CLIP.test(v.title) && !(v.seconds !== null && v.seconds < SHORTEST);
const TOP = ':top:'; const CHART = ':chart:'; const TYPED = ':typed'; // what people typed to find your own videos

/* reading */
async function ask(youtube, db, now, s, all) {
  count(db, 'searches', now); const { data } = await youtube.search.list({ part: ['snippet'], fields: 'items/id/videoId', q: s.q, type: ['video'], order: 'viewCount', publishedAfter: new Date(now - SINCE).toISOString(), relevanceLanguage: all.language || 'en', regionCode: all.region || 'US', safeSearch: 'moderate', maxResults: 50, ...(s.category ? { videoCategoryId: s.category } : {}) }, ONCE); return (data.items ?? []).map((i) => i.id?.videoId).filter(Boolean);
}
async function chartOf(youtube, db, now, c, all) { count(db, 'units', now); const { data } = await youtube.videos.list({ part: ['id'], chart: 'mostPopular', regionCode: all.region || 'US', videoCategoryId: c.category, maxResults: 20, fields: 'items/id' }, ONCE); return (data.items ?? []).map((i) => i.id).filter(Boolean); }

// One look at the top videos. Read again after 6 hours, or when "again" is asked for.
async function readTop({ db, now, all, again, youtube }) {
  const had = looks(db); const old = (k) => had.get(k)?.at ?? 0; const due = SUBJECTS.filter((s) => again || now - old(TOP + s.id) >= TOP_FRESH).sort((a, b) => old(TOP + a.id) - old(TOP + b.id)); const notes = []; let problem = null; if (!due.length) return { notes, problem };
  const left = searchesLeft(db, now); if (!left) throw usedUp(now); if (left < due.length) notes.push(`Only ${left} of ${due.length} subjects fit in today's searches.`); const found = new Map();
  for (const s of due.slice(0, left)) try { found.set(s.id, await ask(youtube, db, now, s, all)); } catch (error) { problem = explain(error, db, now); break; }
  const videos = found.size ? await readVideos(youtube, db, now, [...new Set([...found.values()].flat())]) : new Map(); for (const [id, ids] of found) keepLook(db, TOP + id, now, ids.map((v) => videos.get(v)).filter(Boolean));
  if (!problem) for (const c of CHARTS) try { const ids = await chartOf(youtube, db, now, c, all); const got = ids.length ? await readVideos(youtube, db, now, ids, { any: true }) : new Map(); keepLook(db, CHART + c.id, now, ids.map((v) => got.get(v)).filter(Boolean)); } catch (error) { const said = explain(error, db, now); log.warn(`YouTube's ${c.name.toLowerCase()} didn't load: ${said.message}`); keepLook(db, CHART + c.id, now, had.get(CHART + c.id)?.data ?? []); }
  return { notes, problem };
}

/* the rows */
const context = (db, settings) => ({ names: namesIn(db), mine: settings.trendLook === 'mine' && settings.theme !== AUTO, recent: recentLooks(db.videos()), settings, before: already(db) });
// The list isn't about your channel, so that is no reason to pass one over here. Nothing to tell still is.
const open = (row) => ({ ...row, off: (row.pull ?? 3) < 1, fits: null });
function topRows(db, now, settings) {
  const had = looks(db); const seen = new Set(); const with_ = context(db, settings); let clips = 0; let foreign = 0; const rows = [];
  for (const s of SUBJECTS) {
    const { at, data = [] } = had.get(TOP + s.id) ?? {}; const list = []; for (const v of data) { if (seen.has(v.id)) continue; seen.add(v.id); if (isForeign(v, settings.language)) foreign += 1; else if (!canImitate(v)) clips += 1; else list.push({ ...v, topic: s.name, at }); }
    for (const g of group(list).sort((a, b) => b.videos[0].views - a.videos[0].views).slice(0, EACH)) rows.push({ ...open(rowOf(g, with_)), list: 'top', of: s.id });
  }
  rows.sort((a, b) => b.examples[0].views - a.examples[0].views);
  for (const c of CHARTS) for (const v of (had.get(CHART + c.id)?.data ?? []).slice(0, 10)) { const row = rowOf({ topic: c.name, videos: [{ ...v, topic: c.name, at: had.get(CHART + c.id).at }] }, with_); rows.push({ ...open(row), key: `${CHART.slice(1)}${v.id}`, list: 'top', of: c.id, ...(c.watch || !canImitate(v) ? { watch: true } : {}) }); }
  return { rows, clips, foreign };
}

const keyOf = (term) => `google:${createHash('sha256').update(term.toLowerCase()).digest('hex').slice(0, 12)}`;
function googleRows(db, now, settings) {
  const had = looks(db); const google = had.get(GOOGLE); if (!google) return []; const with_ = context(db, settings); const mine = cleanTopics(settings.trendTopics).map(wordsOf);
  const top = SUBJECTS.flatMap((s) => had.get(TOP + s.id)?.data ?? []).concat(cleanTopics(settings.trendTopics).flatMap((t) => had.get(t)?.data ?? []));
  return google.data.map((t) => {
    const key = keyOf(t.term); const news = t.news ?? []; const own = wordsOf(t.term); const titles = news.length ? news.map((n) => n.title) : [t.term]; const videos = titles.map((title) => ({ id: key, title, channel: '', seconds: null, views: 0, subscribers: null, posted: google.at, at: google.at }));
    const row = open(rowOf({ topic: t.term, videos }, { ...with_, called: topicName(t.term, titles) })); const also = own.size ? [...new Map(top.filter((v) => { const w = wordsOf(v.title); return [...own].every((x) => w.has(x)); }).map((v) => [v.id, v])).values()].sort((a, b) => b.views - a.views).slice(0, 2).map(({ id, title, views, channel }) => ({ id, title, views, channel })) : [];
    return { ...row, subject: row.by === 'ai' ? row.subject : t.term, key, list: 'google', term: t.term, size: t.size, since: t.since ?? null, news, also, yours: mine.some((m) => [...m].some((w) => own.has(w))), why: '', count: news.length, examples: [], more: { ...row.more, called: row.more.called, pages: news.map((n) => n.url).filter(Boolean), titles } };
  });
}
// Any row of these two lists, with all the maker needs. Null when it isn't on one of them.
export function findRow(db, key, { now = Date.now(), settings = loadSettings() } = {}) { if (!key) return null; return (key.startsWith('google:') ? googleRows(db, now, settings) : topRows(db, now, settings).rows).find((r) => r.key === key || (r.list === 'top' && r.more.ids.includes(key))) ?? null; }

const small = (rows) => rows.map(({ more, ...r }) => r);
export function listTop({ db, now = Date.now(), settings = loadSettings() }) {
  forgetOld(db, now); const had = looks(db); const { rows, clips, foreign } = topRows(db, now, settings); const times = SUBJECTS.map((s) => had.get(TOP + s.id)?.at).filter(Boolean); const google = had.get(GOOGLE); const typed = had.get(TYPED); const doing = working(db);
  return { rows: small(rows), google: small(googleRows(db, now, settings)), subjects: SUBJECTS.map(({ id, name }) => ({ id, name })), charts: CHARTS.map(({ id, name, watch }) => ({ id, name, watch: watch === true })), hidden: { clips, language: foreign },
    looked: times.length ? Math.min(...times) : null, fresh: times.length === SUBJECTS.length && times.every((t) => now - t < TOP_FRESH), googleAt: google?.at ?? null, googleFresh: Boolean(google) && now - google.at < FRESH && google.data.every((t) => t.news), region: settings.region || 'US',
    typed: typed ? { at: typed.at, days: ANALYTICS_DAYS, words: typed.data } : null, left: searchesLeft(db, now), of: SEARCHES, resets: resetsAt(now), busy: Boolean(doing), stage: doing?.stage ?? null, pending: doing?.pending ?? 0 };
}

// What people typed on YouTube before they opened one of your videos, from your own numbers.
async function readTyped({ db, now, analytics, auth }) {
  const day = (t) => new Date(t).toISOString().slice(0, 10); analytics ??= analyticsApi({ version: 'v2', auth: auth() });
  const { data } = await analytics.reports.query({ ids: 'channel==MINE', startDate: day(now - ANALYTICS_DAYS * DAY), endDate: day(now), metrics: 'views', dimensions: 'insightTrafficSourceDetail', filters: 'insightTrafficSourceType==YT_SEARCH', sort: '-views', maxResults: 25 }, ONCE); keepLook(db, TYPED, now, (data.rows ?? []).map(([term, views]) => ({ term: plain(term, 100), views: Number(views) || 0 })).filter((t) => t.term));
}

// what: "top" for the videos, "google" for the searches. The names follow by themselves, like on the other list.
export async function lookTop({ db, what = 'top', again = false, now = Date.now(), settings, youtube, analytics, auth = getAuth, fetchImpl = fetch, pick = freeWriter, patience, wait = true, only = null }) { // what "names" with one row: only that row gets a name
  if (!start(db)) throw new UserError('Still looking. Wait a moment.', 'busy'); const all = settings ?? loadSettings(); let notes = []; let problem = null; let naming = null;
  try {
    forgetOld(db, now); if (what === 'top') try { ({ notes, problem } = await readTop({ db, now, all, again, youtube: youtube ?? youtubeApi({ version: 'v3', auth: auth() }) })); } catch (error) { problem = explain(error, db, now); }
    const had = looks(db); const google = had.get(GOOGLE); if (what === 'google') {
      if (again || !google || now - google.at >= FRESH || google.data.some((t) => !t.news)) try { keepLook(db, GOOGLE, now, await readGoogle(all.region || 'US', fetchImpl)); } catch (error) { log.warn(`Google's top searches didn't load: ${error.message}`); notes.push('Google\'s list of top searches didn\'t load this time.'); }
      if (again || !had.has(TYPED) || now - had.get(TYPED).at >= DAY) try { await readTyped({ db, now, analytics, auth }); } catch (error) { const said = error instanceof UserError ? error : null; log.info('The searches that led to your own videos didn\'t load.', { answer: error.message }); if (!said) notes.push('The searches that led to your own videos didn\'t load this time.'); }
    }
    nowAt(db, 'asking'); const rows = (only ? [only] : what === 'top' ? topRows(db, now, all).rows.filter((r) => !r.watch) : googleRows(db, now, all)).map((r) => ({ ...r, examples: r.list === 'google' ? r.more.titles.map((title) => ({ title, seconds: null })) : r.examples, called: r.more.called, ids: r.more.ids }));
    naming = await nameThem(db, rows, { now, fetchImpl, pick, language: all.language, about: ownerOf(all).about, patience }); if (naming && wait) { const said = await naming.done; if (said) notes.push(said); }
  } finally { if (!naming || wait) finished(db); else naming.done.finally(() => finished(db)).catch(() => {}); }
  if (problem) log.warn(problem.message); return { ...listTop({ db, now, settings: all }), notes, problem: problem && { text: problem.message, setup: ['no_client', 'not_signed_in'].includes(problem.code) } };
}
