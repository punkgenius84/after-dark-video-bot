// Gets everything the [source] and [chart] scenes need, before a word is spoken: the
// picture of each page, the prices, the numbers in a file. The drawing is in pages/scene.js
// and charts/scene.js. What can't be got is said plainly, and never made up.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './config.js';
import { UserError } from './logger.js';
import { contrast, mix as blend, on, readable, roundBox, sprite } from './looks/kit.js';
import { backs, findFigures, partly } from '../agents/fact-check-agent.js';
import { VISUAL_KINDS, fromSource, rowOf, rowProblems } from './visual-tags.js';
import { capturePage } from './pages/capture.js';
import { hostOf, mayShow, siteName } from './pages/sites.js';
import { sourceScene } from './pages/scene.js';
import { chartScene, seriesColors } from './charts/scene.js';
import { rgb } from './visual-box.js';
import { COINS, PRICE_SOURCE, coinCode, dailyPrices } from './charts/prices.js';
import { change, longDate, parseDate, price, readTable } from './charts/numbers.js';

export const isVisual = (scene) => VISUAL_KINDS.includes(scene.kind);
const DAY_MS = 86400000;

// Two texts say the same when only the kind of quote mark, dash or space differs.
export const plain = (text) => String(text).replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/[\u2018\u2019\u02bc\u2032]/g, '\'').replace(/[\u201c\u201d\u2033]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u2026/g, '...').replace(/\s+/g, ' ').toLowerCase().trim();
// The text of a page breaks at every link, so spaces before , and . don't count either.
const loose = (text) => plain(text).replace(/\s+([.,;:!?)'"-])/g, '$1').replace(/([(-])\s+/g, '$1');
export const says = (text, words) => loose(text).includes(loose(words));

/* drawing: utils/looks/stage.js calls this for these two kinds */
// The heading and the card are the look's own. Without a picture of the page it is the look's quote.
export async function visualOnStage(b) {
  const { scene, time, tall, set, look, tight } = b; const { script } = b.painter;
  if (scene.kind === 'source' && !scene.page.shot) {
    const s = script.sources[scene.page.n - 1]; const label = scene.page.ready ? [...new Set([scene.page.name, scene.page.host])].join(', ') : `The real page from ${s ? hostOf(s.url) : 'the source'} goes here`;
    b.scene = { ...scene, kind: 'quote', heading: `\u201c${scene.page.words}\u201d`, label, icon: '' }; return b.build();
  }
  const head = b.heading({ height: tall ? 220 : 116 }); head.put(b.box.y); const y = b.box.y + head.height + (tall ? 38 : 24); const space = { ...b.box, y, h: b.box.y + b.box.h - y }; const fonts = look.fonts; const { theme } = b;
  if (scene.kind === 'source') { b.live((await sourceScene({ scene, time, theme, box: space, tall })).draw, { at: b.t0 - 0.05 }); return false; }
  const card = (g, rand) => (look.card ? look.card(g, space.w, space.h, theme, rand) : roundBox(g, 0, 0, space.w, space.h, 22, theme.panel, theme.line, 3)); const seen = onCard(card, space, theme); const own = lost(scene, seen); const T = own ? WHITE_CARD : seen;
  b.add({ ...space, at: b.t0 + 0.1, move: set.moves.card, pad: 40 }, own ? (g) => roundBox(g, 0, 0, space.w, space.h, 14, WHITE_CARD.bg) : card);
  const [px, py] = tall ? [40, 36] : [44, 26];
  const data = scene.data ?? (hasNumbers(scene) ? chartData(scene, script) : null); b.live(chartScene({ scene: { ...scene, data }, time, theme: T, box: { x: space.x + px, y: space.y + py, w: space.w - 2 * px, h: space.h - 2 * py }, tall, fonts, tight }).draw, { at: b.t0 }); return false;
}
// A look may paint its card in any color, so the colors on it are worked out from what is really there.
function onCard(card, { w, h }, theme) {
  const small = sprite(w, h, (g) => { card(g, () => 0.5); }); const d = small.getContext('2d').getImageData(Math.round(w * 0.3), Math.round(h * 0.45), Math.round(w * 0.4), 8).data; const sum = [0, 0, 0, 0]; for (let i = 0; i < d.length; i += 1) sum[i % 4] += d[i]; const [r, g, b, a] = sum.map((v) => v / (d.length / 4)); const seen = `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const bg = a < 2 ? theme.bg : blend(theme.bg, seen, a / 255); const text = contrast(theme.onPanel, bg) >= 6 ? theme.onPanel : on(bg); return { bg, panel: blend(bg, text, 0.1), line: blend(bg, text, 0.2), text, muted: readable(blend(text, bg, 0.36), bg, text), accent: contrast(theme.accent, bg) < 1.6 ? text : readable(theme.accent, bg, text, 3) };
}
// Charts with several colors need a card that none of them gets lost on.
const WHITE_CARD = { bg: '#ffffff', panel: '#eceef1', line: '#d5d9df', text: '#14181f', muted: '#59616d', accent: '#257de0' };
const lost = (scene, T) => { const n = scene.chart.type === 'price' ? scene.chart.coins.length : scene.chart.type === 'share' ? scene.items.length : scene.data?.series.length ?? 1; return n > 1 && seriesColors(T).slice(0, n).some((c) => rgb(c).reduce((d, v, i) => d + Math.abs(v - rgb(T.bg)[i]), 0) < 170); };
const hasNumbers = (scene) => scene.chart.type !== 'price' && !scene.chart.file;

/* charts */
const where = (i, scene) => `scene ${i + 1} ("${scene.heading.slice(0, 40)}")`;
function table(series, scene) {
  const { type } = scene.chart; const cells = series.flatMap((s) => s.points).filter((p) => p.value !== null); const dates = series[0].points.map((p) => parseDate(p.label)); const steps = ['day', 'month', 'quarter', 'year'];
  const dated = type === 'line' && dates.every(Boolean) ? steps.find((s) => dates.some((d) => d.step === s)) : false; if (dated) for (let i = 1; i < dates.length; i += 1) if (dates[i].at <= dates[i - 1].at) throw new UserError(`"${scene.heading}": the dates of a line chart have to go from old to new, and "${series[0].points[i].label}" doesn't.`, 'bad_script');
  for (const s of series) s.points.forEach((p, i) => { p.at = dated ? dates[i].at : i; }); return { series, unit: { kind: cells[0].kind, sign: cells[0].sign }, dated };
}
const point = (label, cell) => ({ label, value: cell?.value ?? null, text: cell?.text ?? '', kind: cell?.kind, sign: cell?.sign });

export function chartData(scene, script, { sources = [], folder = null, now = Date.now() } = {}) {
  const c = scene.chart; let series;
  if (c.type === 'number') { const cell = rowOf(`x | ${scene.big}`).cell; series = [{ name: '', kind: cell.kind, points: [point(scene.label, cell)] }]; }
  else if (c.file) {
    const file = path.join(folder, c.file); if (!fs.existsSync(file)) throw new UserError(`The file ${c.file} isn't beside the script (looked in ${folder})`, 'no_file'); if (fs.statSync(file).size > 1_000_000) throw new UserError(`${c.file} is over 1 MB. Cut it down to what the chart should show.`, 'bad_chart');
    let columns = readTable(fs.readFileSync(file, 'utf8'), c.file); if (c.type !== 'line') columns = columns.slice(0, 1); const wrong = columns.flatMap((k) => rowProblems(c.type, k.rows.map((r) => r.cell))); if (columns.length > 3) wrong.push('a line chart has room for 3 columns of numbers');
    if (columns.length > 1 && !wrong.length) { const units = columns.map((k) => k.rows.find((r) => r.cell).cell); if (units.some((u) => u.kind !== units[0].kind || u.sign !== units[0].sign)) wrong.push('all its columns must be the same kind of number. Two different scales on one chart mislead'); if (columns.some((k) => !k.name)) wrong.push('the first row must name each column'); }
    if (wrong.length) throw new UserError(`${c.file}: ${[...new Set(wrong)].join('; ')}.`, 'bad_chart'); series = columns.map((k) => ({ name: k.name, kind: k.rows.find((r) => r.cell).cell.kind, points: k.rows.map((r) => point(r.label, r.cell)) }));
  } else { const rows = scene.items.map(rowOf); series = [{ name: '', kind: rows[0].cell.kind, points: rows.map((r) => point(r.label, r.cell)) }]; }
  // Whose numbers: as the script says, or the one source that has every one of them.
  const named = fromSource(c.from, script.sources); let from = named?.name ?? (/^\d{1,2}$/.test(c.from) ? '' : c.from); let read = sources.find((s) => named && s.url === named.url && s.text);
  if (!from) { const claims = series.flatMap((s) => s.points).flatMap((p) => findFigures(p.text)); read = claims.length ? sources.find((s) => s.text && s.url && claims.every((x) => findFigures(s.text).some((f) => backs(f, x)))) : null; from = read?.name ?? ''; }
  return { ...table(series, scene), about: c.title || null, credit: from ? `Source: ${from.slice(0, 120)}${read ? `. Read ${longDate(now)}` : ''}` : null };
}

async function priceData(scene, { fetchImpl, now }) {
  const { coins, days } = scene.chart; const codes = [...new Set(coins.map(coinCode))]; const got = []; for (const code of codes) got.push({ code, ...await dailyPrices(code, days, { fetchImpl, now }) });
  // To compare coins they start together, on the first day that all of them have.
  const growth = codes.length > 1; const start = Math.max(...got.map((g) => g.points[0].at)); const base = growth ? got[0].points.find((p) => p.at >= start && got.every((g) => g.points.some((q) => q.at === p.at))).at : start; const last = Math.max(...got.map((g) => g.points.at(-1).at));
  const series = got.map((g) => { const from = g.points.find((p) => p.at === base)?.value; return { name: COINS[g.code], short: g.code.toUpperCase(), kind: growth ? 'percent' : 'money', points: g.points.filter((p) => p.at >= base).map((p) => ({ at: p.at, label: longDate(p.at), value: growth ? change(from, p.value) : p.value, text: '' })) }; });
  const about = growth ? `Change in price since ${longDate(base)}` : `${COINS[codes[0]]} price in US dollars, ${longDate(got[0].points[0].at)} to ${longDate(last)}`;
  const facts = got.map((g) => { const p = g.points.filter((q) => q.at >= base); const [a, z] = [p[0], p.at(-1)]; const hi = p.reduce((m, q) => (q.value > m.value ? q : m)); const lo = p.reduce((m, q) => (q.value < m.value ? q : m)); const moved = change(a.value, z.value); return `${COINS[g.code]}, the last ${days} days: ${price(a.value)} on ${longDate(a.at)}. ${price(z.value)} on ${longDate(z.at)}. ${moved < 0 ? 'Down' : 'Up'} ${Math.abs(moved).toFixed(1)}%. Highest daily price ${price(hi.value)} on ${longDate(hi.at)}. Lowest daily price ${price(lo.value)} on ${longDate(lo.at)}.`; }).join('\n');
  return { data: { series, unit: { kind: 'money', sign: '$', price: true }, dated: 'day', growth, about, credit: `Data: ${PRICE_SOURCE.name} (${PRICE_SOURCE.licence}), one price a day, to ${longDate(last)}` }, facts: { name: `Daily prices, ${PRICE_SOURCE.name}`, url: PRICE_SOURCE.url, text: facts }, bad: got.flatMap((g) => g.bad.map((d) => `${COINS[g.code]} ${d}`)) };
}

/* pages */
// For the AI writer: a quote that isn't in its source goes back to be fixed.
export const quoteWarnings = (script, sources) => script.scenes.flatMap((s, i) => { if (s.kind !== 'source') return []; const url = script.sources[s.page.n - 1]?.url; const source = sources.find((x) => x.url === url); return source?.text && !says(source.text, s.page.words) ? [{ where: `scene ${i + 1}`, sentence: s.page.words, why: 'these words are not in that source. Copy one sentence exactly' }] : []; });

const shelf = () => path.join(paths.data, 'pages');
function sweep(now) { try { for (const d of fs.readdirSync(shelf())) { const at = path.join(shelf(), d); if (now - fs.statSync(at).mtimeMs > 14 * DAY_MS) fs.rmSync(at, { recursive: true, force: true }); } } catch { /* there are none yet */ } }
const spot = (url, words, format) => path.join(shelf(), crypto.createHash('sha256').update(JSON.stringify([url, plain(words), format])).digest('hex').slice(0, 20));
function keptShot(dir, now) { try { const shot = JSON.parse(fs.readFileSync(path.join(dir, 'shot.json'), 'utf8')); const files = [shot.line, shot.top].filter(Boolean); return now - shot.seen < DAY_MS && now >= shot.seen && files.every((f) => fs.existsSync(path.join(dir, f))) ? { ...shot, lineFile: path.join(dir, shot.line), topFile: shot.top ? path.join(dir, shot.top) : null } : null; } catch { return null; } }
function saveShot(dir, a) {
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'line.png'), a.line.png); if (a.top) fs.writeFileSync(path.join(dir, 'top.png'), a.top.png);
  const shot = { line: 'line.png', top: a.top ? 'top.png' : null, scale: a.scale, light: a.line.light, marks: a.marks, title: a.title, written: a.written, seen: a.seen, url: a.url }; fs.writeFileSync(path.join(dir, 'shot.json'), JSON.stringify(shot)); return keptShot(dir, a.seen);
}

