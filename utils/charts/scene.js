// Draws a [chart] scene. Bars start at zero. A line's axis may start higher, and then the
// chart says so. A day without a number is a gap. Nothing on it moves through a wrong number.
import { drawLines, drop, fit, roundBox, textWidth } from '../draw.js';
import { bulletTimes } from '../timeline.js';
import { change, niceTicks, parseDate, percent, price, shortDate, tick } from './numbers.js';
import { clamp, ease, faded, fontsOf, glide, isDark, oneLine, seeThrough } from '../visual-box.js';

// Five colors that people who see color differently can still tell apart, for dark and light looks.
const COLORS = { dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'], light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'] };
export const seriesColors = (theme) => COLORS[isDark(theme.bg) ? 'dark' : 'light'];

// box: the space on the look's card. theme: bg is the card's color, and the rest stands out from it.
export function chartScene({ scene, time, theme, box, tall, fonts, tight = false }) {
  const F = fontsOf(fonts, tight); const { chart } = scene; const data = scene.data ?? null; const t0 = time.start + 0.1; const parts = []; const small = tall ? 36 : 30; let { y } = box; const about = data?.about ?? chart.title; const lineIt = data && ['line', 'price'].includes(chart.type);
  if (about) { const b = fit(about, F.text, { width: box.w, height: tall ? 110 : 52, max: tall ? 42 : 36, min: 20, leading: 1.25 }); const at = y; parts.push({ draw: (ctx, t) => faded(ctx, ease((t - t0 - 0.2) / 0.5), () => drawLines(ctx, b, box.x, at, theme.muted)) }); y = at + b.height + (tall ? 34 : 20); }
  const foot = [data?.credit, lineIt ? axisNote(data, tall) : null].filter(Boolean); const footFont = `${small - 3}px ${F.number}`; const lines = foot.length ? fitFoot(foot, footFont, box.w, tall ? 3 : 2) : []; const footH = lines.length * (small + 4); const bottom = box.y + box.h - footH - (footH ? 14 : 0);
  if (lines.length) parts.push({ draw: (ctx, t) => faded(ctx, ease((t - t0 - 0.6) / 0.5), () => lines.forEach((l, i) => put(ctx, l, box.x, bottom + 14 + (small + 4) * (i + 0.5), footFont, theme.muted))) });
  const area = { x: box.x, y, w: box.w, h: bottom - y, tall, small }; const tools = { area, theme, time, t0, chart, F };
  parts.push(!data ? waiting(tools) : { bar: bars, line: lineChart, price: lineChart, share, number: bigNumber }[chart.type](data, tools));
  return { draw(ctx, t) { ctx.letterSpacing = '0px'; for (const p of parts) p.draw(ctx, t); } };
}
// Where the scale of a line begins, when that isn't zero.
function scaleOf({ series, growth }, tall) { const v = series.flatMap((s) => s.points).map((p) => p.value).filter((x) => x !== null); return niceTicks(Math.min(...v, ...(growth ? [0] : [])), Math.max(...v, ...(growth ? [0] : [])), tall ? 5 : 4); }
export function axisNote(data, tall) { const t = scaleOf(data, tall); return !data.growth && t[0] > 0 ? `The scale starts at ${tick(t[0], data.unit, t[1] - t[0]).replace(/(\.\d\d\d*?)0+(?=\D|$)/, '$1')}, not at zero` : null; }

function fitFoot(texts, font, width, most) {
  const out = []; let line = ''; for (const w of texts.join('  ·  ').split(' ')) { const next = line ? `${line} ${w}` : w; if (line && textWidth(next, font) > width) { out.push(line); line = w; } else line = next; } out.push(line);
  if (out.length > most) { out.length = most; out[most - 1] = oneLine(`${out[most - 1]} …`, font, width); } return out.map((l) => l.replace(/^·\s*|\s*·$/g, '').trim());
}
// A preview before the prices are here.
function waiting({ area, theme, t0, F }) { const b = fit('The real numbers go here when you make the video', F.text, { width: area.w * 0.8, height: 160, max: 44, min: 24 }); return { draw: (ctx, t) => faded(ctx, ease((t - t0 - 0.3) / 0.5), () => { roundBox(ctx, area.x, area.y, area.w, area.h, 22, theme.panel, theme.line, 3); drawLines(ctx, b, area.x + area.w / 2, area.y + (area.h - b.height) / 2, theme.text, 'center'); }) }; }

