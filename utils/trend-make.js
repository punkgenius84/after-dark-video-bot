// From one row of the Trends list to everything the writer needs: the subject, the feel to match,
// and pages to take the facts from. It ends there. The draft is made like any other, and only the
// owner can approve and upload it.
import { factMode, isOpen, levelOf, mayKnow, needsPage, noPage } from './fact-mode.js';
import { feelOf, shortFeel } from './energy.js';
import { env, loadSettings } from './config.js';
import { closestLength, lengthFor } from './lengths.js';
import { AUTO, pickLook, recentLooks } from './looks.js';
import { backgroundSources, newsSources } from './news.js';
import { onlyAbout } from './on-subject.js';
import { readSources } from './research.js';
import { bestFirst, checkPages, checkSubject, findTrends, FRESH, listTrends, working } from './trends.js';
import { findRow, lookTop } from './top-videos.js';
import { formatOf } from './viral-format.js';
import { plainName } from './trend-names.js';
import { chooseEngine } from './tts.js';
import { freeWriter, NO_WRITER, pickWriter } from './writers.js';
import { note, tell } from './live.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('trends'); const DAY = 86400000; const TRIES = 8; const PATIENCE = 5 * 60000; const say = (text) => { log.info(text); note(text); };
const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Whether one press can make a draft right now. The answer is kept a few seconds, because the page asks often.
let kept = null;
export async function canMake({ settings = loadSettings(), fetchImpl = fetch, voiceReady = null, free = false } = {}) {
  const key = [env.writer, Boolean(env.geminiKey), env.ollamaUrl, free].join(); if (kept?.key !== key || kept.fetchImpl !== fetchImpl || Date.now() - kept.at > 10000) { let why = null; try { if (!await (free ? freeWriter : pickWriter)({ fetchImpl })) why = 'An AI writer has to be set up first. Open Setup and add the free Gemini key.'; } catch (error) { if (!(error instanceof UserError)) throw error; why = error.message; } kept = { key, fetchImpl, at: Date.now(), why }; }
  if (kept.why) return { ok: false, why: kept.why, setup: true };
  try { if (voiceReady) voiceReady(settings); else chooseEngine(settings); return { ok: true, why: null, setup: false }; } catch (error) { if (!(error instanceof UserError)) throw error; return { ok: false, why: error.message, setup: true }; }
}

