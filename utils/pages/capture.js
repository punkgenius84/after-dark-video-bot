// Takes the true picture of a web page and finds where a line of text stands on it.
// Nothing on the page is changed, hidden or redrawn. If the line can't be seen, because
// it isn't there, is folded away or has something over it, there is no picture.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { openGate } from './guard.js';
import { startBrowser } from './browser.js';

export const VIEWS = { wide: { width: 1280, height: 800, scale: 2 }, short: { width: 450, height: 800, scale: 3 } };
const problem = (message, code) => Object.assign(new Error(message), { code });

// Runs inside the page, in a world of its own that the page's scripts can't reach.
/* c8 ignore start */
function look(words, where, plainPage) {
  const plain = (c) => (/[\u2018\u2019\u02bc\u2032]/.test(c) ? '\'' : /[\u201c\u201d\u2033]/.test(c) ? '"' : /[\u2010-\u2015\u2212]/.test(c) ? '-' : /[\u200b-\u200d\u2060\ufeff\u00ad]/.test(c) ? '' : /\s/.test(c) ? ' ' : c === '\u2026' ? '...' : c.toLowerCase());
  const folded = (e) => { for (let d = e.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) if (!d.querySelector(':scope > summary')?.contains(e)) return true; return false; };
  const seen = (e) => !folded(e) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: false });
  const box = (e) => { for (let x = e; x; x = x.parentElement) if (!/^(?:inline|contents|ruby)/.test(getComputedStyle(x).display)) return x; return document.body; };
  if (where !== null) { scrollTo({ top: where, behavior: 'instant' }); return null; }
  // The whole text of the page as one string, with the place each letter came from.
  let text = ''; const from = []; let block = null; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement; if (!e || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|OPTION)$/.test(e.tagName) || !n.data.trim() && !text || !seen(e)) continue;
    const b = box(e); if (b !== block) { text += '\u0001'; from.push(null); block = b; }
    for (let i = 0; i < n.data.length; i += 1) for (const c of plain(n.data[i])) { if (c === ' ' && /[ \u0001]$/.test(text)) continue; text += c; from.push([n, i]); }
  }
  let want = ''; for (const ch of words.trim()) for (const c of plain(ch)) if (!(c === ' ' && want.endsWith(' '))) want += c;
  const finds = []; for (let i = text.indexOf(want); i >= 0 && finds.length < 40; i = text.indexOf(want, i + 1)) finds.push(i);
  const lines = (i) => {
    const r = document.createRange(); const [a, b] = [from[i], from[i + want.length - 1]]; r.setStart(a[0], a[1]); r.setEnd(b[0], b[1] + 1); const out = [];
    for (const q of r.getClientRects()) { if (q.width < 2 || q.height < 5) continue; const l = out.find((o) => Math.min(o.y + o.h, q.bottom) - Math.max(o.y, q.top) > Math.min(o.h, q.height) * 0.5); if (l) { const right = Math.max(l.x + l.w, q.right); const bottom = Math.max(l.y + l.h, q.bottom); l.x = Math.min(l.x, q.left); l.y = Math.min(l.y, q.top); l.w = right - l.x; l.h = bottom - l.y; } else out.push({ x: q.left, y: q.top, w: q.width, h: q.height }); }
    return out;
  };
  const inside = (i) => { const e = from[i][0].parentElement; return e.closest('nav,header,footer,aside') ? 2 : e.closest('main,article') ? 0 : 1; };
  const best = finds.map((i) => ({ i, rank: inside(i), lines: lines(i) })).filter((f) => f.lines.length && f.lines.every((l) => l.x >= 0 && l.x + l.w <= innerWidth + 1)).sort((a, b) => a.rank - b.rank || a.i - b.i)[0];
  const pictures = [...document.querySelectorAll('img,picture,video,canvas,iframe,object,embed,svg,[style*="background"],figure,div,section,a,span')].filter((e) => (/^(?:IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED|svg)$/.test(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage)) && seen(e)).map((e) => e.getBoundingClientRect()).filter((q) => q.width > 150 && q.height > 110).map((q) => ({ x: q.left, y: q.top, w: q.width, h: q.height }));
  // Only the text of the page: its banner, menus and foot stay out of the picture too.
  if (plainPage) for (const e of document.querySelectorAll('header,footer,nav,[role=banner],[role=contentinfo],[data-role=header],[data-role=footer]')) { const q = e.getBoundingClientRect(); if (seen(e) && q.width > 40 && q.height > 10 && !(best && e.contains(from[best.i][0]))) pictures.push({ x: q.left, y: q.top, w: q.width, h: q.height }); }
  // Is the line itself on top, at three points of each row of it?
  const nodes = best ? new Set(from.slice(best.i, best.i + want.length).filter(Boolean).map(([n]) => n.parentElement)) : null;
  const free = Boolean(best) && best.lines.every((l) => l.y >= 0 && l.y + l.h <= innerHeight && [0.04, 0.5, 0.96].every((k) => { const e = document.elementFromPoint(l.x + l.w * k, l.y + l.h / 2); return e && [...nodes].some((n) => n.contains(e)); }));
  const meta = (s) => document.querySelector(s)?.getAttribute('content') ?? ''; let written = meta('meta[property="article:published_time"]') || meta('meta[name="dcterms.date"]') || meta('meta[name="DC.date"]') || meta('meta[name="dcterms.created"]') || meta('meta[itemprop="datePublished"]');
  if (!written) for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { const m = /"datePublished"\s*:\s*"([^"]{8,40})"/.exec(s.textContent.slice(0, 200000)); if (m) { written = m[1]; break; } }
  if (!written) { const h = document.querySelector('main h1, article h1, h1'); const near = [...document.querySelectorAll('time')].filter((t) => seen(t) && !t.closest('nav,footer,aside') && !h || h && h.compareDocumentPosition(t) & 4 && Math.abs(t.getBoundingClientRect().top - h.getBoundingClientRect().bottom) < 500)[0]; if (near) written = near.getAttribute('datetime') || near.textContent; }
  if (!written) { const h = document.querySelector('main h1, article h1, h1'); const about = (h?.closest('article,main,section') ?? document.body).innerText.slice(0, 1500); written = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\b/.exec(about)?.[0] ?? ''; }
  return { found: finds.length, lines: best?.lines ?? [], free, pictures, scroll: scrollY, title: document.title.slice(0, 200), written: String(written).trim().slice(0, 60), shown: document.body.innerText.trim().length, height: document.documentElement.scrollHeight };
}
/* c8 ignore stop */

