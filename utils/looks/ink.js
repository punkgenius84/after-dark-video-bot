// Ink: a dark sheet, slow clouds of ink in water, and marks made with one brush.
import { clamp, dice, drawIcon, ease, fade, line, mix, on, softSpot, sprite, swing, wave } from './kit.js';

// One stroke of a wide brush, with the bristles showing where it starts and lifts off.
export function brush(g, x, y, w, h, color, rand, { dry = 0.5, n = Math.max(6, Math.round(h / 3.2)) } = {}) {
  g.save(); g.strokeStyle = color; g.lineCap = 'round'; const bow = (rand() - 0.5) * h * 0.5;
  for (let i = 0; i < n; i += 1) { const v = (i + 0.5) / n; const edge = Math.abs(v - 0.5) * 2; const a = x + rand() * w * 0.035 * (1 + edge); const b = x + w - rand() ** 2 * w * 0.26 * dry - edge * w * 0.03; const yy = y + v * h; g.lineWidth = h / n * (1.35 + rand() * 0.8); g.globalAlpha = 0.82 + rand() * 0.18; g.beginPath(); g.moveTo(a, yy); g.quadraticCurveTo(x + w / 2, yy + bow, b, yy + (rand() - 0.5) * h * 0.12); g.stroke(); }
  g.restore();
}
// A ring drawn in one turn, thick where the brush lands and dry where it ends.
function ring(g, c, r, wide, color, rand) {
  g.save(); g.strokeStyle = color; g.lineCap = 'round'; const n = 15; const from = -2.0;
  for (let i = 0; i < n; i += 1) { const v = (i + 0.5) / n; const rr = r - wide / 2 + v * wide; const end = from + Math.PI * 2 * (0.985 - rand() * 0.1 - Math.abs(v - 0.4) * 0.12); g.lineWidth = wide / n * (1.2 + rand() * 0.9); g.globalAlpha = 0.75 + rand() * 0.25; g.beginPath(); g.arc(c + (v - 0.5) * wide * 0.3, c, rr, from + rand() * 0.08, end); g.stroke(); }
  g.restore();
}
function cloud(w, h, color, seed) { return sprite(w, h, (g) => { const r = dice(seed); for (let i = 0; i < 26; i += 1) { const s = h * (0.12 + r() * 0.26); const a = r() * Math.PI * 2; const d = r() ** 0.7 * 0.3; const x = w / 2 + Math.cos(a) * d * w; const y = h / 2 + Math.sin(a) * d * h; g.globalAlpha = 0.32; g.drawImage(softSpot(Math.max(2, Math.round(s)), color, 0.9), x - s, y - s); } }); }

