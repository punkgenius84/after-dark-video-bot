// Finds pages from this month to base a script on. No key and no cost.
// - GDELT (gdeltproject.org) keeps an index of the world's news. Its terms allow any use,
//   commercial too, when it is named as the source, so the README and the page name it.
//   It is moving to a new system in 2026 and turns questions away when it is busy, so it is asked twice.
// - Hacker News search is the second choice, for technology stories GDELT misses or a day it is down.
// - The pages a Wikipedia article cites as its proof come last. They can be older than this month.
// Both only give addresses. The page itself is read like any other source, once, and only
// where the site's robots.txt lets a program in. Videos are never a source.
import { citedLinks, readPage, wikipediaSources } from './research.js';
import { Logger } from './logger.js';

const log = new Logger('news'); const DAY = 86400000; const AGENT = 'after-dark-video-bot/2.5 (personal desktop tool)';
const GAP = 6000; let last = 0; // GDELT asks for a pause of 5 seconds between questions
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const SKIP = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|reddit\.com|pinterest\.[a-z.]+|linkedin\.com|medium\.com|substack\.com|prnewswire\.com|globenewswire\.com|businesswire\.com|einpresswire\.com|openpr\.com|news\.ycombinator\.com|github\.com|archive\.(org|today|is|ph)|wikipedia\.org|wikidata\.org|wikimedia\.org|doi\.org|worldcat\.org|books\.google\.[a-z.]+)$/i;
const OFFICIAL = /\.(gov|edu|mil)$|\.gov\.[a-z]{2}$|\.ac\.[a-z]{2}$/i;
const COMMON = new Set('the and for with this that from your you are how why what when who new now does can not its into about after before over under more most out all their them they have has had was were will would could should get gets make made use using video videos trend trends latest news today people'.split(' '));