const put = (ctx, text, x, y, font, color, align = 'left', base = 'middle') => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.letterSpacing = '0px'; ctx.fillText(text, x, y + drop(font)); };
// Each one comes in when it is spoken, and the last is done well before the scene ends.
function moments(texts, { time, t0 }, lead = 0.5) { const end = Math.max(t0 + lead, time.end - 1.5); const said = bulletTimes(texts, time.sentences); let was = 0; return said.map((s, i) => { const at = clamp(s, t0 + lead + i * 0.18, end); was = Math.max(was + (i ? 0.12 : 0), at); return was; }); }

function bars({ series }, { area, theme, time, t0, F }) {
  const rows = series[0].points; const n = rows.length; const dates = rows.every((r) => parseDate(r.label)); const values = rows.map((r) => r.value); const low = Math.min(0, ...values); const high = Math.max(0, ...values); const at = moments(rows.map((r) => `${r.label} ${r.text}`), { time, t0 });
  if (dates) { // over time: columns, left to right
    const labelSize = area.small + 2; const sized = (list) => { let size = area.tall ? 50 : 46; while (size > 20 && list.some((x) => textWidth(x, `${size}px ${F.bold}`) > area.w / n - 14)) size -= 2; return size; }; let shown = rows.map((r) => r.text); let size = sized(shown); if (size < 36) { shown = shown.map(compact); size = sized(shown); } if (size < 22) tooTight(rows); const nameFont = `${labelSize}px ${F.text}`; const font = `${size}px ${F.bold}`;
    const top = area.y + size * 1.5; const base = area.y + area.h - labelSize * 1.6; const negative = low < 0 ? size * 1.4 : 0; const scale = (base - negative - top) / (high - low || 1); const zero = top + high * scale; const slot = area.w / n; const w = Math.min(slot * 0.62, area.tall ? 150 : 190);
    const names = rows.map((r) => (textWidth(r.label, nameFont) <= slot - 10 ? r.label : shortDate(parseDate(r.label).at, parseDate(r.label).step))); const turn = names.some((name) => textWidth(name, nameFont) > slot - 8) ? 2 : 1;
    return { draw(ctx, t) {
      faded(ctx, ease((t - t0 - 0.3) / 0.4), () => { ctx.fillStyle = theme.muted; ctx.fillRect(area.x, zero - 1.5, area.w, 3); names.forEach((name, i) => { if (i % turn === 0) put(ctx, name, area.x + slot * (i + 0.5), base + labelSize * 0.95, nameFont, theme.muted, 'center'); }); });
      rows.forEach((r, i) => { const k = ease((t - at[i]) / 0.8); if (k <= 0) return; const x = area.x + slot * (i + 0.5) - w / 2; const h = Math.abs(r.value) * scale * k; bar(ctx, x, r.value < 0 ? zero : zero - h, w, h, r.value < 0 ? 'down' : 'up', theme.accent); faded(ctx, (t - at[i] - 0.55) / 0.3, () => put(ctx, shown[i], x + w / 2, r.value < 0 ? zero + h + size * 0.8 : zero - h - size * 0.75, font, theme.text, 'center')); });
    } };
  }
  const row = area.h / n; const thick = Math.min(row * 0.42, area.tall ? 72 : 58); let nameSize = Math.min(area.tall ? 44 : 38, row * 0.36); while (nameSize > 28 && rows.some((r) => textWidth(r.label, `${nameSize}px ${F.text}`) > area.w)) nameSize -= 1; if (nameSize < 20) tooTight(rows); const nameFont = `${nameSize}px ${F.text}`; const size = Math.min(area.tall ? 52 : 46, thick * 0.95, 60); const font = `${size}px ${F.bold}`; const side = Math.max(...rows.map((r) => textWidth(r.text, font))) + 24;
  const left = low < 0 ? side : 0; const scale = (area.w - side - left) / (high - low || 1); const zero = area.x + left - low * scale;
  return { draw(ctx, t) {
    rows.forEach((r, i) => {
      const y = area.y + row * i; const mid = y + nameSize * 1.35 + thick / 2; faded(ctx, ease((t - t0 - 0.3 - i * 0.06) / 0.4), () => put(ctx, oneLine(r.label, nameFont, area.w), area.x, y + nameSize * 0.65, nameFont, theme.text));
      const k = ease((t - at[i]) / 0.8); const w = Math.abs(r.value) * scale * k; if (k > 0) bar(ctx, r.value < 0 ? zero - w : zero, mid - thick / 2, w, thick, r.value < 0 ? 'left' : 'right', theme.accent);
      faded(ctx, (t - at[i] - 0.55) / 0.3, () => put(ctx, r.text, r.value < 0 ? zero - w - 16 : zero + w + 16, mid + size * 0.03, font, theme.text, r.value < 0 ? 'right' : 'left'));
    }); faded(ctx, ease((t - t0 - 0.3) / 0.4), () => { ctx.fillStyle = theme.muted; rows.forEach((_, i) => ctx.fillRect(zero - 1.5, area.y + row * i + nameSize * 1.35 - 6, 3, thick + 12)); });
  } };
}
// "$6.9 billion" as "$6.9B", where a narrow column would make the long one too small to read.
export const compact = (text) => text.replace(/\s*\b(thousand|million|billion|trillion)\b/i, (_, w) => ({ t: { h: 'K', r: 'T' }[w[1].toLowerCase()], m: 'M', b: 'B' }[w[0].toLowerCase()]));
// Round only at the end that shows the number. The end on the zero line stays square.
function bar(ctx, x, y, w, h, way, color) { if (w < 0.5 || h < 0.5) return; const r = Math.min(10, w / 2, h / 2); ctx.beginPath(); ctx.roundRect(x, y, w, h, { up: [r, r, 0, 0], down: [0, 0, r, r], right: [0, r, r, 0], left: [r, 0, 0, r] }[way]); ctx.fillStyle = color; ctx.fill(); }
function tooTight(rows) { fit(rows.map((r) => r.label).join(', '), 'sans-serif', { width: 10, height: 10, max: 30, min: 28 }); }