// Returns the script with its pictures and numbers in it, and what to tell the owner.
// sources: what the text reader got, in the order of the script's "source:" lines.
export async function prepareVisuals(script, { sources = [], folder = null, format = 'wide', settings = {}, byOwner = true, fetchImpl = fetch, capture = capturePage, now = Date.now(), onProgress = () => {} }) {
  const list = script.scenes.map((scene, i) => ({ scene, i })).filter(({ scene }) => isVisual(scene)); const out = { script, extra: [], notes: [], warnings: [], figures: [], pages: 0, quotes: 0 }; if (!list.length) return out;
  const scenes = [...script.scenes]; const put = (i, more) => { scenes[i] = { ...scenes[i], ...more }; }; const drop = (i, why) => { put(i, { kind: 'statement', page: undefined, chart: undefined, data: undefined, items: [], marks: [], big: '', label: '' }); out.notes.push(`${where(i, scenes[i])} is a plain heading now, because ${why}`); };

  for (const { scene, i } of list.filter((x) => x.scene.kind === 'chart')) try {
    onProgress('Getting the numbers');
    if (scene.chart.type === 'price') { const { data, facts, bad } = await priceData(scene, { fetchImpl, now }); put(i, { data }); out.extra.push(facts); if (bad.length) out.notes.push(`Left out a price that can't be right: ${bad.join(', ')}`); continue; }
    if (scene.chart.file && !(byOwner && folder)) throw new UserError('a file can only be used in your own script', 'bad_chart');
    const data = chartData(scene, script, { sources, folder, now }); put(i, { data }); if (!data.credit) out.warnings.push({ where: `scene ${i + 1}`, sentence: scene.heading, label: 'Scene', why: 'shows a chart without saying whose numbers they are. Add a line like: [from] 1' });
    if (scene.chart.file) { const n = data.series.reduce((k, s) => k + s.points.filter((p) => p.value !== null).length, 0); out.figures.push({ where: `scene ${i + 1}`, figure: `${n} numbers`, sentence: `The chart uses ${scene.chart.file}`, status: 'your note', source: scene.chart.file }); out.extra.push({ name: scene.chart.file, url: null, text: data.series.flatMap((s) => s.points.map((p) => `${s.name} ${p.label}: ${p.text}`)).join('.\n') }); }
  } catch (error) { if (byOwner || !['no_prices', 'bad_chart', 'bad_script'].includes(error.code)) throw error; drop(i, error.message); }

  // Every line of the same page is taken in one visit.
  const jobs = new Map(); for (const { scene, i } of list.filter((x) => x.scene.kind === 'source')) { const { url } = script.sources[scene.page.n - 1]; if (!jobs.has(url)) jobs.set(url, []); jobs.get(url).push({ scene, i }); } sweep(now);
  for (const [url, uses] of jobs) {
    const allowed = mayShow(url, settings); const got = new Map(uses.map(({ scene }) => [scene, allowed.ok ? keptShot(spot(url, scene.page.words, format), now) : null])); const need = uses.filter(({ scene }) => !got.get(scene)); const errors = new Map(); const source = sources.find((s) => s.url === url); const name = siteName(url); const host = hostOf(url);
    if (allowed.ok && need.length) {
      onProgress('Getting the pages');
      try { const answers = await capture(url, need.map(({ scene }) => scene.page.words), { format }); need.forEach(({ scene }, k) => { const a = answers[k]; if (a.error) { errors.set(scene, a.error); return; } const landed = mayShow(a.url, settings); if (!landed.ok) { errors.set(scene, new Error(`it leads to another site, and ${landed.why}`)); return; } got.set(scene, saveShot(spot(url, scene.page.words, format), a)); }); }
      catch (error) { for (const { scene } of need) errors.set(scene, error); }
    }
    for (const { scene, i } of uses) {
      const shot = got.get(scene); const { words } = scene.page; const page = { ...scene.page, ready: true, name, host };
      if (shot) { put(i, { page: { ...page, shot } }); out.pages += 1; out.notes.push(`${where(i, scene)} shows the real page from ${host}`); if (!source?.text) out.extra.push({ name: source?.name ?? name, url, text: words }); continue; }
      const why = errors.get(scene)?.message ?? allowed.why; const known = source?.text ? says(source.text, words) : null;
      if (known === false) { const message = `${where(i, scene)}: these words aren't on ${host}: "${words.slice(0, 80)}". Copy one line from the page exactly as it is`; if (byOwner && settings.factCheck !== 'off') throw new UserError(`${message}.`, 'not_on_page'); drop(i, 'its quote isn\'t on the page'); continue; }
      if (known === null) { if (!byOwner) { drop(i, `${host} couldn't be opened to check the quote`); continue; } out.warnings.push({ where: `scene ${i + 1}`, sentence: words, label: 'Scene', why: `is shown as a quote from ${host}, and I couldn't open the page to check it` }); }
      put(i, { page: { ...page, shot: null, why } }); out.quotes += 1; out.notes.push(`${where(i, scene)} is a plain quote, not a picture of the page: ${why}`);
    }
  }
  return { ...out, script: { ...script, scenes } };
}