export default {
  id: 'ink', name: 'Ink', group: 'Clean', blurb: 'Dark and quiet, with a brush line. Fits any channel',
  tags: ['any', 'opinion', 'business', 'law'], suits: { kinds: ['explainer', 'compare', 'reaction'], energy: ['calm', 'steady'] },
  colors: { back: '#10151d', main: '#f6b73c', second: '#7fb2ff' }, text: '#f4f0e6',
  behind: (t) => [t.hush(mix(t.bg, t.second, 0.16))],
  set: { rule: { before: false, size: 26, wide: 330, space: 26 }, row: { badge: 74, gap: 6, pad: 6, space2: 34, space: 34, max: 142 }, moves: { icon: 'fade', rule: 'wipe', title: 'wipe', head: 'wipe', row: 'wipe', figure: 'wipe', label: 'rise', quote: 'wipe', column: 'wipe', cell: 'fade', card: 'wipe' }, pace: 0.5, leave: 'none', quote: { side: 150 } },
  scenery({ W, H, theme }) {
    const base = sprite(W, H, (g) => { g.fillStyle = theme.bg; g.fillRect(0, 0, W, H); const r = g.createRadialGradient(W * 0.3, H * 0.2, 0, W * 0.3, H * 0.2, W * 0.9); r.addColorStop(0, fade(mix(theme.bg, theme.text, 0.05), 1)); r.addColorStop(1, fade(theme.bg, 0)); g.fillStyle = r; g.fillRect(0, 0, W, H); });
    const tint = mix(theme.bg, theme.dark ? '#000000' : theme.second, theme.dark ? 0.62 : 0.2); const a = cloud(220, 150, tint, 3); const b = cloud(170, 170, theme.hush(mix(theme.bg, theme.second, 0.2)), 8); const big = Math.max(W, H);
    return { draw(g, t) { g.drawImage(base, 0, 0); g.drawImage(a, W * 0.42 - big * 0.4 + wave(t, 47) * W * 0.12, H * 0.6 - big * 0.25 + wave(t, 61) * H * 0.1, big * 0.8, big * 0.52); g.drawImage(b, W * 0.86 - big * 0.2 + wave(t, 53, 0.3) * W * 0.1, H * 0.12 - big * 0.2 + wave(t, 41) * H * 0.08, big * 0.42, big * 0.42); } };
  },
  rule: (g, w, h, theme, rand) => brush(g, 0, 4, w, h - 10, theme.accent, rand),
  icon(g, name, size, theme, rand) { ring(g, size / 2, size * 0.42, size * 0.09, theme.text, rand); drawIcon(g, name, size / 2, size / 2, size * 0.44, theme.hot, 1.35); },
  row(g, w, h, i, { theme, stage }) { if (i < stage.scene.items.length - 1) line(g, [[0, h + 2], [w, h + 2]], theme.line, 2); return { color: theme.text }; },
  badge(g, { cx, cy, size, step, mark, fill, theme, say, sign, rand }) { if (step) { say(String(step), theme.hot, 0.86); return; } if (!mark) { brush(g, cx - size * 0.3, cy - size * 0.09, size * 0.6, size * 0.18, theme.accent, rand); return; } g.save(); g.translate(cx - size / 2, cy - size / 2); g.beginPath(); g.fillStyle = fill; g.arc(size / 2, size / 2, size * 0.43, 0, 7); g.fill(); ring(g, size / 2, size * 0.45, size * 0.1, fill, rand); g.restore(); sign(); },
  column(g, w, h, c, { theme, rand }) { brush(g, 0, h - 16, w * 0.9, 12, c ? theme.accent : theme.muted, rand); return { color: c ? theme.hot : theme.muted }; },
  cell(g, w, h, c, { theme, last }) { if (!last) line(g, [[w * 0.1, h + 10], [w * 0.9, h + 10]], theme.line, 2); return { color: theme.text }; },
  compareBehind(b, { y, cw, gap, height }) { b.add({ x: b.box.x + cw + gap / 2 - 8, y, w: 16, h: height, move: 'unroll', pad: 8 }, (g, rand) => { g.translate(16, 0); g.rotate(Math.PI / 2); brush(g, 0, 2, height, 9, b.theme.line, rand); }); },
  quote(b, { x, y }) { b.add({ x, y: y - 6, w: 110, h: 110, move: 'fade' }, (g, rand) => { for (const k of [0, 1]) { g.save(); g.translate(18 + k * 50, 6); g.rotate(1.25); brush(g, 0, -12, 70, 26, b.theme.accent, rand, { dry: 1 }); g.restore(); } }); return { label: b.theme.muted }; },
  card(g, w, h, theme, rand) { brush(g, -10, -6, w + 20, h + 12, theme.bg, rand, { dry: 0.15, n: 26 }); g.fillStyle = theme.bg; g.fillRect(12, 6, w - 60, h - 12); brush(g, 0, h - 8, w * 0.4, 9, theme.accent, rand); return { color: theme.text }; },
  // Five wide strokes, one after the other, and off again on the far side.
  cover: { before: 0.32, after: 0.34, draw(g, k, { W, H, to }) {
    const n = 6; const h = Math.ceil(H / n); const key = `${to.bg}${W}`; if (this.key !== key) { this.key = key; const c = mix(to.bg, to.dark ? to.second : to.text, to.dark ? 0.2 : 0.82); this.band = sprite(W * 1.5, h * 1.5, (q) => { brush(q, 0, h * 0.14, W * 1.5, h * 1.22, c, dice(5), { dry: 0.5, n: 30 }); q.fillStyle = c; q.fillRect(W * 0.12, h * 0.2, W * 1.0, h * 1.1); }); }
    for (let i = 0; i < n; i += 1) { const d = i * 0.035; const x = k <= 0.5 ? -W * 1.55 + ease(clamp((k / 0.5 - d * 2) / (1 - 0.35))) * W * 1.36 : -W * 0.19 + swing(clamp(((k - 0.5) / 0.5 - d) / 0.8)) * W * 1.4; const y = i * h - h * 0.25; if (i % 2) { g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(this.band, Math.round(x), Math.round(y)); g.restore(); } else g.drawImage(this.band, Math.round(x), Math.round(y)); }
  } },
  caption: { plate(g, { x, y, w, h, theme }) { g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fillStyle = theme.bg; g.fill(); } },
  progress(g, k, { W, H, theme }) { g.fillStyle = theme.line; g.fillRect(0, H - 4, W, 4); g.fillStyle = theme.accent; g.fillRect(0, H - 8, W * k, 8); g.beginPath(); g.ellipse(W * k, H - 4, 14, 4, 0, 0, 7); g.fill(); },
  windowLine: (theme) => theme.text,
};
