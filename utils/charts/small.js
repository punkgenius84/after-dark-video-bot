// A price chart in a corner of the picture. A phone shows it at the size of a stamp, so it has the
// price in big numbers, how it moved, one line, and the first and last day. The highest and lowest
// price stand at the line, because the scale of a small chart is not at zero.
import { drop } from '../draw.js';
import { clamp, ease, fontsOf, oneLine } from '../visual-box.js';
import { textWidth } from '../draw.js';
import { change, price, shortDate } from './numbers.js';
import { seriesColors } from './scene.js';

export const goesSmall = (scene, box) => box.w <= 680 && scene.kind === 'chart' && scene.chart.type === 'price' && Boolean(scene.data?.series?.length);
export function smallChart({ scene, time, theme: T, box, fonts }) {
  const { data } = scene; const F = fontsOf(fonts, true); const { series, growth, mark } = data; const u = box.w / 560; const t0 = time.start; const colors = series.length > 1 ? seriesColors(T) : [T.accent]; const all = series.map((s) => s.points.filter((p) => p.value !== null)); const last = mark ?? all[0].at(-1); const said = (v) => (growth ? `${v > 0 ? '+' : ''}${v.toFixed(1)}%` : price(v));
  const date = (at) => shortDate(at, 'day'); const put = (g, text, x, y, size, color, align = 'left', face = F.bold) => { const f = `${Math.round(size)}px ${face}`; g.font = f; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(text, x, y + drop(f)); };
  const { x, w } = box; const top = box.y; const bottom = box.y + box.h; const creditY = bottom - 9 * u; const dayY = bottom - 40 * u; const lineTop = top + (series.length > 1 ? 74 + 44 * series.length : 178) * u; const lineBottom = bottom - 74 * u;
  const from = Math.min(...all.map((p) => p[0].at)); const to = Math.max(...all.map((p) => p.at(-1).at)); const values = all.flat().map((p) => p.value); const [low, high] = [Math.min(...values), Math.max(...values)]; const X = (at) => x + 6 + (at - from) / (to - from || 1) * (w - 12); const Y = (v) => lineBottom - (v - low) / (high - low || 1) * (lineBottom - lineTop);
  const name = oneLine(mark ? `${series[0].name}, ${date(mark.at)}` : growth ? 'Change in price' : `${series[0].name} price`, `${Math.round(34 * u)}px ${F.bold}`, w); const credit = oneLine(data.credit ?? '', `${Math.round(17 * u)}px ${F.text}`, w);
  return { draw(g, t) {
    const k = ease((t - t0 - 0.15) / 1.1); g.save(); g.letterSpacing = '0px'; put(g, name, x, top + 20 * u, 34 * u, T.text);
    if (series.length > 1) series.forEach((s, i) => { put(g, s.name, x + 30 * u, top + (76 + 44 * i) * u, 32 * u, T.text); g.fillStyle = colors[i]; g.beginPath(); g.arc(x + 11 * u, top + (76 + 44 * i) * u, 9 * u, 0, 7); g.fill(); put(g, said(all[i].at(-1).value), x + w, top + (76 + 44 * i) * u, 36 * u, T.text, 'right'); });
    else { const big = said(last.value); const size = Math.min(84 * u, 84 * u * (w * 0.62) / textWidth(big, `${Math.round(84 * u)}px ${F.bold}`)); put(g, big, x, top + 88 * u, size, T.accent); const move = change(all[0][0].value, last.value); const up = move >= 0; put(g, `${up ? '+' : ''}${move.toFixed(1)}%`, x + w, top + 78 * u, 40 * u, T.text, 'right'); put(g, `since ${date(all[0][0].at)}`, x + w, top + 114 * u, 22 * u, T.muted, 'right', F.text); }
    g.save(); g.beginPath(); g.rect(x - 4, lineTop - 60, 10 + (w + 4) * k, lineBottom - lineTop + 120); g.clip(); g.lineWidth = 6 * u; g.lineJoin = 'round'; g.lineCap = 'round'; all.forEach((points, i) => { g.strokeStyle = colors[i]; g.beginPath(); points.forEach((p, n) => (n ? g.lineTo(X(p.at), Y(p.value)) : g.moveTo(X(p.at), Y(p.value)))); g.stroke(); }); g.restore();
    if (k > 0.98) { g.globalAlpha *= clamp((t - t0 - 1.1) / 0.3); if (series.length === 1) { const hi = all[0].find((p) => p.value === high); const lo = all[0].find((p) => p.value === low); for (const [p, up] of [[hi, true], [lo, false]]) { const text = said(p.value); const half = textWidth(text, `${Math.round(23 * u)}px ${F.bold}`) / 2; put(g, text, Math.max(x + half, Math.min(x + w - half, X(p.at))), Y(p.value) + (up ? -19 : 20) * u, 23 * u, T.muted, 'center'); } } const dot = mark ?? all[0].at(-1); if (series.length === 1) { g.fillStyle = T.accent; g.beginPath(); g.arc(X(dot.at), Y(dot.value), 11 * u, 0, 7); g.fill(); g.lineWidth = 4 * u; g.strokeStyle = T.bg; g.stroke(); } g.globalAlpha = 1; }
    put(g, date(from), x, dayY, 24 * u, T.muted, 'left', F.text); put(g, date(to), x + w, dayY, 24 * u, T.muted, 'right', F.text); put(g, credit, x, creditY, 17 * u, T.muted, 'left', F.text); g.restore();
  } };
}
