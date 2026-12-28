// Where free footage comes from. Each site's answer becomes the same small record, and a clip
// without a license that allows use in a video that earns never gets into the list.
import { env } from './config.js';
import { htmlToText } from './research.js';
import { askJson } from './footage-net.js';
import { openLicense, siteLicense } from './footage-rules.js';

export const SITES = { pexels: 'Pexels', pixabay: 'Pixabay', commons: 'Wikimedia Commons', nasa: 'NASA', archive: 'Prelinger Archives, Internet Archive' };
export const HOME = { pexels: 'https://www.pexels.com', pixabay: 'https://pixabay.com', commons: 'https://commons.wikimedia.org', nasa: 'https://images.nasa.gov', archive: 'https://archive.org/details/prelinger' };
export const keyFor = { pexels: () => env.pexelsKey, pixabay: () => env.pixabayKey };
export const ready = (source) => !keyFor[source] || Boolean(keyFor[source]());

const text = (v, most = 160) => [...String(Array.isArray(v) ? v.join(' ') : v ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, most).join('');
const plain = (v, most) => text(htmlToText(String(v ?? '')).replace(/\n/g, ' '), most);
const low = (...parts) => parts.map((p) => text(p, 1500)).join(' ').toLowerCase().replace(/[-_]+/g, ' ');
const page = (url, host) => { try { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`)) ? u.href : ''; } catch { return ''; } };
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const long = (v) => { const p = String(v ?? '').split(':').map(Number); return p.some((x) => !Number.isFinite(x)) ? 0 : p.reduce((n, x) => n * 60 + x, 0); };
// NASA puts the plain name of a clip in its addresses, and that can hold a question mark.
const whole = (href) => href.replace(/[?#]|%(?![\da-f]{2})/gi, encodeURIComponent);
// Words that say how it looks, not what it is. The open collections want every word in a title, so they only get the first two that matter.
export const LOOSE = new Set(['close', 'up', 'on', 'in', 'at', 'the', 'a', 'of', 'with', 'from', 'dark', 'empty', 'light', 'lights', 'night', 'morning', 'background', 'abstract']);
const core = (words) => { const w = words.split(' '); const main = w.filter((x) => !LOOSE.has(x)); return (main.length ? main : w).slice(0, 2).join(' '); };
const clean = (words) => words.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

const SEARCH = {
  async pexels(words, { tall, page: n, ...how }) {
    const q = new URLSearchParams({ query: words, orientation: tall ? 'portrait' : 'landscape', per_page: '24', page: String(n) }); const data = await askJson('pexels', `https://api.pexels.com/v1/videos/search?${q}`, { about: String(q), headers: { Authorization: env.pexelsKey }, ...how });
    return (data.videos ?? []).map((v) => {
      // Pexels gives no title. The words in its address are the description.
      const url = page(v.url, 'pexels.com'); const slug = /\/video\/([^/]+?)-?\d*\/?$/.exec(url)?.[1]?.replace(/-/g, ' ') ?? ''; return { source: 'pexels', id: String(v.id), title: text(slug) || 'Video', words: low(slug), page: url, by: text(v.user?.name, 80), byUrl: page(v.user?.url, 'pexels.com'), license: siteLicense('pexels'), seconds: num(v.duration), w: num(v.width), h: num(v.height), thumb: v.image,
        files: (v.video_files ?? []).filter((f) => f.file_type === 'video/mp4' && f.quality !== 'hls' && f.link && f.width).map((f) => ({ url: f.link, w: num(f.width), h: num(f.height) })) };
    });
  },
  async pixabay(words, { tall, page: n, ...how }) {
    const q = new URLSearchParams({ q: words, video_type: 'film', safesearch: 'true', per_page: '30', page: String(n) }); const data = await askJson('pixabay', `https://pixabay.com/api/videos/?key=${encodeURIComponent(env.pixabayKey)}&${q}`, { about: String(q), ...how });
    return (data.hits ?? []).map((v) => {
      const files = Object.values(v.videos ?? {}).filter((f) => f?.url && f.size > 0).map((f) => ({ url: f.url, w: num(f.width), h: num(f.height), bytes: num(f.size) })); const big = files.reduce((a, f) => (f.w > (a?.w ?? 0) ? f : a), null); const url = page(v.pageURL, 'pixabay.com'); const slug = /\/videos\/([^/]+?)-?\d*\/?$/.exec(url)?.[1]?.replace(/-/g, ' ') ?? '';
      return { source: 'pixabay', id: String(v.id), title: text(v.tags) || 'Video', words: low(v.tags, slug), page: url, by: text(v.user, 80), byUrl: '', license: siteLicense('pixabay'), seconds: num(v.duration), w: big?.w ?? 0, h: big?.h ?? 0, thumb: v.videos?.small?.thumbnail ?? v.videos?.medium?.thumbnail ?? v.videos?.tiny?.thumbnail, files };
    }).sort((a, b) => Number((b.h > b.w) === tall) - Number((a.h > a.w) === tall));
  },
  async commons(words, { page: n, ...how }) {
    const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', maxlag: '5', generator: 'search', gsrsearch: `filetype:video ${core(words)}`, gsrnamespace: '6', gsrlimit: '20', gsroffset: String((n - 1) * 20), prop: 'videoinfo', viprop: 'url|size|mime|extmetadata|derivatives', viurlwidth: '480' }); const data = await askJson('commons', `https://commons.wikimedia.org/w/api.php?${q}`, { about: String(q), ...how });
    return (data.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((p) => {
      const v = p.videoinfo?.[0] ?? {}; const m = Object.fromEntries(Object.entries(v.extmetadata ?? {}).map(([k, x]) => [k, x?.value])); const title = text(String(p.title ?? '').replace(/^File:/, '').replace(/\.\w{3,4}$/, '')).replace(/_/g, ' ');
      // A note about a face or a trademark on it, or a doubt about it, is enough to leave it.
      const doubt = /license review needed|deletion requests?|copyright violation|(?:missing|no) (?:permission|license|source)/i.test(text(m.Categories, 4000)); const license = doubt || text(m.Restrictions) || /true/i.test(text(m.NonFree)) ? null : openLicense(text(m.LicenseShortName) || text(m.License), text(m.LicenseUrl)); const made = (v.derivatives ?? []).filter((d) => d.src && /^video\/(?:webm|mp4)\b/.test(d.type ?? '')).map((d) => ({ url: d.src, w: num(d.width), h: num(d.height), bytes: num(d.bandwidth) * num(v.duration) / 8 }));
      return { source: 'commons', id: String(p.pageid), title, words: low(title, plain(m.ImageDescription, 400), plain(m.Categories, 400)), page: page(v.descriptionurl, 'wikimedia.org'), by: plain(m.Artist, 80) || plain(m.Credit, 80), byUrl: '', license, seconds: num(v.duration), w: num(v.width), h: num(v.height), thumb: v.thumburl, files: /^video\/(?:webm|mp4)$/.test(v.mime ?? '') ? [...made, { url: v.url, w: num(v.width), h: num(v.height), bytes: num(v.size) }] : made };
    }).filter((c) => c.license?.kind !== 'by' || c.by); // CC BY without a name to credit can't be used right
  },
  async nasa(words, { page: n, ...how }) {
    const q = new URLSearchParams({ q: core(words), media_type: 'video', page: String(n), page_size: '30' }); const data = await askJson('nasa', `https://images-api.nasa.gov/search?${q}`, { about: String(q), ...how });
    return (data.collection?.items ?? []).map((i) => {
      const d = i.data?.[0] ?? {}; const about = `${text(d.title)} ${text(d.description, 1500)} ${text(d.photographer)} ${text(d.secondary_creator)}`; const thumb = (i.links ?? []).find((l) => l.render === 'image' && /~(?:medium|small|thumb)\.jpg$/i.test(l.href ?? ''))?.href;
      // Some of it belongs to others, and then the text says so.
      const theirs = /copyright|\u00a9|courtesy|all rights|credits?:(?!\s*nasa\b)/i.test(about); return { source: 'nasa', id: String(d.nasa_id ?? ''), title: text(d.title), words: low(d.title, d.description, (d.keywords ?? []).join(' ')), page: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id ?? '')}`, by: text(d.photographer) || 'NASA', byUrl: '', license: theirs ? null : siteLicense('nasa'), seconds: 0, w: 0, h: 0, thumb: thumb && whole(thumb), files: null };
    });
  },
  // Only the Prelinger films. Elsewhere on the site anyone can upload anything and say it's free.
  async archive(words, { page: n, ...how }) {
    const q = new URLSearchParams([['q', `collection:prelinger AND mediatype:movies AND (${core(words).split(' ').join(' AND ')})`], ...['identifier', 'title', 'description', 'subject', 'licenseurl', 'creator', 'year'].map((f) => ['fl[]', f]), ['rows', '30'], ['page', String(n)], ['output', 'json']]); const data = await askJson('archive', `https://archive.org/advancedsearch.php?${q}`, { about: String(q), ...how });
    return (data.response?.docs ?? []).filter((d) => /^[\w.-]{1,100}$/.test(d.identifier ?? '')).map((d) => ({ source: 'archive', id: d.identifier, title: text(d.title), words: low(d.title, d.subject, d.description), page: `https://archive.org/details/${d.identifier}`, by: text(d.creator, 80), byUrl: '', license: openLicense('', text(d.licenseurl)), seconds: 0, w: 0, h: 0, old: true, thumb: `https://archive.org/services/img/${d.identifier}`, files: null }));
  },
};

export async function search(source, words, { tall = false, page: n = 1, ...how } = {}) {
  const q = clean(words); if (!q || !ready(source)) return []; const found = await SEARCH[source](q, { tall, page: n, ...how });
  return found.filter((c) => c.id && c.license && c.page && (c.files === null || c.files.length)).map((c) => ({ ...c, key: `${c.source}:${c.id}` }));
}

// NASA and the Internet Archive list the files of a clip on a page of their own.
export async function filesOf(c, how = {}) {
  if (c.files) return c.files;
  if (c.source === 'nasa') {
    const data = await askJson('nasa', `https://images-api.nasa.gov/asset/${encodeURIComponent(c.id)}`, { about: `asset ${c.id}`, ...how }); const all = (data.collection?.items ?? []).map((i) => i.href).filter((h) => /\.mp4$/i.test(h ?? '')).map(whole);
    return [['medium', 720], ['large', 1080], ['small', 480], ['orig', 1080], ['mobile', 360]].flatMap(([name, h]) => all.filter((u) => u.toLowerCase().endsWith(`~${name}.mp4`)).map((url) => ({ url, w: Math.round(h * 16 / 9), h, guess: true })));
  }
  const data = await askJson('archive', `https://archive.org/metadata/${encodeURIComponent(c.id)}`, { about: `files ${c.id}`, ...how }); if (data.is_dark) return [];
  return (data.files ?? []).filter((f) => /\.mp4$/i.test(f.name ?? '') && !/private/i.test(f.private ?? '')).map((f) => ({ url: `https://archive.org/download/${encodeURIComponent(c.id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`, w: num(f.width) || 640, h: num(f.height) || 480, bytes: num(f.size), seconds: long(f.length) }));
}

// The smallest file that is still sharp enough, so a slow line isn't kept busy. After it the
// others, for when one is gone or too big.
export function inOrder(files, sharp, most) {
  const side = (f) => Math.min(f.w, f.h) || sharp; const fits = files.filter((f) => !f.bytes || f.bytes <= most); const good = fits.filter((f) => side(f) >= sharp * 0.95).sort((a, b) => side(a) - side(b) || (a.bytes ?? 0) - (b.bytes ?? 0)); return [...good, ...fits.filter((f) => !good.includes(f)).sort((a, b) => side(b) - side(a))].slice(0, 4);
}

/* the credits under the video */
const line = (c) => { const by = c.by && !/^nasa$/i.test(c.by) ? ` by ${c.by}` : ''; return c.source === 'commons' || c.license.kind === 'by' ? `"${c.title}"${by}, ${c.license.name}${c.license.kind === 'by' && c.license.url ? ` (${c.license.url})` : ''}, cut to fit: ${c.page}` : `"${c.title}"${by}: ${c.page}`; };
export function creditLines(clips) {
  const used = [...new Map(clips.map((c) => [`${c.source}:${c.id}`, c])).values()]; const of = (s) => used.filter((c) => c.source === s); const out = [];
  // Pexels and Pixabay don't ask for names, only for a word about where it is from. NASA wants to be named.
  for (const s of ['pexels', 'pixabay']) { const names = [...new Set(of(s).map((c) => c.by).filter(Boolean))]; if (of(s).length) out.push(`${SITES[s]} (${HOME[s]})${names.length ? `: ${names.join(', ')}` : ''}`); }
  if (of('nasa').length) out.push('NASA. Its footage is used for information, and NASA doesn\'t endorse this channel.', ...of('nasa').map(line)); if (of('archive').length) out.push('Prelinger Archives, Internet Archive', ...of('archive').map(line)); out.push(...of('commons').map(line)); return out;
}