function lineChart({ series, unit, dated, growth }, { area, theme, time, t0, F }) {
  const colors = seriesColors(theme); const many = series.length > 1; const color = (i) => (many ? colors[i] : theme.accent); const all = series.flatMap((s) => s.points).filter((p) => p.value !== null); const show = (v) => (growth ? percent(v) : unit.price ? price(v) : null);
  const ticks = scaleOf({ series, growth }, area.tall); const [low, high] = [ticks[0], ticks.at(-1)]; const step = ticks[1] - ticks[0]; const tickText = ticks.map((v) => (growth ? `${v > 0 ? '+' : ''}${tick(v, { kind: 'percent' }, step)}` : tick(v, unit, step)));
  const axis = `${area.small}px ${F.number}`; const size = area.tall ? 50 : 46; const font = `${size}px ${F.bold}`; const small = `${area.small}px ${F.bold}`; const left = Math.max(...tickText.map((x) => textWidth(x, axis))) + 24; const endText = series.map((s) => { const p = s.points.findLast((q) => q.value !== null); return show(p.value) ?? p.text; });
  const tags = series.map((s) => (many ? s.short ?? (s.name.length < 7 ? s.name : '') : '')); const right = Math.max(...endText.map((x, i) => textWidth(x, font) + (tags[i] ? 14 + textWidth(tags[i], small) : 0))) + (many ? 62 : 34); const legend = many ? area.small * 1.9 : 0; const plot = { x: area.x + left, y: area.y + size * 0.6 + legend, w: area.w - left - right }; plot.h = area.y + area.h - area.small * 1.9 - plot.y;
  const xs = all.map((p) => p.at); const [x0, x1] = [Math.min(...xs), Math.max(...xs)]; const X = (at) => plot.x + (at - x0) / (x1 - x0 || 1) * plot.w; const Y = (v) => plot.y + (high - v) / (high - low) * plot.h;
  const length = time.end - time.start; const from = t0 + 0.6; const draws = clamp(length * 0.45, 1.4, 4.5); const until = Math.min(from + draws, Math.max(from + 1, time.end - 1.6));
  // Dates under the line: as many as fit without touching, the first and last always.
  const labels = []; const mayBe = dated ? Array.from({ length: 5 }, (_, i) => x0 + (x1 - x0) * i / 4) : series[0].points.map((p) => p.at); const stepName = dated && x1 - x0 > 500 * 86400000 && dated === 'day' ? 'month' : dated;
  for (const [i, at] of (dated && series[0].points.length > 6 ? mayBe.map((a) => series[0].points.reduce((b, p) => (Math.abs(p.at - a) < Math.abs(b - a) ? p.at : b), x0)) : series[0].points.map((p) => p.at)).entries()) { const text = dated ? shortDate(at, stepName) : series[0].points[i].label; const w = textWidth(text, axis); const x = clamp(X(at), plot.x + w / 2 - left * 0.5, area.x + area.w - w / 2); labels.push({ text, x, w, last: false }); } labels.at(-1).last = true;
  const kept = []; for (const l of labels) { while (kept.length && kept.at(-1).x + kept.at(-1).w / 2 + 28 > l.x - l.w / 2) { if (l.last && kept.length > 1) kept.pop(); else { l.skip = true; break; } } if (!l.skip) kept.push(l); }
  const seriesPaths = series.map((s) => pieces(s.points, dated)); // the highest and lowest day, when a single line has room for their names
  const spots = []; if (!many && series[0].points.length > 12) { const p = series[0].points.filter((q) => q.value !== null); for (const [who, up] of [[p.reduce((a, b) => (b.value > a.value ? b : a)), true], [p.reduce((a, b) => (b.value < a.value ? b : a)), false]]) { const text = `${show(who.value) ?? who.text}${dated ? `, ${shortDate(who.at, dated)}` : ''}`; const w = textWidth(text, small); const x = clamp(X(who.at), plot.x + w / 2, plot.x + plot.w - w / 2); const y = Y(who.value) + (up ? -1 : 1) * area.small * 1.05; if (who !== p.at(-1) && !(x + w / 2 > plot.x + plot.w - 20 && Math.abs(y - Y(p.at(-1).value)) < size) && y > area.y && y < plot.y + plot.h + 4) spots.push({ who, text, x, y }); } }
  const ends = series.map((s, i) => { const p = s.points.findLast((q) => q.value !== null); return { p, i, y: Y(p.value) }; }).sort((a, b) => a.y - b.y); const need = size * 1.12; for (let i = 1; i < ends.length; i += 1) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + need); const over = ends.at(-1).y + need / 2 - (plot.y + plot.h + 6); if (over > 0) for (const e of ends) e.y -= over;
  return { draw(ctx, t) {
    faded(ctx, ease((t - t0 - 0.25) / 0.4), () => { ticks.forEach((v, i) => { const zero = growth && v === 0; ctx.fillStyle = zero ? theme.muted : theme.line; ctx.fillRect(plot.x, Y(v) - (zero ? 1.5 : 1), plot.w, zero ? 3 : 2); put(ctx, tickText[i], plot.x - 20, Y(v), axis, theme.muted, 'right'); }); for (const l of kept) put(ctx, l.text, l.x, plot.y + plot.h + area.small * 1.2, axis, theme.muted, 'center');
      if (many) { let x = area.x; series.forEach((s, i) => { ctx.beginPath(); ctx.arc(x + 11, area.y + area.small * 0.6, 11, 0, 7); ctx.fillStyle = color(i); ctx.fill(); put(ctx, s.name, x + 32, area.y + area.small * 0.6, small, theme.text); x += 32 + textWidth(s.name, small) + 48; }); } });
    const reach = plot.x + plot.w * glide((t - from) / (until - from)); if (t <= from) return; const done = t >= until;
    ctx.save(); ctx.beginPath(); ctx.rect(plot.x - 8, area.y - 40, reach - plot.x + (done ? 40 : 8), area.h + 80); ctx.clip(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    seriesPaths.forEach((runs, i) => { for (const run of runs) { if (run.length === 1) { ctx.beginPath(); ctx.arc(X(run[0].at), Y(run[0].value), 6, 0, 7); ctx.fillStyle = color(i); ctx.fill(); continue; } const trace = () => { ctx.beginPath(); run.forEach((p, k) => (k ? ctx.lineTo(X(p.at), Y(p.value)) : ctx.moveTo(X(p.at), Y(p.value)))); }; if (!many) { trace(); ctx.lineTo(X(run.at(-1).at), plot.y + plot.h); ctx.lineTo(X(run[0].at), plot.y + plot.h); ctx.fillStyle = seeThrough(theme.accent, 0.11); ctx.fill(); } trace(); ctx.strokeStyle = color(i); ctx.lineWidth = area.tall ? 7 : 6; ctx.stroke(); } }); ctx.restore();
    for (const s of spots) if (X(s.who.at) <= reach) { dot(ctx, X(s.who.at), Y(s.who.value), 9, theme.accent, theme.bg); put(ctx, s.text, s.x, s.y, small, theme.text, 'center'); }
    if (done) faded(ctx, (t - until) / 0.35, () => { for (const e of ends) { dot(ctx, X(e.p.at), Y(e.p.value), 13, color(e.i), theme.bg); if (many && Math.abs(e.y - Y(e.p.value)) > 6) { ctx.beginPath(); ctx.moveTo(X(e.p.at) + 14, Y(e.p.value)); ctx.lineTo(X(e.p.at) + 28, e.y); ctx.strokeStyle = theme.muted; ctx.lineWidth = 2; ctx.stroke(); } const x = X(e.p.at) + (many ? 60 : 32); if (many) { ctx.beginPath(); ctx.arc(x - 18, e.y, 9, 0, 7); ctx.fillStyle = color(e.i); ctx.fill(); } put(ctx, endText[e.i], x, e.y, font, theme.text); if (tags[e.i]) put(ctx, tags[e.i], x + textWidth(endText[e.i], font) + 14, e.y + size * 0.08, small, theme.muted); } });
  } };
}
const dot = (ctx, x, y, r, fill, ring) => { ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.fillStyle = ring; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
// Splits a line where numbers are missing, so nobody sees a line through days without data.
export function pieces(points, dated) { const steps = points.slice(1).map((p, i) => p.at - points[i].at).sort((a, b) => a - b); const usual = steps[Math.floor(steps.length / 2)] ?? 0; const runs = []; let run = []; let was = null; for (const p of points) { const gap = p.value === null || (dated && was !== null && p.at - was > usual * 1.6); if (gap && run.length) { runs.push(run); run = []; } if (p.value !== null) { run.push(p); was = p.at; } } if (run.length) runs.push(run); return runs; }

function share({ series }, { area, theme, time, t0, F }) {
  const rows = series[0].points; const colors = seriesColors(theme); const inPercent = series[0].kind === 'percent'; const sum = rows.reduce((n, r) => n + r.value, 0); const whole = inPercent ? Math.max(100, sum) : sum; const at = moments(rows.map((r) => `${r.label} ${r.text}`), { time, t0 });
  if (rows.length === 1) { // one share of a whole: a hundred squares, that many filled
    const r = rows[0]; const side = Math.min(area.h, area.tall ? area.w * 0.78 : area.w * 0.42, area.tall ? area.h - 330 : area.h); const cell = side / 10; const gx = area.tall ? area.x + (area.w - side) / 2 : area.x; const gy = area.y + (area.tall ? 0 : (area.h - side) / 2); const box = area.tall ? { x: area.x, y: gy + side + 30, w: area.w, h: area.y + area.h - gy - side - 30 } : { x: gx + side + 90, y: area.y, w: area.w - side - 90, h: area.h };
    const big = fit(r.text, F.display, { width: box.w, height: area.tall ? 170 : 240, max: area.tall ? 160 : 210, min: 60, maxLines: 1, leading: 1.05 }); const name = fit(r.label, F.text, { width: box.w, height: Math.max(60, box.h - big.height - 10), max: area.tall ? 50 : 52, min: 24, leading: 1.2 }); const y = area.tall ? box.y : box.y + (box.h - big.height - name.height - 10) / 2; const middle = area.tall ? box.x + box.w / 2 : box.x; const way = area.tall ? 'center' : 'left';
    return { draw(ctx, t) { for (let i = 0; i < 100; i += 1) { const k = ease((t - t0 - 0.3 - i * 0.002) / 0.3); if (k <= 0) continue; const x = gx + (i % 10) * cell; const cy = gy + Math.floor(i / 10) * cell; const p = cell * 0.09; const full = clamp(r.value - i); faded(ctx, k, () => { ctx.fillStyle = theme.line; ctx.beginPath(); ctx.roundRect(x + p, cy + p, cell - 2 * p, cell - 2 * p, cell * 0.16); ctx.fill(); if (full > 0) faded(ctx, (t - at[0] - i * 0.008) / 0.2, () => { ctx.save(); ctx.clip(); ctx.fillStyle = theme.accent; ctx.fillRect(x + p, cy + p, (cell - 2 * p) * full, cell - 2 * p); ctx.restore(); }); }); } faded(ctx, ease((t - at[0] - 0.4) / 0.4), () => { drawLines(ctx, big, middle, y, theme.accent, way); drawLines(ctx, name, middle, y + big.height + 10, theme.text, way); }); } };
  }
  const rest = inPercent && whole - sum > 0.6; const list = [...rows.map((r, i) => ({ ...r, color: colors[i], at: at[i] })), ...(rest ? [{ label: 'Everything else', text: '', value: whole - sum, color: theme.line, at: at.at(-1) + 0.35 }] : [])]; const thick = area.tall ? 150 : 116; const gap = 4; const row = Math.min((area.h - thick - 40) / list.length, area.tall ? 120 : 84); const size = Math.min(area.tall ? 50 : 44, row * 0.58); if (size < 22) tooTight(rows); const nameFont = `${size}px ${F.text}`; const font = `${size}px ${F.bold}`; const wide = Math.max(...list.map((r) => textWidth(r.text, font))); const y0 = area.y + Math.max(0, (area.h - thick - 40 - row * list.length) / 2); let x = area.x; for (const r of list) { r.x = x; r.w = r.value / whole * area.w; x += r.w; }
  return { draw(ctx, t) { faded(ctx, ease((t - t0 - 0.3) / 0.4), () => roundBox(ctx, area.x, y0, area.w, thick, 14, theme.panel)); ctx.save(); ctx.beginPath(); ctx.roundRect(area.x, y0, area.w, thick, 14); ctx.clip(); for (const r of list) { const k = ease((t - r.at) / 0.7); if (k > 0) { ctx.fillStyle = r.color; ctx.fillRect(r.x, y0, Math.max(1, (r.w - gap) * k), thick); } } ctx.restore();
    list.forEach((r, i) => faded(ctx, ease((t - r.at) / 0.4), () => { const y = y0 + thick + 40 + row * (i + 0.5); roundBox(ctx, area.x, y - size * 0.42, size * 0.84, size * 0.84, 8, r.color); put(ctx, r.text, area.x + size * 1.35, y, font, theme.text); put(ctx, oneLine(r.label, nameFont, area.w - size * 1.35 - wide - 30), area.x + size * 1.35 + (wide ? wide + 30 : 0), y, nameFont, r.text ? theme.text : theme.muted); })); } };
}

// The figure's own letters drop into place one after the other. It never counts up, because
// every number on the way would be a wrong one.
function bigNumber({ series }, { area, theme, time, t0, F }) {
  const r = series[0].points[0]; const big = fit(r.text, F.display, { width: area.w, height: area.h * 0.62, max: area.tall ? 230 : 300, min: 70, leading: 1.1, maxLines: 2 }); const name = r.label ? fit(r.label, F.text, { width: area.w, height: area.h - big.height - 80, max: area.tall ? 58 : 54, min: 26, leading: 1.2 }) : null; const y = area.y + (area.h - big.height - 70 - (name?.height ?? 0)) / 2; const digits = r.text.replace(/[^\d.,]/g, '').replace(/[.,]$/, ''); const said = time.sentences.find((s) => s.text.includes(digits)) ?? time.sentences[0]; const at = clamp(said.start - 0.1, t0 + 0.4, Math.max(t0 + 0.4, time.end - 2)); let n = 0; const letters = big.lines.flatMap((l, row) => [...l].map((c, i, all) => ({ c, row, x: textWidth(all.slice(0, i).join(''), big.font), n: n++ })));
  return { draw(ctx, t) { for (const l of letters) { const k = ease((t - at - l.n * 0.07) / 0.45); if (k <= 0) continue; const top = y + l.row * big.leading; ctx.save(); ctx.beginPath(); ctx.rect(area.x - 20, top - big.leading * 0.06, area.w + 40, big.leading * 1.12); ctx.clip(); faded(ctx, k * 1.6, () => put(ctx, l.c, area.x + l.x, top + big.leading / 2 + (1 - k) * big.leading, big.font, theme.accent)); ctx.restore(); } const after = at + n * 0.07 + 0.25; const k = ease((t - after) / 0.6); if (k > 0) roundBox(ctx, area.x, y + big.height + 18, Math.max(1, Math.min(area.w, textWidth(big.lines[0], big.font)) * k), 10, 5, theme.accent); if (name) faded(ctx, ease((t - after) / 0.5), () => drawLines(ctx, name, area.x, y + big.height + 56, theme.text)); } };
}
export { change };
