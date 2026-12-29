// Finds a clip or a still for what you asked for, on the same free sites and under the same
// rules as the footage: only what may be used in a video that earns, no company names, and next
// to a crime story nobody who could be recognized.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { env } from '../config.js';
import { UserError } from '../logger.js';
import { htmlToText } from '../research.js';
import { askJson, askPicture, download, SourceBusy } from '../footage-net.js';
import { SITES, creditLines, ready, search } from '../footage-sources.js';
import { openLicense, refuse, refuseSeen, siteLicense } from '../footage-rules.js';
import { canSee, lookAt } from '../footage-eyes.js';
import { getClip } from '../footage-clips.js';
import { cutOut } from './cutout.js';
import { fitsWell, score } from '../footage.js';

const MANY = 8; const text = (v, most = 160) => String(v ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most); const plain = (v, most) => text(htmlToText(String(v ?? '')).replace(/\n/g, ' '), most); const num = (v) => (Number(v) > 0 ? Number(v) : 0); const low = (...p) => p.map((x) => text(x, 1500)).join(' ').toLowerCase().replace(/[-_]+/g, ' ');
const page = (url, host) => { try { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`)) ? u.href : ''; } catch { return ''; } };
const slug = (url, part) => new RegExp(`/${part}/([^/]+?)-?\\d*/?$`).exec(url)?.[1]?.replace(/-/g, ' ') ?? '';
const words = (t) => t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

const STILLS = {
  async pixabay(q, { tall, cut, ...how }) {
    const p = new URLSearchParams(cut ? { q, image_type: 'all', colors: 'transparent', safesearch: 'true', per_page: '30' } : { q, image_type: 'photo', orientation: tall ? 'vertical' : 'horizontal', safesearch: 'true', per_page: '30' }); const data = await askJson('pixabay', `https://pixabay.com/api/?key=${encodeURIComponent(env.pixabayKey)}&${p}`, { about: `stills ${p}`, ...how });
    return (data.hits ?? []).map((h) => { const url = page(h.pageURL, 'pixabay.com'); return { source: 'pixabay', id: String(h.id), title: text(h.tags) || 'Photo', words: low(h.tags, slug(url, 'photos') || slug(url, 'illustrations') || slug(url, 'vectors')), ...(h.type && h.type !== 'photo' ? { drawn: true } : {}), page: url, by: text(h.user, 80), license: siteLicense('pixabay'), w: num(h.imageWidth), h: num(h.imageHeight), thumb: h.webformatURL ?? h.previewURL, file: h.largeImageURL }; });
  },
  async pexels(q, { tall, cut, ...how }) {
    const p = new URLSearchParams(cut ? { query: `${q} white background`, per_page: '24' } : { query: q, orientation: tall ? 'portrait' : 'landscape', per_page: '24' }); const data = await askJson('pexels', `https://api.pexels.com/v1/search?${p}`, { about: `stills ${p}`, headers: { Authorization: env.pexelsKey }, ...how });
    return (data.photos ?? []).map((h) => { const url = page(h.url, 'pexels.com'); return { source: 'pexels', id: String(h.id), title: text(h.alt) || slug(url, 'photo') || 'Photo', words: low(h.alt, slug(url, 'photo')), page: url, by: text(h.photographer, 80), license: siteLicense('pexels'), w: num(h.width), h: num(h.height), thumb: h.src?.medium, file: h.src?.large2x ?? h.src?.large }; });
  },
  async commons(q, how) {
    const p = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', maxlag: '5', generator: 'search', gsrsearch: how.cut ? `filetype:bitmap filemime:png ${q} transparent` : `filetype:bitmap ${q}`, gsrnamespace: '6', gsrlimit: '20', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1920' }); const { tall: _, cut: _c, ...rest } = how; const data = await askJson('commons', `https://commons.wikimedia.org/w/api.php?${p}`, { about: String(p), ...rest });
    return (data.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((f) => {
      const v = f.imageinfo?.[0] ?? {}; const m = Object.fromEntries(Object.entries(v.extmetadata ?? {}).map(([k, x]) => [k, x?.value])); const title = text(String(f.title ?? '').replace(/^File:/, '').replace(/\.\w{3,4}$/, '')).replace(/_/g, ' '); const doubt = /license review needed|deletion requests?|copyright violation|(?:missing|no) (?:permission|license|source)/i.test(text(m.Categories, 4000)); const license = doubt || text(m.Restrictions) || /true/i.test(text(m.NonFree)) || !/^image\/(?:jpeg|png)$/.test(v.mime ?? '') ? null : openLicense(text(m.LicenseShortName) || text(m.License), text(m.LicenseUrl));
      return { source: 'commons', id: String(f.pageid), title, words: low(title, plain(m.ImageDescription, 400), plain(m.Categories, 400)), page: page(v.descriptionurl, 'wikimedia.org'), by: plain(m.Artist, 80) || plain(m.Credit, 80), license, w: num(v.width), h: num(v.height), thumb: v.thumburl, file: v.thumburl ?? v.url };
    }).filter((c) => c.license?.kind !== 'by' || c.by);
  },
};
export async function searchStills(source, about, how = {}) { const q = words(about); if (!q || !ready(source)) return []; return (await STILLS[source](q, how)).filter((c) => c.id && c.license && c.page && c.file && Math.min(c.w, c.h) >= 600).map((c) => ({ ...c, key: `${c.source}:photo-${c.id}` })); }