// The biggest part of a view that keeps the line and leaves other people's photos out.
// Small ones, like a logo, may stay.
export function cropAround(view, pictures, keep) {
  let r = { x: 0, y: 0, w: view.width, h: view.height };
  for (const p of [...pictures].sort((a, b) => b.w * b.h - a.w * a.h)) {
    if (p.x >= r.x + r.w - 1 || p.x + p.w <= r.x + 1 || p.y >= r.y + r.h - 1 || p.y + p.h <= r.y + 1) continue;
    const cuts = [{ ...r, h: p.y - 6 - r.y }, { ...r, y: p.y + p.h + 6, h: r.y + r.h - p.y - p.h - 6 }, { ...r, w: p.x - 6 - r.x }, { ...r, x: p.x + p.w + 6, w: r.x + r.w - p.x - p.w - 6 }];
    const good = cuts.filter((c) => c.w > view.width * 0.3 && c.h > 60 && (!keep || (c.x <= keep.x && c.y <= keep.y && c.x + c.w >= keep.x + keep.w && c.y + c.h >= keep.y + keep.h))); if (!good.length) return null; r = good.sort((a, b) => b.w * b.h - a.w * a.h)[0];
  }
  return r;
}
export const around = (lines) => { const x = Math.min(...lines.map((l) => l.x)); const y = Math.min(...lines.map((l) => l.y)); return { x, y, w: Math.max(...lines.map((l) => l.x + l.w)) - x, h: Math.max(...lines.map((l) => l.y + l.h)) - y }; };

async function cut(png, r, scale) { const im = await loadImage(png); const c = createCanvas(Math.round(r.w * scale), Math.round(r.h * scale)); const g = c.getContext('2d'); g.drawImage(im, -Math.round(r.x * scale), -Math.round(r.y * scale)); const d = g.getImageData(0, 0, c.width, c.height).data; let light = 0; let n = 0; for (let i = 0; i < d.length; i += 4 * 997) { light += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; n += 1; } return { png: await c.encode('png'), light: light / n / 255 }; }
export function pageDate(text) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text); const at = m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : /[A-Za-z]{3,} \d{1,2}, \d{4}/.test(text) ? Date.parse(`${/[A-Za-z]{3,} \d{1,2}, \d{4}/.exec(text)[0]} UTC`) : NaN; return Number.isFinite(at) && at > Date.UTC(1995, 0, 1) && at < Date.now() + 2 * 86400000 ? at : null; }