// Adds what was found here to the result of the fact check.
export function addToFacts(facts, { warnings, figures }) {
  if (!warnings.length && !figures.length) return facts; const all = [...facts.figures, ...figures]; const open = all.filter((f) => !['in source', 'your note'].includes(f.status)); const w = [...facts.warnings, ...warnings];
  return { ...facts, figures: all, warnings: w, needsReview: open.length + w.length > 0, summary: `${all.length - open.length} of ${all.length} figures backed${partly(all)}${w.length ? `, ${w.length} wording warning${w.length > 1 ? 's' : ''}` : ''}. Statements without numbers are not checked by this tool.` };
}

// Puts the pictures and the numbers in the video's own folder, so that a chart or a page can
// be traced later, and a video that waited for a yes still has them.
export function keepVisuals(script, folder) {
  const to = path.join(folder, 'sources'); script.scenes.forEach((s, i) => {
    if (s.page?.shot) { fs.mkdirSync(to, { recursive: true }); for (const [key, name] of [['lineFile', 'line'], ['topFile', 'top']]) if (s.page.shot[key]) { const file = path.join(to, `scene-${i + 1}-page-${name}.png`); if (path.resolve(s.page.shot[key]) !== path.resolve(file)) fs.copyFileSync(s.page.shot[key], file); s.page.shot[key] = file; } }
    if (s.data) { fs.mkdirSync(to, { recursive: true }); const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }; const rows = s.data.series[0].points.map((p, k) => [p.label, ...s.data.series.map((q) => q.points[k]?.text || q.points[k]?.value || '')]); fs.writeFileSync(path.join(to, `scene-${i + 1}-chart.csv`), `${[['label', ...s.data.series.map((q) => q.name || 'number')], ...rows, [], [s.data.credit ?? '']].map((r) => r.map(cell).join(',')).join('\n')}\n`); }
  });
}
