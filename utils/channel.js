// What YouTube says about your own videos, laid beside what each video was saying at that moment.
//
// YouTube's rules decide the shape of this file (developer policies III.D.3, III.E.3 and III.E.4).
// Every number is shown the way YouTube gave it: no sums, no averages, no scores of our own. We mark
// places on YouTube's line and read our own script there. Advice is in words, comes from the plain
// rules in "tips", and says that it is this program's opinion. The numbers stay on this PC, go to no
// AI writer, are deleted after 30 days, and go at once when you sign out or Google says you left.
import fs from 'node:fs';
import path from 'node:path';
import { youtubeAnalytics as analyticsApi } from '@googleapis/youtubeanalytics';
import { loadSettings, saveSettings } from './config.js';
import { Logger, UserError } from './logger.js';
import { aboutLooks } from './looks.js';
import { kindOf, OPENINGS } from './openings.js';
import { parseScript, sentences } from './script-file.js';
import { changeChannel, channels, nameOf, ownerOf } from './channels.js';
import { getAuth } from './youtube-auth.js';
import { plain } from './youtube-says.js';

const log = new Logger('channel'); const DAY = 86400000; const KEEP = 30 * DAY; export const ENOUGH = 100; const MOST = 25; const GROUP = 4;
export const METRICS = ['views', 'averageViewDuration', 'averageViewPercentage', 'estimatedMinutesWatched', 'subscribersGained'];

const ready = new WeakSet();
function open(db) { if (!ready.has(db)) { db.db.exec('CREATE TABLE IF NOT EXISTS channel_numbers (youtube_id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL);'); ready.add(db); } return db.db; }
// Old numbers go, and a channel's numbers go when it's taken off or when somebody else may have signed in.
export function forgetNumbers(db, { now = Date.now(), list = channels() } = {}) {
  const d = open(db); if (!list.length) d.exec('DELETE FROM channel_numbers; DELETE FROM stats');
  else for (const v of db.videos()) if (v.youtube_id) { const c = ownerOf(v, list); if (c && !c.since) continue; d.prepare('DELETE FROM channel_numbers WHERE youtube_id = ? AND at < ?').run(v.youtube_id, c?.since ?? now + 1); d.prepare('DELETE FROM stats WHERE youtube_id = ? AND day < ?').run(v.youtube_id, c ? day(c.since) : '9'); }
  d.prepare('DELETE FROM channel_numbers WHERE at < ?').run(now - KEEP); d.prepare('DELETE FROM stats WHERE day < ?').run(day(now - KEEP));
}
const kept = (db) => new Map(open(db).prepare('SELECT * FROM channel_numbers').all().map((r) => [r.youtube_id, { at: r.at, ...JSON.parse(r.data) }]));

