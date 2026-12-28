// From one row of the Trends list to everything the writer needs: the subject, the feel to match,
// and pages to take the facts from. It ends there. The draft is made like any other, and only the
// owner can approve and upload it.
import { factMode, levelOf, mayKnow, needsPage, noPage } from './fact-mode.js';
import { feelOf, shortFeel } from './energy.js';
import { env, loadSettings } from './config.js';
import { AUTO, pickLook, recentLooks } from './looks.js';
import { backgroundSources, newsSources } from './news.js';
import { onlyAbout } from './on-subject.js';
import { readSources } from './research.js';
import { checkPages, checkSubject, findTrends, FRESH, listTrends, working } from './trends.js';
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
// An everyday subject is seldom news, so it looks back three months, which is as far as the index goes.
async function findPages({ subject, search, language, fetchImpl, readOptions, now, wide }) {
  const options = { search, language, fetchImpl, ...readOptions }; const news = (await onlyAbout(subject, await newsSources(subject, { ...options, want: 6, now, ...(wide ? { days: 90 } : {}) }), { fetchImpl })).slice(0, 4); const more = await onlyAbout(subject, await backgroundSources(subject, { ...options, good: news, cited: news.length < 2 ? 3 : 0, wide }), { fetchImpl }); const sources = [...news, ...more]; if (!sources.length) return null;
  const cited = more.filter((s) => s.kind === 'cited').length; const rest = [more.length > cited && 'Wikipedia', cited && count(cited, 'page it cites', 'pages it cites')].filter(Boolean).join(' and ');
  const said = news.length > 1 ? null : news.length ? `Only one news page from the last month was found on this${rest ? `. The rest comes from ${rest}` : ''}.` : `No news page from the last month was found on this. The facts come from ${rest}.`; return { sources, said, news: news.length };
}