// The rows, looked up now when there are none or they are older than 3 hours. A look that is already
// running somewhere else is waited for, so two presses don't use two searches.
async function rowsNow({ db, need, now, youtube, fetchImpl, onProgress, again = false }) { // again: the names were asked for a moment ago
  for (let i = 0; working(db) && i < 150; i += 1) { if (!i) say('Waiting for the look that is already running'); await nap(1200); }
  if (need) { const settings = loadSettings(); let other = findRow(db, need, { now: now(), settings }); if (other) { // from Top videos or from Google's list
    if (other.by === 'title' && !again) { onProgress('Looking for trends', 0); try { await lookTop({ db, what: 'names', now: now(), fetchImpl, only: other, patience: 60000 }); other = findRow(db, need, { now: now(), settings }) ?? other; } catch (error) { if (error.code !== 'busy') throw error; } } return { rows: [other] }; } }
  const list = () => listTrends({ db, now: now(), full: true }); let had = list(); const enough = had.rows.length && (need ? had.rows.some((r) => r.key === need) : had.looked && now() - had.looked < FRESH); const ask = { db, now: now(), full: true, youtube, fetchImpl };
  if (!enough && !need) {
    onProgress('Looking for trends', 0); say('Asking YouTube what is being watched on your topics'); had = await findTrends(ask); if (!had.rows.length) throw new UserError(had.problem?.text ?? 'Nothing with 2,000 views or more came up on your topics in the last 7 days. Add a wider topic on Trends, then press again.', 'no_trend');
    if (had.problem) say(had.problem.text);
  } else if (!again && had.rows.some((r) => r.by === 'title' && (!need || r.key === need))) { onProgress('Looking for trends', 0); try { had = await findTrends({ ...ask, names: true, patience: 60000 }); } catch (error) { if (error.code !== 'busy') throw error; } }
  return had;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function pagesLine(sources, now) { const fresh = sources.filter((s) => s.at && now - s.at < 7 * DAY).length; return `${count(sources.length, 'page')}${fresh ? `, ${fresh} from this week` : ''}`; }

// Two news pages or more, and Wikipedia for the background. When news is thin, the pages Wikipedia cites.
// Every page has to be about the subject, not only share words with it.
// A subject that isn't news itself looks back three months, which is as far as the index goes.
async function findPages({ subject, search, language, fetchImpl, readOptions, now, wide, level }) {
  const options = { search, language, fetchImpl, ...readOptions }; const look = async (days) => (await onlyAbout(subject, await newsSources(subject, { ...options, want: 6, now, ...(days ? { days } : {}) }), { fetchImpl })).slice(0, 4); let news = await look(wide ? 90 : 0); const month = news.length;
  if (month < 2 && !wide && level !== 'news') { const older = await look(90); if (older.length > month) news = older; }
  const more = await onlyAbout(subject, await backgroundSources(subject, { ...options, good: news, cited: news.length < 2 ? 3 : 0, wide }), { fetchImpl }); const sources = [...news, ...more]; if (!sources.length) return null;
  const cited = more.filter((s) => s.kind === 'cited').length; const rest = [more.length > cited && 'Wikipedia', cited && count(cited, 'page it cites', 'pages it cites')].filter(Boolean).join(' and ');
  const said = news.length > 1 ? (month < 2 && !wide ? 'Its news pages are from the last three months.' : null) : news.length ? `Only one news page from the last month was found on this${rest ? `. The rest comes from ${rest}` : ''}.` : `No news page from the last month was found on this. The facts come from ${rest}.`; return { sources, said, news: news.length };
}
// Enough to tell a story with: pages of yours, or two that aren't an encyclopedia. One general article makes a video that says what everybody knows.
export const solid = (sources) => { const read = sources.filter((s) => s.text); return read.some((s) => s.kind === 'yours') || read.filter((s) => s.kind !== 'background').length > 1; };

const content = (text, code) => Object.assign(new UserError(text, code), { why: 'content' }); // stopped over what it's about, so the page can offer to make it anyway
export async function prepareTrend({ db, key, subject, way = null, not = [], take, sources: given = [], like = null, length, shape, settings = loadSettings(), now = Date.now, youtube, fetchImpl = fetch, readOptions = {}, onProgress = () => {}, orNext = false, skip = new Set(), passed = new Map() }) { // passed: subject to why it was left out, for the video's page
  const mode = factMode(settings.factCheck); const off = mode === 'off'; const began = Date.now();
  const own = subject === undefined || subject === '' ? null : checkSubject(subject); const pages = checkPages(given); if (!await pickWriter({ fetchImpl })) throw new UserError(NO_WRITER, 'no_writer');
  let rows; onProgress('Picking a trend', 0);
  if (own && !key) { const examples = [{ id: '', title: own, seconds: null }]; const name = plainName({ topic: own, examples }); rows = [{ key: null, topic: own, subject: own, examples, ...name, look: pickLook({ title: own, style: name.style, recent: recentLooks(db.videos()), settings }).id, titles: [] }].map((r) => ({ ...r, subject: own })); }
  else {
    const list = await rowsNow({ db, need: key, now, youtube, fetchImpl, onProgress, again: skip.size > 0 }); const all = list.rows.map(({ more, ...r }) => ({ ...r, ...more }));
    if (key) { const one = all.filter((r) => r.key === key || r.ids.includes(key)).slice(0, 1); rows = orNext ? [...one, ...bestFirst(all, { all: off }).filter((r) => !one.includes(r) && !not.includes(r.key))].slice(0, TRIES) : one; if (!one.length) throw new UserError('That one isn\'t on the list anymore. Open Trends, look again and pick one.', 'not_found'); }
    else { rows = bestFirst(all, { all: off }).slice(0, pages.length ? 1 : TRIES); if (!rows.length && all.some((r) => !r.made)) throw content('What people watch on your topics right now isn\'t really about your channel, or there is nothing in it to tell. Try a topic of two or three words, like "home wifi security" in place of "security", or pick a row on Trends yourself.', 'no_trend'); if (!rows.length) throw new UserError('You already made a video close to everything on the list. Add another topic on Trends, or pick a row there yourself.', 'no_trend'); }
  }
  if (way) rows = rows.map((r, i) => (i ? r : { ...r, style: { ...r.style, kind: way } })); // how the owner wants this one told
  const ready = async ({ row, about, level, loose, found, more }) => {
    if (settings.trendWatch === true) onProgress('Watching how it is made', 0); const feel = await feelOf({ row, settings, fetchImpl }); const video = !own && row.examples?.find((v) => /^[\w-]{11}$/.test(v.id)); const built = video ? await formatOf({ db, row, video, edits: like, now: now(), youtube, fetchImpl, settings }) : null;
    if (built) { feel.style = { ...feel.style, ...built.style }; for (const line of built.lines) say(line); } else say(feel.said); tell({ did: { energy: shortFeel(feel.style.words) } }); say(`Feel to match: ${feel.style.words}`);
    // Only what the owner typed or picked is theirs. The first idea of the row is a program's, and the writer is told so.
    // Without an AI's reading of the titles, the idea and the questions are the same few sentences for every subject, so they stay out.
    return { topic: about, angle: String(take ?? '').trim().slice(0, 2000), idea: row.by === 'ai' ? String(row.takes[0] ?? '').slice(0, 300) : '', length: length ? lengthFor(length, shape).id : closestLength(video?.seconds, shape) ?? lengthFor(shape === 'short' ? null : row.length, shape).id, sources: found.sources, said: found.said, loose, level, more, typed: Boolean(own), style: feel.style, questions: built?.questions.length > 2 ? built.questions : row.by === 'ai' || feel.style.watched ? feel.questions : [], titles: row.titles, others: built?.others ?? [], video: built?.video ?? null, look: settings.trendLook === 'mine' ? settings.theme : AUTO, lean: key ? row.look : null, trend: { key: row.key, subject: !own && row.by === 'title' ? row.called : about, style: feel.style.words } };
  };
  const total = rows.length; rows = rows.filter((r) => !skip.has(r.key)); let yours = null; let last = null; let tried = 0; let spare = null; const before = skip.size; for (const row of rows) {
    if (tried && Date.now() - began > PATIENCE) break; tried += 1; const more = !own && (!key || orNext);
    const about = own ?? row.subject; say(row && row.by === 'title' && !own ? 'Picked the next trend on your list' : `Picked: ${about}`); tell({ title: about, trend: row.key });
    const level = levelOf(about, row.by === 'ai' ? { kind: row.style?.kind, claim: Boolean(row.claim ?? row.style?.claim) } : null) /* the plain rules call a leaking tap news */; const must = needsPage(mode, level); let found; onProgress('Finding pages', 0);
    if (pages.length) yours ??= await readSources(pages.map((url) => ({ name: new URL(url).hostname.replace(/^www\./, ''), url, kind: 'yours' })), { fetchImpl, ...readOptions });
    const mine = yours?.filter((s) => s.text).length ?? 0; if (mine < 3 && (!off || ['news', 'real'].includes(level))) try { found = await findPages({ level, wide: level === 'everyday', subject: about, search: own && own !== row.subject ? '' : row.search.join(' '), language: settings.language || 'en', fetchImpl, readOptions, now: now() }); } catch (error) { if (!off) throw error; say(`The search for pages didn't work, and with the fact check off it goes on without: ${error.message}`); }
    // Google names the news behind each search. Those pages are looked at first, and only the ones about it stay.
    if (row.pages?.length && !own) { const near = (await readSources(row.pages.map((url) => ({ name: new URL(url).hostname.replace(/^www\./, ''), url, kind: 'news' })), { fetchImpl, ...readOptions })).filter((s) => s.text); const about_ = near.length ? await onlyAbout(about, near, { fetchImpl }) : []; if (about_.length) { const had = new Set(about_.map((s) => s.url)); found = { sources: [...about_, ...(found?.sources ?? []).filter((s) => !had.has(s.url))].slice(0, 6), said: about_.length > 1 ? null : found?.said ?? null, news: about_.length + (found?.news ?? 0) }; } }
    // Your own pages come first. The search only adds to them.
    if (yours) { if (!mine && !found && !off) throw new UserError(`None of your pages could be read: ${yours.map((s) => `${s.url} (${s.error})`).join(', ')}. Try another page.`, 'no_research'); const had = new Set(yours.map((s) => s.url)); found = { sources: [...yours, ...(found?.sources ?? []).filter((s) => !had.has(s.url))].slice(0, Math.max(5, yours.length)), said: mine ? null : found?.said ?? null }; }
    const loose = mayKnow(mode, level, mine > 0 || (found?.news ?? 0) > 1);
    if (!found && !loose) { last = level; say(`No page to take facts from was found on: ${about}`); passed.set(about, 'no page about it was found'); if (row.key) skip.add(row.key); continue; }
    found ??= { sources: [], said: null }; if (loose) found.said = null; /* the finished video says how it was written */ const shut = yours?.filter((s) => !s.text).length ?? 0; if (shut) found.said = [found.said, shut === 1 ? 'One of the pages you gave couldn\'t be opened.' : `${shut} of the pages you gave couldn't be opened.`].filter(Boolean).join(' ');
    const good = found.sources.filter((s) => s.text); const line = good.length ? pagesLine(good, now()) : off && level !== 'everyday' ? 'No page, so commentary' : 'No page needed'; tell({ did: { sources: line } }); say(good.length ? `Found ${line}` : off ? 'It\'s written without a page, because the fact check is off' : 'No page was found, and this everyday subject can be written without one'); if (found.said) say(found.said); if (good.some((s) => s.from === 'GDELT')) note('News pages found with the GDELT Project, https://www.gdeltproject.org');
    // Picking by itself, it would rather take a subject with real pages behind it. The first thin one is kept in case there is none.
    const it = { row, about, level, loose, found, more }; if (more && !pages.length && !loose && !solid(found.sources)) { say(`"${about}" has too little behind it for a good video, so I'm looking further`); passed.set(about, 'too little was found on it'); spare ??= it; continue; } return ready(it);
  }
  if (spare) { passed.delete(spare.about); say(`Nothing on your list has more behind it, so it's this one: ${spare.about}`); tell({ title: spare.about, trend: spare.row.key }); return ready(spare); }
  throw Object.assign(new UserError(total > 1 ? `I went through ${tried + before} subjects on your list and couldn't back any of them with a page, so nothing was written. Look again later, add another topic, or press Change it first on a subject and paste the address of an article.` : before ? 'The AI writer says this one can\'t be written honestly without a page. Paste the address of an article about it, or pick another subject.' : noPage(last, mode), 'no_research'), { why: last });
}