// Several lines of the same page share one visit. Gives one answer for each: a picture or an error.
export async function capturePage(url, wanted, { format = 'wide', program, gate: gateOptions, extra, seconds = 60, plainPage = false } = {}) {
  const view = VIEWS[format]; const gate = await openGate(gateOptions); let browser; let clock;
  const late = new Promise((_, no) => { clock = setTimeout(() => no(problem('the page took too long', 'slow')), seconds * 1000); }); late.catch(() => {});
  try { return await Promise.race([visit(), late]); } finally { clearTimeout(clock); await browser?.close(); gate.close(); }

  async function visit() {
    browser = await startBrowser({ program, proxyPort: gate.port, extra }); const { send, on } = browser;
    await send('Browser.setDownloadBehavior', { behavior: 'deny' }); const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); const tab = (m, p) => send(m, p, sessionId);
    let status = 0; let type = ''; let loaded; const done = new Promise((yes) => { loaded = yes; }); let main = null; let busy = 0; let quiet = Date.now();
    on((m) => {
      if (m.sessionId !== sessionId) { if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page' && m.params.targetInfo.targetId !== targetId) send('Target.closeTarget', { targetId: m.params.targetInfo.targetId }).catch(() => {}); return; }
      if (m.method === 'Page.javascriptDialogOpening') tab('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); if (m.method === 'Page.loadEventFired') loaded();
      if (m.method === 'Network.requestWillBeSent') { busy += 1; quiet = Date.now(); } if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') { busy = Math.max(0, busy - 1); quiet = Date.now(); }
      if (m.method === 'Network.responseReceived' && m.params.type === 'Document' && m.params.frameId === main) { status = m.params.response.status; type = m.params.response.mimeType; }
    });
    await send('Target.setDiscoverTargets', { discover: true }); for (const d of ['Page', 'Network', 'Runtime']) await tab(`${d}.enable`);
    await tab('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.scale, mobile: false }); await tab('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
    main = (await tab('Page.getFrameTree')).frameTree.frame.id; const went = await tab('Page.navigate', { url }); if (went.errorText) throw problem(gate.refused.size ? 'its address was refused, or it is on a private network' : `it didn't open (${went.errorText.replace('net::', '')})`, 'no_page');
    await Promise.race([done, wait(20000)]); if (status >= 400) throw problem(`the site answered ${status}`, 'no_page'); if (type && !/html|text\/plain/.test(type)) throw problem(type.includes('pdf') ? 'it is a PDF, and only web pages can be shown' : `it is ${type}, not a web page`, 'no_page');
    for (const until = Date.now() + 5000; Date.now() < until && (busy > 0 || Date.now() - quiet < 500);) await wait(100);
    const at = async (words, where = null) => { const { executionContextId } = await tab('Page.createIsolatedWorld', { frameId: main, worldName: 'agent' }); const r = await tab('Runtime.evaluate', { contextId: executionContextId, returnByValue: true, awaitPromise: true, expression: `document.fonts.ready.then(() => (${look})(${JSON.stringify(words)}, ${JSON.stringify(where)}, ${plainPage}))` }); if (r.exceptionDetails) throw new Error(`the page couldn't be read (${r.exceptionDetails.exception?.description?.split('\n')[0] ?? 'unknown'})`); return r.result.value; };
    const shoot = async () => Buffer.from((await tab('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64'); const settle = () => wait(450);
    const landed = (await tab('Page.getFrameTree')).frameTree.frame.url; await at('', 0); await settle();
    const top = await at('no such words'); if (top.shown < 200) throw problem('the page has almost no text to show', 'no_page'); const topCrop = cropAround(view, top.pictures, null); const topShot = topCrop && topCrop.h > view.height * 0.3 && topCrop.y < view.height * 0.25 ? { ...await cut(await shoot(), topCrop, view.scale), w: topCrop.w, h: topCrop.h } : null;
    const answers = [];
    for (const words of wanted) try {
      let s = await at(words); for (const until = Date.now() + 4000; !s.found && Date.now() < until;) { await wait(400); s = await at(words); }
      if (!s.found) throw problem('those words aren\'t on the page as it shows in a browser', 'no_words'); if (!s.lines.length) throw problem('those words are on the page, but not where they can be seen', 'hidden');
      let ok = false; for (const share of [0.42, 0.62, 0.28]) { const a = around(s.lines); await at('', Math.max(0, s.scroll + a.y + a.h / 2 - view.height * share)); await settle(); s = await at(words); if (s.free) { ok = true; break; } }
      if (!ok) throw problem('something on the page covers those words', 'hidden'); const line = around(s.lines); const pad = 14; const keep = { x: Math.max(0, line.x - pad), y: Math.max(0, line.y - pad), w: 0, h: 0 }; keep.w = Math.min(view.width, line.x + line.w + pad) - keep.x; keep.h = Math.min(view.height, line.y + line.h + pad) - keep.y;
      const crop = cropAround(view, s.pictures, keep); if (!crop) throw problem('a photo sits too close to those words', 'hidden'); const png = await shoot(); const again = await at(words); if (JSON.stringify(again.lines) !== JSON.stringify(s.lines)) throw problem('the page keeps moving', 'hidden');
      answers.push({ line: { ...await cut(png, crop, view.scale), w: crop.w, h: crop.h }, marks: s.lines.map((l) => ({ x: l.x - crop.x, y: l.y - crop.y, w: l.w, h: l.h })), top: s.scroll > 40 ? topShot : null, scale: view.scale, title: s.title, written: pageDate(s.written), seen: Date.now(), url: landed });
    } catch (error) { answers.push({ error }); }
    return answers;
  }
}
const wait = (ms) => new Promise((yes) => { setTimeout(yes, ms); });