export async function prepareTrend({ db, key, subject, way = null, not = [], take, sources: given = [], length, shape, settings = loadSettings(), now = Date.now, youtube, fetchImpl = fetch, readOptions = {}, onProgress = () => {}, orNext = false, skip = new Set() }) {
  const mode = factMode(settings.factCheck); const began = Date.now();
  const own = subject === undefined || subject === '' ? null : checkSubject(subject); const pages = checkPages(given); if (!await pickWriter({ fetchImpl })) throw new UserError(NO_WRITER, 'no_writer');
  let rows; onProgress('Picking a trend', 0);
  if (own && !key) { const examples = [{ id: '', title: own, seconds: null }]; const name = plainName({ topic: own, examples }); rows = [{ key: null, topic: own, subject: own, examples, ...name, look: pickLook({ title: own, style: name.style, recent: recentLooks(db.videos()), settings }).id, titles: [] }].map((r) => ({ ...r, subject: own })); }
  else {
    const list = await rowsNow({ db, need: key, now, youtube, fetchImpl, onProgress, again: skip.size > 0 }); const all = list.rows.map(({ more, ...r }) => ({ ...r, ...more }));
    if (key) { const one = all.filter((r) => r.key === key || r.ids.includes(key)).slice(0, 1); rows = orNext ? [...one, ...all.filter((r) => !r.made && !one.includes(r) && !not.includes(r.key))].slice(0, TRIES) : one; if (!one.length) throw new UserError('That one isn\'t on the list anymore. Open Trends, look again and pick one.', 'not_found'); }
    else { const open = all.filter((r) => !r.made); rows = [...open.filter((r) => r.by === 'ai'), ...open.filter((r) => r.by !== 'ai')].slice(0, pages.length ? 1 : TRIES); if (!rows.length) throw new UserError('You already made a video close to everything on the list. Add another topic on Trends, or pick a row there yourself.', 'no_trend'); }
  }
  if (way) rows = rows.map((r, i) => (i ? r : { ...r, style: { ...r.style, kind: way } })); // how the owner wants this one told
  const total = rows.length; rows = rows.filter((r) => !skip.has(r.key)); let yours = null; let last = null; let tried = 0; for (const row of rows) {
    if (tried && Date.now() - began > PATIENCE) break; tried += 1; const more = !own && (!key || orNext);
    const about = own ?? row.subject; say(row && row.by === 'title' && !own ? 'Picked the next trend on your list' : `Picked: ${about}`); tell({ title: about, trend: row.key });
    const level = levelOf(about, row.by === 'ai' ? { kind: row.style?.kind, claim: Boolean(row.claim ?? row.style?.claim) } : null) /* the plain rules call a leaking tap news */; const must = needsPage(mode, level); let found; onProgress('Finding pages', 0);
    if (pages.length) yours ??= await readSources(pages.map((url) => ({ name: new URL(url).hostname.replace(/^www\./, ''), url, kind: 'yours' })), { fetchImpl, ...readOptions });
    const mine = yours?.filter((s) => s.text).length ?? 0; if (mine < 3 && (must || mode !== 'off')) found = await findPages({ wide: level === 'everyday', subject: about, search: own && own !== row.subject ? '' : row.search.join(' '), language: settings.language || 'en', fetchImpl, readOptions, now: now() });
    // Your own pages come first. The search only adds to them.
    if (yours) { if (!mine && !found) throw new UserError(`None of your pages could be read: ${yours.map((s) => `${s.url} (${s.error})`).join(', ')}. Try another page.`, 'no_research'); const had = new Set(yours.map((s) => s.url)); found = { sources: [...yours, ...(found?.sources ?? []).filter((s) => !had.has(s.url))].slice(0, Math.max(5, yours.length)), said: mine ? null : found.said }; }
    const loose = mayKnow(mode, level, mine > 0 || (found?.news ?? 0) > 1);
    if (!found && !loose) { last = level; say(`No page to take facts from was found on: ${about}`); continue; }
    found ??= { sources: [], said: null }; if (loose) found.said = null; /* the finished video says how it was written */ const shut = yours?.filter((s) => !s.text).length ?? 0; if (shut) found.said = [found.said, shut === 1 ? 'One of the pages you gave couldn\'t be opened.' : `${shut} of the pages you gave couldn't be opened.`].filter(Boolean).join(' ');
    const good = found.sources.filter((s) => s.text); const line = good.length ? pagesLine(good, now()) : 'No page needed'; tell({ did: { sources: line } }); say(good.length ? `Found ${line}` : mode === 'off' ? 'The fact check is off, so no page was looked for' : 'No page was found, and this everyday subject can be written without one'); if (found.said) say(found.said); if (good.some((s) => s.from === 'GDELT')) note('News pages found with the GDELT Project, https://www.gdeltproject.org');
    if (settings.trendWatch === true) onProgress('Watching how it is made', 0); const feel = await feelOf({ row, settings, fetchImpl }); say(feel.said); tell({ did: { energy: shortFeel(feel.style.words) } }); say(`Feel to match: ${feel.style.words}`);
    return { topic: about, angle: (String(take ?? '').trim() || row.takes[0] || '').slice(0, 2000), length: length ?? (shape === 'short' ? 'short' : row.length), sources: found.sources, said: found.said, loose, level, more, style: feel.style, questions: feel.questions, titles: row.titles, look: settings.trendLook === 'mine' ? settings.theme : AUTO, lean: key ? row.look : null, trend: { key: row.key, subject: !own && row.by === 'title' ? row.called : about, style: feel.style.words } };
  }
  throw Object.assign(new UserError(total > 1 ? `I went through ${tried + skip.size} subjects on your list and couldn't back any of them with a page, so nothing was written. Look again later, add another topic, or press Change it first on a subject and paste the address of an article.` : skip.size ? 'The AI writer says this one can\'t be written honestly without a page. Paste the address of an article about it, or pick another subject.' : noPage(last, mode), 'no_research'), { why: last });
}
