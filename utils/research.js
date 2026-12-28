// Gets the text a script has to be based on: pages the person names, or Wikipedia
// for a bare topic. Wikipedia needs no key.
import dns from 'node:dns/promises';
import net from 'node:net';
import { UserError } from './logger.js';

const AGENT = 'after-dark-video-bot/2.5 (personal desktop tool)';
const MAX_BYTES = 3_000_000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
// Takes out <script>, comments and the like in one walk. A page can hold a million openings without
// an end, and a search from each of them to the last letter would keep this PC busy for hours.
function withoutBlocks(html) {
  const start = /<(?:!--|(script|style|noscript|svg|nav|footer|template)\b)/gi; const missing = new Set(); let out = ''; let at = 0;
  for (let m = start.exec(html); m; m = start.exec(html)) {
    const name = m[1]?.toLowerCase() ?? '--'; if (missing.has(name)) continue; const end = name === '--' ? /-->/g : new RegExp(`</${name}\\s{0,20}>`, 'gi'); end.lastIndex = start.lastIndex; const close = end.exec(html);
    if (!close) { missing.add(name); continue; } out += `${html.slice(at, m.index)} `; at = end.lastIndex; start.lastIndex = at;
  }
  return out + html.slice(at);
}
export function htmlToText(html) {
  return withoutBlocks(html)
    .replace(/<\/(p|div|li|tr|h\d|section|article|br)\s{0,20}>|<br\s{0,20}\/?>/gi, '\n')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/&#(x?)([0-9a-f]{1,8});/gi, (m, x, d) => { const c = parseInt(d, x ? 16 : 10); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ' '; })
    .replace(/&(\w{1,10});/g, (m, name) => ENTITIES[name] ?? m)
    .replace(/[^\S\n]+/g, ' ').replace(/ ?(?:\n ?)+/g, '\n').trim();
}

export function isPrivate(ip) {
  if (net.isIPv6(ip)) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    return mapped ? isPrivate(mapped[1]) : /^(::|f[cdf]|fe[89a-f]|64:ff9b|2002:|2001:0?:)/i.test(ip); // "::ffff:7f00:1" is this PC too
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

// Source addresses can come from a script someone else wrote, so they may not
// point into the home network.
export async function assertPublic(url) {
  const { protocol, hostname } = new URL(url);
  if (!/^https?:$/.test(protocol)) throw new Error('only http and https addresses can be read');
  const host = hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (ips.some((i) => isPrivate(i.address))) throw new Error('that address is on a private network');
}

export async function readPage(url, { fetchImpl = fetch, checkHost = assertPublic, timeout = 20000 } = {}) {
  let current = url; let response;
  for (let hop = 0; ; hop += 1) {
    await checkHost(current);
    response = await fetchImpl(current, { redirect: 'manual', headers: { 'User-Agent': AGENT, Accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(timeout) });
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location');
    if (!next) break;
    if (hop >= 5) throw new Error('too many redirects');
    current = new URL(next, current).href;
  }
  if (!response.ok) throw new Error(`the site answered ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  if (!/text\/|xhtml|json/.test(type)) throw new Error(`it is ${type || 'an unknown type'}, not a web page`);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) { chunks.push(chunk); size += chunk.length; if (size > MAX_BYTES) break; }
  const body = Buffer.concat(chunks).toString('utf8');
  return /html/.test(type) ? htmlToText(body) : body;
}

// Reads each source. A page that can't be opened stays in the list with the
// reason, so the fact check can say "not checked" and not "fine".
export async function readSources(sources, options) {
  return Promise.all(sources.map(async (source) => {
    try {
      const text = source.text ?? await readPage(source.url, options);
      if (text.length < 200) return { ...source, text: '', error: 'the page has almost no readable text' };
      return { ...source, text };
    } catch (error) {
      return { ...source, text: '', error: error.cause?.code ?? error.message };
    }
  }));
}

export async function wikipediaSources(topic, { fetchImpl = fetch, language = 'en', count = 3 } = {}) {
  const api = `https://${language}.wikipedia.org/w/api.php`;
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: topic, gsrlimit: String(count), prop: 'extracts|info', explaintext: '1', exlimit: 'max', inprop: 'url' }); // the pageid comes along, for citedLinks
  let data;
  try {
    const response = await fetchImpl(`${api}?${query}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
    data = await response.json();
    // Wikipedia returns full text for one page at a time, so ask again for the others.
    for (const page of data.query?.pages ?? []) {
      if (page.extract) continue;
      const one = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', pageids: String(page.pageid), prop: 'extracts', explaintext: '1' });
      const r = await fetchImpl(`${api}?${one}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
      if (r.ok) page.extract = (await r.json()).query?.pages?.[0]?.extract;
    }
  } catch (error) {
    throw new UserError(`Couldn't look the topic up on Wikipedia (${error.cause?.code ?? error.message}). Name your own source pages with --source.`, 'no_research');
  }
  const pages = (data.query?.pages ?? []).filter((p) => p.extract).sort((a, b) => a.index - b.index);
  if (!pages.length) throw new UserError(`Wikipedia has nothing on "${topic}". Name your own source pages with --source.`, 'no_research');
  return pages.map((p) => ({ name: `Wikipedia: ${p.title}`, url: p.fullurl, text: p.extract, page: p.pageid, title: p.title }));
}
// The outside pages an article names as its proof. Only the addresses: what they say has to be read.
export async function citedLinks(page, { fetchImpl = fetch, language = 'en' } = {}) {
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', pageids: String(page), prop: 'extlinks', ellimit: '200' }); const r = await fetchImpl(`https://${language}.wikipedia.org/w/api.php?${query}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`Wikipedia answered ${r.status}`);
  return ((await r.json()).query?.pages?.[0]?.extlinks ?? []).map((l) => l.url ?? l['*']).filter((u) => typeof u === 'string').map((u) => (u.startsWith('//') ? `https:${u}` : u));
}