// The words a page has to be about. Short names like FBI or SIM count too.
export function newsWords(text, most = 6) { const seen = new Set(); return (String(text ?? '').normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => { const s = w.toLowerCase(); if (s.length < 3 || /^\d+$/.test(s) || COMMON.has(s) || seen.has(s)) return false; seen.add(s); return true; }).slice(0, most); }
// "scams" finds "scam", but "king" must not become "k", which starts half of all words.
export const root = (w) => { const low = w.toLowerCase(); return low.replace(/^(.{4,}?)(?:ies|es|ing|ed)$/u, '$1').replace(/^(.{3,}[^s])s$/u, '$1'); };
export function isAbout(text, words) { const low = String(text).toLowerCase(); const hits = words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])${root(w)}`, 'u').test(low)).length; return hits >= Math.min(words.length, words.length > 3 ? 3 : 2); }

const page = (url, title, at, from) => { try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || SKIP.test(u.hostname)) return null; return { url: u.href, host: u.hostname.replace(/^www\./, ''), title: String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), at: Number.isFinite(at) ? at : null, from }; } catch { return null; } };

const SPOKEN = { en: 'english', es: 'spanish', pt: 'portuguese', fr: 'french', de: 'german', it: 'italian', nl: 'dutch', pl: 'polish', ru: 'russian', tr: 'turkish', ar: 'arabic', hi: 'hindi', ja: 'japanese', ko: 'korean', zh: 'chinese' };
async function gdelt(words, { fetchImpl, days, pause, language }) {
  const query = new URLSearchParams({ query: `${words.join(' ')}${SPOKEN[language] ? ` sourcelang:${SPOKEN[language]}` : ''}`, mode: 'ArtList', format: 'json', maxrecords: '50', timespan: `${days}d`, sort: 'HybridRel' });
  for (let turn = 1; ; turn += 1) {
    const since = last + GAP - Date.now(); if (since > 0) await pause(since); last = Date.now();
    try {
      const r = await fetchImpl(`https://api.gdeltproject.org/api/v2/doc/doc?${query}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) }); const text = (await r.text()).slice(0, 2_000_000); if (!r.ok) throw Object.assign(new Error(`GDELT answered ${r.status}`), { again: r.status === 429 || r.status >= 500 });
      let data; try { data = JSON.parse(text.replace(/[\u0000-\u001f]/g, ' ')); } catch { throw Object.assign(new Error(`GDELT said: ${text.replace(/\s+/g, ' ').slice(0, 120)}`), { again: /limit requests|try again|seconds/i.test(text), short: /too short|too common/i.test(text) }); } // it reports its own errors as plain text
      return (Array.isArray(data?.articles) ? data.articles : []).map((a) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(a?.seendate ?? ''); return page(a?.url, a?.title, m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : NaN, 'GDELT'); }).filter(Boolean);
    } catch (error) { if (error.short) return []; if (turn > 1 || !(error.again || ['TimeoutError', 'AbortError'].includes(error.name))) throw error; }
  }
}
async function hackerNews(words, { fetchImpl, days, now }) {
  const query = new URLSearchParams({ query: words.join(' '), tags: 'story', hitsPerPage: '20', numericFilters: `created_at_i>${Math.floor((now - days * DAY) / 1000)}` });
  const r = await fetchImpl(`https://hn.algolia.com/api/v1/search?${query}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`Hacker News search answered ${r.status}`);
  return ((await r.json()).hits ?? []).filter((h) => h?.url).map((h) => page(h.url, h.title, h.created_at_i * 1000, 'Hacker News')).filter(Boolean);
}

// The rules for all programs, and for this one by name. The longest matching line decides, and Allow wins a tie.
export function mayRead(robots, path) {
  const groups = []; let now = null; let naming = false;
  for (const raw of String(robots).slice(0, 500_000).split(/\r?\n/)) { const line = raw.split('#', 1)[0]; const colon = line.indexOf(':'); if (colon < 0) continue; const key = line.slice(0, colon).trim().toLowerCase(); const v = line.slice(colon + 1).trim(); if (key === 'user-agent') { if (!naming) { now = { names: [], rules: [] }; groups.push(now); } now.names.push(v.toLowerCase()); naming = true; } else { naming = false; if (now && (key === 'allow' || key === 'disallow') && v) now.rules.push([key === 'allow', v]); } }
  const mine = groups.filter((g) => g.names.some((n) => n.startsWith('after-dark-video-bot'))); const rules = (mine.length ? mine : groups.filter((g) => g.names.includes('*'))).flatMap((g) => g.rules); let best = [true, -1];
  for (const [ok, rule] of rules) if ((rule.length > best[1] || (rule.length === best[1] && ok)) && matches(rule, path)) best = [ok, rule.length];
  return best[0];
}
// "*" is anything and "$" at the end is the end. Piece by piece, because a rule comes from a stranger.
function matches(rule, path) {
  const end = rule.endsWith('$'); const parts = (end ? rule.slice(0, -1) : rule).split('*'); if (!path.startsWith(parts[0])) return false; let at = parts[0].length;
  for (const [i, part] of parts.slice(1).entries()) { if (end && i === parts.length - 2) return path.length - part.length >= at && path.endsWith(part); const found = path.indexOf(part, at); if (found < 0) return false; at = found + part.length; }
  return !end || at === path.length;
}
async function allowed(url, options, seen) {
  const { origin, pathname, search } = new URL(url); if (!seen.has(origin)) seen.set(origin, (async () => { try { return await readPage(`${origin}/robots.txt`, options); } catch (error) { return /answered 4\d\d/.test(error.message) ? '' : null; } })()); // no such file means no rules
  const robots = await seen.get(origin); return robots !== null && mayRead(robots, pathname + search);
}

const day = (at) => new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });


// One agency's story runs on many sites under other headlines, and that counts as one source.
const pieces = (text) => { const w = String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 700) ?? []; const out = new Set(); for (let i = 0; i + 6 <= w.length; i += 1) out.add(w.slice(i, i + 6).join(' ')); return out; };
export function sameStory(a, b) { const [x, y] = [pieces(a), pieces(b)]; const small = Math.min(x.size, y.size); return small > 20 && [...x].filter((p) => y.has(p)).length / small > 0.4; }

// Reads a few at a time, so a slow site doesn't hold up the rest and no more is read than needed.
async function readThem(found, words, { fetchImpl, checkHost, want, good = [], until, also = [] }) { // also: words of which the page has to hold half
  const options = { fetchImpl, timeout: 12000, ...(checkHost ? { checkHost } : {}) }; const robots = new Map(); const out = [];
  for (let i = 0; i < found.length && out.length < want && Date.now() < until; i += 4) {
    const read = await Promise.all(found.slice(i, i + 4).map(async (p) => { try { if (!await allowed(p.url, options, robots)) return null; const text = (await readPage(p.url, options)).slice(0, 200_000); return text.length >= 800 && isAbout(`${p.title} ${text.slice(0, 6000)}`, words) && also.filter((w) => isAbout(text.slice(0, 20000), [w])).length >= Math.ceil(also.length / 2) ? { name: `${p.title || p.host} (${p.host}${p.at ? `, ${day(p.at)}` : ''})`, url: p.url, text, at: p.at, from: p.from, kind: p.kind ?? 'news' } : null; } catch { return null; } }));
    for (const p of read) if (p && out.length < want && ![...good, ...out].some((q) => sameStory(q.text, p.text))) out.push(p);
  }
  return out;
}

// Words for doing something. They are in every how-to, so they don't say what it is about.
const DOING = new Set('change changing changes upgrade upgrades upgrading replace replacing fix fixes fixing repair repairing install installing build building clean cleaning improve improving remove removing choose choosing buy buying easy easily simple cheap best better quick quickly fast right wrong good great new old way ways tip tips trick tricks hack hacks step steps guide mistake mistakes diy home everything anyone everyone really actually without stop start keep making people need needs know'.split(' '));
export const thingWords = (words) => { const things = words.filter((w) => !DOING.has(w.toLowerCase())); return things.length ? things : words; };

const one = (w) => w.toLowerCase().replace(/(?:es|s)$/, ''); // "cat" is not Catalonia

// Up to "want" readable pages, each from another site, official ones first. An empty list is a fair answer.
export async function newsSources(subject, { search = '', fetchImpl = fetch, checkHost, want = 4, days = 30, language = 'en', now = Date.now(), pause = wait, until = Date.now() + 120000 } = {}) {
  const words = newsWords(search).length > 1 ? newsWords(search) : newsWords(subject); if (!words.length) return [];
  let found = []; const tries = [...new Set([Math.min(4, words.length), Math.min(3, words.length), Math.min(2, words.length)])];
  for (const n of tries) { if (found.length >= 6 || Date.now() > until) break; try { found.push(...await gdelt(words.slice(0, n), { fetchImpl, days, pause, language })); } catch (error) { log.warn(`The news index didn't answer: ${error.cause?.code ?? error.message}`); break; } }
  if (found.length < 6) try { found.push(...await hackerNews(words.slice(0, 3), { fetchImpl, days, now })); } catch (error) { log.warn(`Hacker News search didn't answer: ${error.cause?.code ?? error.message}`); }
  const seen = new Set(); found = found.filter((p) => { const title = p.title.toLowerCase(); if (seen.has(p.host) || (title && seen.has(title))) return false; seen.add(p.host); seen.add(title); return true; }).map((p, i) => ({ ...p, rank: (OFFICIAL.test(p.host) ? -100 : 0) + (isAbout(p.title, words) ? -20 : 0) + i })).sort((a, b) => a.rank - b.rank).slice(0, 14);
  return readThem(found, words, { fetchImpl, checkHost, want, until });
}

// Wikipedia for the background, only when the article is truly about the subject, and the pages it cites when news is thin.
export async function backgroundSources(subject, { search = '', fetchImpl = fetch, checkHost, language = 'en', cited = 0, good = [], until = Date.now() + 60000, wide = false } = {}) {
  const all = newsWords(search).length > 1 ? newsWords(search) : newsWords(subject); const words = wide ? thingWords(all) : all; if (!words.length) return []; let articles; try { articles = await wikipediaSources(words.slice(0, 4).join(' '), { fetchImpl, language, count: 3 }); } catch (error) { log.info(`No background on Wikipedia: ${error.message.replace(/ Name your own source.*$/, '')}`); return []; }
  // Its name has to hold one of the words, and its first lines enough of them. A page that only mentions them isn't about them.
  // For an everyday subject the page on the thing itself will do: "Sink", for changing a sink stopper.
  const [article] = articles.filter((a) => a.text.length >= 400 && (isAbout(`${a.title} ${a.text.slice(0, 1500)}`, words) || (wide && newsWords(a.title).length > 0 && newsWords(a.title).every((w) => words.some((x) => one(w) === one(x))))) && (wide ? newsWords(a.title).some((w) => words.slice(0, 6).some((x) => one(w) === one(x))) : words.slice(0, 3).some((w) => isAbout(a.title, [w])))); if (!article) return [];
  const { name, url, text, page: id } = article; const own = { name, url, text, at: null, kind: 'background' }; if (!cited) return [own]; let links = []; try { links = await citedLinks(id, { fetchImpl, language }); } catch (error) { log.info(`The article's own sources didn't load: ${error.message}`); }
  const seen = new Set(good.map((g) => new URL(g.url).hostname.replace(/^www\./, ''))); const found = links.map((u) => page(u, '', NaN, 'Wikipedia')).filter((p) => { if (!p || seen.has(p.host)) return false; seen.add(p.host); return true; }).map((p, i) => ({ ...p, kind: 'cited', rank: (words.some((w) => isAbout(p.url.replace(/[-_/%.=+]/g, ' '), [w])) ? -100 : 0) + i })).sort((a, b) => a.rank - b.rank).slice(0, 12);
  // What an article cites is often about another corner of it. For "rooftop solar and your power bill" the page
  // on Solar power cites a desert mirror plant. So a cited page also has to hold what the article's name doesn't say.
  const also = words.slice(0, 6).filter((w) => !isAbout(article.title, [w])); return [own, ...await readThem(found, words, { fetchImpl, checkHost, want: cited, good: [...good, own], until, also })];
}
