// How the footage finder talks to the outside: only these sites, only https, with a limit
// on size, time and how often. Answers are kept for a day, because Pixabay asks for that.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { paths, writeJsonFile } from './config.js';
import { assertPublic } from './research.js';

// Says what this is and nothing about its owner. Wikimedia asks for a page to reach the
// maker at, so put the bot's download page in here once it has one.
export const PROJECT_PAGE = '';
const AGENT = `after-dark-video-bot/2.5 (${PROJECT_PAGE ? `+${PROJECT_PAGE}` : 'personal desktop tool'}) node/${process.versions.node.split('.')[0]}`;
const DAY = 864e5;
const HOSTS = {
  pexels: [/(^|\.)pexels\.com$/], pixabay: [/(^|\.)pixabay\.com$/], nasa: [/^images-(api|assets)\.nasa\.gov$/],
  commons: [/^(?:commons|upload|thumb)\.wikimedia\.org$/], archive: [/^archive\.org$/, /\.archive\.org$/],
};
// How many requests each site gets in a stretch of time. Pexels and Pixabay say theirs, and
// this stays under them. The others say no number, so they get one request at a time.
const RATES = { pexels: [180, 36e5], pixabay: [80, 6e4], nasa: [60, 6e4], commons: [60, 6e4], archive: [30, 6e4] };

export const footageHome = () => path.join(paths.data, 'footage');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
export class SourceBusy extends Error {}

// Counted on disk, so the page and a run that go at the same time share one count.
function count(source, now = Date.now()) {
  const file = path.join(footageHome(), 'requests.json'); let all = {}; try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* the first one */ }
  const [most, span] = RATES[source]; const mine = (all[source] ?? []).filter((t) => t > now - span && t <= now); if (mine.length >= most) throw new SourceBusy(`its limit of ${most} searches is used up for now`);
  all[source] = [...mine, now]; writeJsonFile(file, all);
}
const lines = new Map(); // one at a time for each site
const inTurn = (source, work) => { const mine = (lines.get(source) ?? Promise.resolve()).then(work); lines.set(source, mine.catch(() => {})); return mine; };

// The checks for every address, also for the ones a site sends us on to.
export async function openUrl(source, url, { fetchImpl = fetch, checkHost = assertPublic, headers = {}, timeoutMs = 25000, signal } = {}) {
  let at = url;
  for (let hop = 0; ; hop += 1) {
    let u; try { u = new URL(at); } catch { throw new Error('it gave an address that can\'t be read'); } if (u.protocol === 'http:') u.protocol = 'https:'; // NASA still lists http
    if (u.protocol !== 'https:' || u.port || u.username || !HOSTS[source].some((h) => h.test(u.hostname))) throw new Error('it pointed at another website, so I didn\'t open that'); await checkHost(u.href);
    // The key only ever goes to the site it belongs to.
    let r; try { r = await fetchImpl(u.href, { redirect: 'manual', headers: { 'User-Agent': AGENT, ...headers }, signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) }); } catch (error) { signal?.throwIfAborted(); throw new Error(error.name === 'TimeoutError' ? 'it took too long to answer' : `it didn't answer (${error.cause?.code ?? error.name})`); }
    const next = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (!next) return r; await r.body?.cancel(); if (hop >= 5) throw new Error('it kept sending me on to other addresses'); at = new URL(next, u).href;
  }
}
async function bytesOf(response, most) { const parts = []; let n = 0; for await (const c of response.body ?? []) { n += c.length; if (n > most) throw new Error('its answer is too big'); parts.push(c); } return Buffer.concat(parts); }