/* asking YouTube */
export function explain(error) {
  if (error instanceof UserError) return { text: error.message, setup: true, stop: true }; const google = error.response?.data?.error; const said = plain(google?.message ?? error.message); const code = `${google?.errors?.[0]?.reason ?? error.errors?.[0]?.reason ?? ''} ${google?.status ?? ''}`; const status = Number(error.response?.status ?? error.status ?? error.code) || 0;
  if (/invalid_grant/.test(`${said} ${google ?? ''} ${error.response?.data?.error ?? ''}`) || status === 401) return { text: 'Your YouTube sign-in has run out, or you took it back at Google. Open Setup and sign in to YouTube again.', setup: true, stop: true, left: true };
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(code) || status === 429) return { text: 'YouTube says that\'s all it answers for now. What was read before is still here. Try again tomorrow.', setup: false, stop: true };
  if (/has not been used in project|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(`${said} ${code}`)) return { text: 'The YouTube Analytics API isn\'t switched on in your Google project. Open Google\'s page in step 2 of Setup, press Enable, wait a few minutes and try again.', setup: true, stop: true };
  if (/insufficient/i.test(`${said} ${code}`)) return { text: 'The second box wasn\'t ticked when you signed in, so YouTube doesn\'t give your watch numbers. Open Setup, sign in again and tick both boxes.', setup: true, stop: true };
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network|timeout/i.test(`${said} ${error.code ?? ''}`)) return { text: 'YouTube couldn\'t be reached. Check your internet and try again.', setup: false, stop: true };
  return { text: `YouTube said: ${said.slice(0, 200) || 'nothing about why'}`, setup: false, stop: status === 403 || status >= 500 };
}
const day = (at) => new Date(at).toISOString().slice(0, 10); const EARLY = 'YouTube has no line for it yet. It draws one when enough people watched, and that can take a few days.';
const videosOf = (db, c, list) => db.videos().filter((v) => v.status === 'uploaded' && v.youtube_id && ownerOf(v, list) === c);
// Each channel's videos are asked for with that channel's own sign-in, and one that has ended doesn't
// stop the others. "id" reads only one channel.
export async function readNumbers({ db, analytics, now = Date.now(), list = channels(), id }) {
  forgetNumbers(db, { now, list }); if (!list.length) try { getAuth(); } catch (error) { return db.videos().some((v) => v.status === 'uploaded') ? explain(error) : null; }
  let problem = null; for (const c of id ? list.filter((x) => x.id === id) : list) { const said = await readOne({ db, analytics, now, c, mine: videosOf(db, c, list).slice(0, MOST), list }); if (said) problem ??= list.length > 1 ? { ...said, text: `${nameOf(c)}: ${said.text}` } : said; } return problem;
}
async function readOne({ db, analytics, now, c, mine, list }) {
  if (!mine.length) return null; try { analytics ??= analyticsApi({ version: 'v2', auth: getAuth(c) }); } catch (error) { return explain(error); }
  const put = open(db).prepare('INSERT OR REPLACE INTO channel_numbers VALUES (?, ?, ?)');
  for (const v of mine) {
    const ask = async (metrics, more = {}) => (await analytics.reports.query({ ids: 'channel==MINE', startDate: day(Date.parse(v.created_at) - DAY), endDate: day(now), metrics, filters: `video==${v.youtube_id}`, ...more })).data.rows ?? [];
    const got = { numbers: null, traffic: [], curve: [], why: null };
    try {
      const [row] = await ask(METRICS.join(',')); if (row) got.numbers = Object.fromEntries(METRICS.map((m, i) => [m, row[i]]));
      if (row?.[0]) { got.traffic = (await ask('views', { dimensions: 'insightTrafficSourceType', sort: '-views' })).map(([type, views]) => ({ type, views })); try { got.curve = await ask('audienceWatchRatio,relativeRetentionPerformance', { dimensions: 'elapsedVideoTimeRatio' }); } catch (error) { const said = explain(error); if (said.stop) throw error; got.why = said.text; } }
      if (!got.curve.length) got.why ??= EARLY; put.run(v.youtube_id, now, JSON.stringify(got));
    } catch (error) { const said = explain(error); log.warn(`Your channel's numbers: ${said.text}`); if (said.left) { forgetNumbers(db, { now, list: list.filter((x) => x !== c) }); if (!c.lostAt) changeChannel(c.file, { lostAt: new Date(now).toISOString() }); } if (said.stop) return said; put.run(v.youtube_id, now, JSON.stringify({ ...got, why: said.text })); }
  }
  return null;
}