// "a guy on his phone at night" without the guy, for a part that is about a crime.
export const withoutPeople = (about) => about.replace(/\b(?:(?:an?|the|some|old|young|scared|worried|angry|happy|sad) )*(?:guy|man|woman|person|people|lady|kid|girl|boy|men|women|somebody|someone|hacker|scammer|thief|criminal|victim|family|couple|grandma|grandmother|grandpa|judge|cop|police officer|officer)s?(?:'s)?\b(?: (?:is|are|who|that))?/gi, ' ').replace(/\b(?:his|her|their|using|holding|sitting|talking|typing|looking|walking|calling|texting|counting|on|at|in|with|to)\b/gi, ' ').replace(/\s+/g, ' ').trim();

// "old phone ringing" finds nothing on a site whose clips are only called "old phone". So when
// nothing came back, what it does is left out, and then what it looks like.
const THINGS = /^(?:building|ring|king|wing|string|spring|ceiling|wedding|painting|clothing|morning|evening|lightning|parking|earring|railing|bowling|boxing|surfing|fishing|farming|mining|cooking|gardening|knitting|racing|skiing|sailing|camping|hiking|dancing|swimming|shopping)s?$/i;
const DOING = /^(?:\w{3,}ing|rings?|slowly|quickly|loudly|fast|really|very|just|again|a|an|the|some|of|by|itself|up|down|away|on|off)$/i; const LOOKS = /^(?:old|new|big|small|little|large|tiny|huge|broken|shiny|dusty|dirty|clean|empty|full|dark|bright|red|blue|green|yellow|black|white|gray|grey|brown|pink|orange|purple|vintage|modern|antique|old-school|scary|creepy|beautiful|pretty|nice|cool|cheap|expensive)$/i;
export function plainer(about) { const all = about.trim().split(/\s+/); const first = all.filter((w) => THINGS.test(w) || !DOING.test(w)); const thing = first.filter((w) => !LOOKS.test(w)); return [first, thing].filter((w) => w.length).map((w) => w.join(' ')).filter((w, i, list) => w.toLowerCase() !== about.trim().toLowerCase() && list.indexOf(w) === i); }

// Answers { list, notes }. The best one first. fits: it clearly shows what you asked for. Only those go in by themselves. kind: 'clip' or 'picture'.
export async function findFor({ kind, about, careful, tall, seconds = 5, used = new Set(), cut = false, ...how }) {
  const all = new Map(); const notes = []; const eyes = canSee(); let left = 0; let bare = null; const tries = [about]; if (careful) { bare = withoutPeople(about); if (bare && bare !== about.toLowerCase()) tries.push(bare); } const exact = tries.length; const looks = about.split(/\s+/).filter((w) => LOOKS.test(w)); const lost = (q) => looks.some((w) => !q.toLowerCase().split(' ').includes(w.toLowerCase())); for (const q of plainer(bare || about)) if (!tries.includes(q)) tries.push(q); const shops = ['pixabay', 'pexels'].filter((s) => ready(s)); let failed = 0; let asked = 0;
  for (const [n, q] of tries.entries()) for (const source of [...shops, 'commons', ...(kind === 'clip' ? ['archive'] : [])]) {
    if (all.size >= 6 && !shops.includes(source)) break; if (n && all.size >= (n >= exact ? 1 : 3)) break; asked += 1; let found; try { found = kind === 'clip' ? await search(source, q, { tall, ...how }) : await searchStills(source, q, { tall, cut, ...how }); } catch (error) { how.signal?.throwIfAborted(); failed += 1; notes.push(error.code === 'bad_key' ? `${SITES[source]} didn't accept its key. Paste it again in Setup.` : `${SITES[source]} couldn't be used: ${error instanceof SourceBusy ? error.message : error.cause?.code ?? error.message}.`); continue; }
    for (const [rank, c] of found.entries()) { if (all.has(c.key) || (kind === 'clip' && c.seconds && c.seconds < 2.5)) continue; const no = refuse(c, { careful, eyes }); if (no) { if (no === 'people' || no === 'brand') left += 1; continue; } const s = score({ ...c, seconds: kind === 'clip' ? c.seconds : 0 }, { words: q, rank, tall, sharp: 720, seconds, used }); if (!shops.includes(source) && s < 0.75) continue; const loose = n >= exact && lost(q); const one = { ...c, asked: loose ? about : q, ...(n >= exact ? { instead: q } : {}), ...(loose ? { loose } : {}) }; all.set(c.key, { ...one, n: s, fits: !loose && fitsWell(one, null, true) }); }
  }
  let list = [...all.values()].sort((a, b) => b.n - a.n).slice(0, MANY + 4);
  if (eyes && list.length) try {
    const items = []; for (const c of list) try { items.push({ c, picture: await askPicture(c.source, c.thumb, how), words: c.asked }); } catch { /* without its picture it is judged by its words */ }
    const seen = await lookAt(items, how); const by = new Map(items.map((x, i) => [x.c.key, seen[i]])); list = list.filter((c) => { const no = refuseSeen(by.get(c.key), { careful }) ?? (careful && !by.get(c.key) ? refuse(c, { careful }) : null); if (no === 'people' || no === 'brand') left += 1; return !no; }).map((c) => ({ ...c, n: c.n + (by.get(c.key)?.fits === 2 ? 1.2 : 0), fits: c.loose ? by.get(c.key)?.fits === 2 : fitsWell(c, by.get(c.key), true) })).sort((a, b) => b.n - a.n);
  } catch { list = list.filter((c) => !refuse(c, { careful })); }
  if (list[0]?.instead) notes.push(`Nothing came up for "${about}", so I looked for "${list[0].instead}".`); if (left && careful) notes.push('This part is about a crime, so I left out anything with a person who could be recognized.');
  if (!list.length && failed === asked) throw new UserError(notes[0] ?? 'None of the free sites answered. Check your internet and try again.', 'no_answer'); return { list: list.sort((a, b) => b.fits - a.fits || b.n - a.n).slice(0, MANY), notes };
}

// One thing, cut out. Every small picture is tried first, so what goes in the list really has no
// background. Photos come before drawings. The rest of the list are plain photos, for a small frame.
export async function findThing({ about, careful, ...how }) {
  const clean = async (list) => { const out = []; for (const c of list) { let no = null; try { no = await cutOut(await askPicture(c.source, c.thumb, how), { most: 420 }); } catch { /* it stays a photo in a frame */ } how.signal?.throwIfAborted(); out.push(no ? { ...c, clean: true, n: c.n + (c.drawn ? 0 : 0.8) } : c); } return out; };
  const ask = async (more) => { try { return await findFor({ kind: 'picture', about, careful, tall: false, ...more, ...how }); } catch (error) { how.signal?.throwIfAborted(); if (!(error instanceof UserError)) throw error; return { list: [], notes: [error.message], failed: error }; } };
  const first = await ask({ cut: true }); const list = (await clean(first.list)).filter((c) => c.clean); const enough = list.some((c) => c.fits && !c.drawn); const second = enough ? { list: [], notes: [] } : await ask({}); if (first.failed && second.failed) throw first.failed;
  const more = (await clean(second.list)).filter((c) => !list.some((x) => x.key === c.key)); const all = [...list, ...more].sort((a, b) => b.fits - a.fits || Boolean(b.clean) - Boolean(a.clean) || b.n - a.n).slice(0, MANY + 2); return { list: all, notes: [...new Set([...(list.length ? first.notes : []), ...second.notes])] };
}

// Puts the picked one in the video's folder. Answers what the video maker needs.
export async function takeFor({ kind, pick, folder, seconds, ...how }) {
  fs.mkdirSync(folder, { recursive: true }); const credit = creditLines([pick]);
  if (kind === 'thing') { const raw = path.join(folder, 'raw'); try { await download(pick.source, pick.file, raw, { most: 25e6, ...how }); return { ...await thingOf(raw, folder), credit }; } finally { fs.rmSync(raw, { force: true, maxRetries: 3 }); } }
  if (kind === 'clip') { const clip = await getClip(pick, { need: seconds + 0.5, sharp: 1080, ...how }); fs.copyFileSync(clip.file, path.join(folder, 'clip.mp4')); fs.copyFileSync(clip.thumb, path.join(folder, 'thumb.jpg')); return { file: 'clip.mp4', seconds: clip.seconds, w: clip.w, h: clip.h, credit }; }
  const raw = path.join(folder, 'raw'); try { await download(pick.source, pick.file, raw, { most: 25e6, ...how }); return { ...await still(raw, folder), credit }; } finally { fs.rmSync(raw, { force: true, maxRetries: 3 }); }
}
// A thing without its background when that comes out clean, and otherwise the photo itself.
export async function thingOf(from, folder) { const c = await cutOut(from); if (!c) return { ...await still(from, folder), clean: false }; fs.writeFileSync(path.join(folder, 'thing.png'), await c.canvas.encode('png')); return { file: 'thing.png', w: c.w, h: c.h, clean: true }; }
// Drawn again as a plain JPG, so nothing else that was in the file comes along.
export async function still(from, folder) {
  let im; try { im = await loadImage(from); } catch { throw new UserError('That picture can\'t be opened. Pick another one.', 'bad_media'); } const s = Math.min(1, 2560 / Math.max(im.width, im.height)); const c = createCanvas(Math.max(2, Math.round(im.width * s)), Math.max(2, Math.round(im.height * s))); const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); fs.writeFileSync(path.join(folder, 'picture.jpg'), await c.encode('jpeg', 92)); return { file: 'picture.jpg', w: c.width, h: c.height };
}
export const thumbFor = (c, how = {}) => askPicture(c.source, c.thumb, how);