// A search. "about" names the question without the key, so the key isn't in any file or message.
export async function askJson(source, url, { about, headers, ...how }) {
  const file = path.join(footageHome(), 'answers', `${crypto.createHash('sha256').update(`${source} ${about}`).digest('hex').slice(0, 32)}.json`);
  try { if (Date.now() - fs.statSync(file).mtimeMs < DAY) return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not asked today */ }
  return inTurn(source, async () => {
    for (let go = 0; ; go += 1) {
      count(source); const r = await openUrl(source, url, { headers: { Accept: 'application/json', ...headers }, ...how });
      if (r.status === 429 || r.status === 503) { await r.body?.cancel(); const wait = Number(r.headers.get('retry-after')) || 5; if (go || wait > 15) throw new SourceBusy('it says that was too many searches for now'); await sleep(wait * 1000); continue; }
      if (r.status === 401 || r.status === 403) { await r.body?.cancel(); throw Object.assign(new Error('it didn\'t accept the key'), { code: 'bad_key' }); }
      const text = (await bytesOf(r, 8e6)).toString('utf8'); if (!r.ok) throw Object.assign(new Error(`it answered ${r.status}`), { status: r.status, code: source === 'pixabay' && r.status === 400 && /key/i.test(text) ? 'bad_key' : undefined });
      let data; try { data = JSON.parse(text); } catch { throw new Error('its answer can\'t be read'); }
      // Commons says "not now" with a 200. Kept for a day, that would look like nothing was found.
      if (data?.error) { const { code } = data.error; if (!['maxlag', 'ratelimited', 'readonly'].includes(code)) throw new Error(`it answered with an error (${String(code ?? 'no reason').slice(0, 40)})`); if (go) throw new SourceBusy('it is too busy for now'); await sleep(Math.min(15, Number(r.headers.get('retry-after')) || 5) * 1000); continue; }
      writeJsonFile(file, data); return data;
    }
  });
}

// A picture for the list. Small, and only a real JPG, PNG or WebP. Commons soon says "too
// many" when several are asked for at once, so its pictures come one at a time.
export const askPicture = (source, url, how = {}) => (source === 'commons' ? inTurn('commons pictures', () => getPicture(source, url, how)) : getPicture(source, url, how));
async function getPicture(source, url, how) {
  let r = await openUrl(source, url, how); if (r.status === 429) { await r.body?.cancel(); await sleep(Math.min(15, Number(r.headers.get('retry-after')) || 5) * 1000); r = await openUrl(source, url, how); }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`it answered ${r.status}`); } const b = await bytesOf(r, 3e6);
  if ((b[0] === 0xff && b[1] === 0xd8) || b.toString('latin1', 0, 4) === '\x89PNG' || b.toString('latin1', 8, 12) === 'WEBP') return b; throw new Error('that isn\'t a picture');
}

// A clip, straight to disk. It stops as soon as it is over the limit, whatever it said before.
export async function download(source, url, file, { most, onBytes = () => {}, timeoutMs = 300000, ...how }) {
  const work = async () => {
    const r = await openUrl(source, url, { ...how, timeoutMs }); if (!r.ok || !r.body) { await r.body?.cancel(); throw new Error(`it answered ${r.status}`); } const said = Number(r.headers.get('content-length')) || 0; if (said > most) { await r.body.cancel(); throw new Error('that clip is too big'); }
    let n = 0; await pipeline(r.body.getReader ? Readable.fromWeb(r.body) : r.body, async function* watch(chunks) { for await (const c of chunks) { n += c.length; if (n > most) throw new Error('that clip is too big'); onBytes(c.length); yield c; } }, fs.createWriteStream(file)); if (!n) throw new Error('the clip came empty'); return n;
  };
  return ['commons', 'archive', 'nasa'].includes(source) ? inTurn(source, work) : work();
}

// Old answers and pictures go. Clips are looked after in footage-clips.js.
export function tidyAnswers(now = Date.now()) { for (const d of ['answers', 'thumbs']) { const dir = path.join(footageHome(), d); let names = []; try { names = fs.readdirSync(dir); } catch { continue; } for (const n of names) try { if (now - fs.statSync(path.join(dir, n)).mtimeMs > (d === 'answers' ? DAY : 7 * DAY)) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* next time */ } } }