/* what the video was doing at that moment, from its own files */
const secondsAt = (t) => { const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(t); return m ? m[1] * 3600 + m[2] * 60 + Number(m[3]) + m[4] / 1000 : NaN; };
const readSrt = (text) => text.split(/\r?\n\r?\n/).map((b) => { const lines = b.trim().split(/\r?\n/); const [a, z] = (lines[1] ?? '').split(' --> '); return { start: secondsAt(a), end: secondsAt(z), text: lines.slice(2).join(' ') }; }).filter((p) => p.end > p.start);
const read = (v, name, how) => { try { return how(fs.readFileSync(path.join(v.folder, name), 'utf8')); } catch { return null; } };
export function timelineOf(v) {
  const wave = read(v, 'wave.json', JSON.parse); const script = read(v, 'script.md', (t) => parseScript(t)); const words = read(v, 'captions.srt', readSrt); const seconds = v.details?.seconds ?? wave?.seconds ?? null; const starts = wave?.scenes;
  const scenes = seconds && script && Array.isArray(starts) && starts.length === script.scenes.length ? starts.map((start, i) => ({ start, end: starts[i + 1] ?? seconds, title: script.scenes[i].heading, kind: script.scenes[i].kind })) : null; return { seconds, script, scenes, words };
}
export const SCENES = { title: 'Title', points: 'List', steps: 'Steps', number: 'Big number', compare: 'Comparison', quote: 'Quote', image: 'Your picture', clip: 'Your clip', statement: 'Statement', face: 'Talking face', end: 'Last screen' };
// The three places where YouTube's line goes down the most in a short stretch. Only where, never how much.
export function falls(curve) {
  const W = 3; const all = []; for (let i = 0; i + W < curve.length; i += 1) if (curve[i + W][0] <= 0.97) { const down = curve[i][1] - curve[i + W][1]; if (down >= 0.02) all.push({ i, down }); }
  const out = []; for (const f of all.sort((a, b) => b.down - a.down)) if (out.length < 3 && out.every((o) => Math.abs(o.i - f.i) > W + 2)) out.push(f); return out.sort((a, b) => a.i - b.i).map(({ i }) => ({ from: curve[i][0], to: curve[i + W][0] }));
}
function builtOf(script) { const all = script.scenes; const has = (k) => all.some((s) => s.kind === k); if (has('steps')) return ['steps', 'Steps to follow']; if (has('compare')) return ['compare', 'A comparison']; if (all.filter((s) => s.marks?.includes('bad')).length) return ['mistakes', 'Mistakes to avoid']; if (has('points')) return ['points', 'Lists']; return ['plain', 'Plain story']; }
const lengthOf = (s) => (s === null ? null : s < 60 ? ['short', 'Under a minute'] : s < 240 ? ['medium', 'One to four minutes'] : ['long', 'Over four minutes']);

function about(v, had, looks) {
  const t = timelineOf(v); const d = v.details ?? {}; const o = d.plan?.openings; const picked = o?.list[o.now]; const say = picked?.say ?? (t.script ? sentences(t.script.scenes[0]?.narration ?? '')[0] ?? null : null); const guess = say ? kindOf(say) : null; const kind = picked?.kind ?? (guess === 'moment' ? 'plain' : guess);
  const numbers = had?.numbers ?? null; const curve = had?.curve ?? []; const spots = t.seconds ? falls(curve).map((f) => { const [from, to] = [f.from * t.seconds, f.to * t.seconds]; const scene = t.scenes?.findIndex((s) => (from + to) / 2 < s.end) ?? -1; const said = t.words?.filter((w) => w.end > from - 1 && w.start < to).map((w) => w.text).join(' ') || null; return { ...f, seconds: from, scene: scene < 0 ? null : scene, showing: scene < 0 ? null : t.scenes[scene].title, kind: scene < 0 ? null : t.scenes[scene].kind, said }; }) : falls(curve);
  const pair = (x) => (x ? { id: x[0], name: x[1] } : null); const look = looks.find((l) => l.id === d.theme);
  return { id: v.id, youtubeId: v.youtube_id, title: v.title, made: v.created_at, format: d.format ?? null, seconds: t.seconds, look: look ? { id: look.id, name: look.name } : null, opening: say ? { id: kind, name: { ...OPENINGS, plain: 'A plain statement' }[kind], say } : null, built: pair(t.script && !d.plan?.media?.over ? builtOf(t.script) : null), length: pair(lengthOf(t.seconds)),
    at: had?.at ?? null, numbers, traffic: (had?.traffic ?? []).slice(0, 4).map((x) => ({ ...x, name: WAYS[x.type] ?? 'Another way' })), curve, why: had ? had.why : null, scenes: t.scenes, falls: spots, enough: (numbers?.views ?? 0) >= ENOUGH };
}
const WAYS = { ADVERTISING: 'Ads', ANNOTATION: 'Links in other videos', END_SCREEN: 'End screens', EXT_URL: 'Other websites', HASHTAGS: 'Hashtag pages', NO_LINK_EMBEDDED: 'Players on other sites', NO_LINK_OTHER: 'Direct or not known', NOTIFICATION: 'Notifications', PLAYLIST: 'Playlists', PROMOTED: 'YouTube promotions', RELATED_VIDEO: 'Suggested videos', SHORTS: 'The Shorts feed', SHORTS_CONTENT_LINKS: 'Links in Shorts', SOUND_PAGE: 'Sound pages', SUBSCRIBER: 'Home and subscriptions', YT_CHANNEL: 'Channel pages', YT_OTHER_PAGE: 'Other YouTube pages', YT_SEARCH: 'YouTube search', VIDEO_REMIXES: 'Remix links' };

/* advice. Open rules, words only, and only when your videos agree with each other. */
const short = (t) => (t.length > 44 ? `${t.slice(0, 43).trimEnd()}\u2026` : t); const names = (list) => (list.length > 2 ? `"${short(list[0].title)}" and ${list.length - 1} more` : list.map((v) => `"${short(v.title)}"`).join(' and '));
const OPEN_WITH = { mistake: 'Open with the costliest mistake people make.', question: 'Open with a question the viewer can\'t answer yet.', moment: 'Open with one concrete scene the viewer can picture.', number: 'Open with a number from the sources.', surprise: 'Open with something most people get wrong.', plain: 'Open with a plain, direct statement.' };
const BUILT = { steps: 'Build the video around steps to follow.', compare: 'Build the video around a comparison of two things.', mistakes: 'Build the video around mistakes to avoid.', points: 'Use short lists for the main points.', plain: 'Tell it as a story, with few lists.' };
const SHORTER = { points: ['Long lists', 'Keep lists to three items, and say each one in a short sentence.'], steps: ['Long step lists', 'Keep steps to three, and say each one in a short sentence.'], compare: ['Long comparisons', 'Keep a comparison to two or three lines.'], number: ['Stopping at one number', 'Say a number in one sentence, then move on.'], quote: ['Long quotes', 'Keep quotes to one short sentence.'], statement: ['Scenes with one line on the screen', 'Keep statement scenes to two short sentences.'], image: ['Staying on one picture', 'Move on from a picture after two short sentences.'], clip: ['Long clips', 'Keep clips short.'] };
export function tips(videos) {
  const good = videos.filter((v) => v.enough); const more = []; const less = [];
  // YouTube's own comparison with videos of about the same length, read where the first scene ends. Half is the middle.
  const first = good.flatMap((v) => { const end = v.scenes?.[0]?.end; const at = end && v.curve.find((p) => p[0] >= end / v.seconds); return at && typeof at[2] === 'number' ? [{ v, over: at[2] > 0.5 }] : []; }); const low = first.filter((x) => !x.over).map((x) => x.v);
  if (low.length >= 2 && low.length > first.length / 2) less.push({ id: 'slow-start', text: 'Slow openings', why: `Where the opening of ${names(low)} ends, YouTube puts them in the lower half of videos of about that length.`, use: 'Get to the point in the first sentence, and keep the first scene to two sentences.' });
  else if (first.length >= 2 && !low.length) more.push({ id: 'good-start', text: 'Openings like the ones you have', why: `Where the opening of ${names(first.map((x) => x.v))} ends, YouTube puts them in the upper half of videos of about that length.`, use: 'Keep the opening short and direct, with the point in the first sentence.' });
  // One thing sets videos apart when each video with it did better than each one without it. Shorter
  // videos nearly always keep a bigger part of their viewers, so a split that is only about length is no split.
  for (const format of ['wide', 'short']) {
    const same = good.filter((v) => v.format === format && v.numbers.averageViewPercentage !== undefined && v.numbers.averageViewPercentage !== null); if (same.length < GROUP) continue; const part = (v) => v.numbers.averageViewPercentage; const time = (v) => v.numbers.averageViewDuration; const above = (a, b, f) => Math.min(...a.map(f)) > Math.max(...b.map(f)); const kind = format === 'short' ? 'Shorts' : 'wide videos';
    for (const [what, say, use] of [['opening', (x) => `Opening with ${x.id === 'plain' ? 'a plain statement' : x.name[0].toLowerCase() + x.name.slice(1)}`, (id) => OPEN_WITH[id]], ['built', (x) => `${x.name}`, (id) => BUILT[id]], ['look', (x) => `The ${x.name} look`, () => null]]) for (const id of new Set(same.map((v) => v[what]?.id).filter(Boolean))) {
      const has = same.filter((v) => v[what]?.id === id); const not = same.filter((v) => v[what]?.id !== id); if (has.length < 2 || not.length < 2) continue; const x = has[0][what]; const tip = { id: `${what}-${id}-${format}`, text: say(x) };
      if (above(has, not, part) && !above(not, has, (v) => v.seconds)) more.push({ ...tip, why: `By YouTube's average percentage viewed, ${names(has)} come before all your other ${kind}, and this is what they share.`, use: use(id) });
      else if (above(not, has, part) && !above(has, not, (v) => v.seconds)) less.push({ ...tip, why: `By YouTube's average percentage viewed, ${names(has)} come after all your other ${kind}, and this is what they share.`, use: use(id) ? `Don't ${use(id)[0].toLowerCase()}${use(id).slice(1)}` : null });
    }
    const by = [...same].sort((a, b) => a.seconds - b.seconds); const half = Math.floor(by.length / 2); const [brief, longer] = [by.slice(0, half), by.slice(-half)]; const differ = brief.at(-1).seconds * 1.25 < longer[0].seconds;
    if (differ && above(longer, brief, part)) more.push({ id: `longer-${format}`, text: `Longer ${kind}`, why: `People watched a bigger part of ${names(longer)} than of your shorter ones, by YouTube's own numbers.`, use: 'Go a little deeper: one more example or step where the sources have it.' });
    else if (differ && above(brief, longer, time)) more.push({ id: `shorter-${format}`, text: `Shorter ${kind}`, why: `By YouTube's average view duration, people stayed for more time in ${names(brief)} than in your longer ones.`, use: 'Keep it tight: leave out what the viewer can do without.' });
  }
  for (const [kind, [text, use]] of Object.entries(SHORTER)) { const has = good.filter((v) => v.falls.length && v.scenes?.slice(1).some((s) => s.kind === kind)); const hit = has.filter((v) => v.falls.some((f) => f.scene > 0 && f.kind === kind)); if (hit.length >= 2 && hit.length > has.length / 2) less.push({ id: `scene-${kind}`, text, why: `One of the steepest falls of the line in ${names(hit)} is on a scene like this.`, use }); }
  return { more: more.slice(0, 3), less: less.slice(0, 3) };
}

export const cleanLessons = (list) => { const seen = new Map(); for (const l of Array.isArray(list) ? list : []) { const t = typeof l === 'string' ? l.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : ''; if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t); } return [...seen.values()]; };
export function changeLessons({ add, remove, from, to }) {
  const had = cleanLessons(loadSettings().lessons); const [line] = cleanLessons([add ?? to]); let next;
  if (add !== undefined) { if (!line) throw new UserError('Type what you want in your videos.'); if (had.some((l) => l.toLowerCase() === line.toLowerCase())) return had; if (had.length >= 8) throw new UserError('8 lines is the most the writer gets. Take one off first.'); next = [...had, line]; }
  else { const old = remove ?? from; if (!had.includes(old)) throw new UserError('That line isn\'t on the list anymore.', 'not_found'); if (from !== undefined && !line) throw new UserError('Type something, or take the line off.'); next = cleanLessons(had.flatMap((l) => (l !== old ? [l] : from === undefined ? [] : [line]))); }
  saveSettings({ lessons: next }); return next;
}
// One channel at a time. YouTube's rules don't want numbers of different channels thrown together.
export function channelView({ db, now = Date.now(), list = channels(), id }) {
  forgetNumbers(db, { now, list }); const c = list.find((x) => x.id && x.id === id) ?? list.find((x) => x.main) ?? list[0] ?? null; const had = kept(db); const looks = aboutLooks(loadSettings()); const up = c ? videosOf(db, c, list) : db.videos().filter((v) => v.status === 'uploaded' && v.youtube_id); const videos = up.slice(0, MOST).map((v) => about(v, had.get(v.youtube_id), looks)); const times = videos.map((v) => v.at).filter(Boolean); const at = times.length ? Math.min(...times) : null;
  return { signedIn: Boolean(c), channel: c?.id ?? null, videos, left: up.length - videos.length, at, old: videos.some((v) => !v.at) || (at !== null && now - at > DAY), need: ENOUGH, group: GROUP, enough: videos.filter((v) => v.enough).length, ...tips(videos), lessons: cleanLessons(loadSettings().lessons) };
}
