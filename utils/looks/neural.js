// Neural net: a moving network whose points light up and pass signals on, seen through a scanner.
import { cut, dice, disc, drawIcon, fade, face, line, mix, ngon, poly, softSpot, sprite, swing } from './kit.js';

const corners = (g, x, y, w, h, s, color, wide) => { for (const [a, b, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) line(g, [[a + dx * s, b], [a, b], [a, b + dy * s]], color, wide); };

export default {
  id: 'neural', name: 'Neural net', group: 'Tech', blurb: 'A living network of lit points. AI, tech, security',
  tags: ['ai', 'tech', 'security', 'hacker'], suits: { kinds: ['explainer', 'news', 'compare'], energy: ['steady', 'high'] },
  colors: { back: '#060b16', main: '#2ee6ff', second: '#8b5cff' }, text: '#eaf6ff',
  fonts: { display: face('ChakraPetch-Bold', '"Agent Display"'), text: face('ChakraPetch-SemiBold', '"Agent Text"'), bold: face('ChakraPetch-Bold') },
  panel: (t) => mix(t.bg, t.main, 0.09), line: (t) => mix(t.bg, t.main, 0.34),
  behind: (t) => [t.hush(t.main, 4.8), t.hush(mix(t.bg, t.second, 0.45))],
  set: { rule: { before: true, size: 8, wide: 150, space: 34 }, title: { max: 128, short: 116 }, row: { badge: 60, gap: 20, pad: 30, space2: 34, shift: (i) => (i % 2 ? 34 : 0) }, number: { side: 26 }, moves: { icon: 'fade', rule: 'grow', title: 'type', head: 'type', row: 'wipe', figure: 'depth', label: 'type', quote: 'type', column: 'wipe', cell: 'wipe', card: 'wipe' }, pace: 0.42, leave: 'none' },
  tall: { row: { shift: (i) => (i % 2 ? 24 : 0) } },
  scenery({ W, H, tall, theme }) {
    const r = dice(4); const n = tall ? 62 : 70; const deep = theme.bg; const [far, near] = [theme.hush(mix(deep, theme.second, 0.5)), theme.hush(mix(deep, theme.main, 0.55))];
    const base = sprite(W, H, (g) => { g.fillStyle = deep; g.fillRect(0, 0, W, H); for (const [x, y, c, s] of [[0.86, 0.2, theme.second, 0.95], [0.06, 0.92, theme.main, 0.75]]) { const q = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, Math.max(W, H) * s * 0.7); q.addColorStop(0, fade(theme.hush(mix(deep, c, 0.3)), 0.9)); q.addColorStop(1, fade(deep, 0)); g.fillStyle = q; g.fillRect(0, 0, W, H); } });
    const pts = Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, ax: 30 + r() * 60, ay: 30 + r() * 60, p: r() * 6.28, q: r() * 6.28, v: 0.12 + r() * 0.2, near: r() > 0.45, s: 3 + r() * 4 }));
    const reach = tall ? 330 : 310; const links = []; pts.forEach((a, i) => { const d = pts.map((b, j) => [Math.hypot(a.x - b.x, a.y - b.y), j]).filter(([q, j]) => j > i && q < reach).sort((u, v) => u[0] - v[0]).slice(0, 3); for (const [, j] of d) links.push([i, j, r()]); });
    const lamp = softSpot(46, theme.main, 0.55); const lamp2 = softSpot(46, theme.second, 0.6); const spark = softSpot(16, mix(theme.main, '#ffffff', 0.5), 1); const X = new Float64Array(n); const Y = new Float64Array(n);
    return { X, Y, draw(g, t) {
      g.drawImage(base, 0, 0); for (let i = 0; i < n; i += 1) { const p = pts[i]; X[i] = p.x + Math.sin(t * p.v + p.p) * p.ax; Y[i] = p.y + Math.cos(t * p.v * 0.8 + p.q) * p.ay; }
      for (const layer of [0, 1]) { g.beginPath(); for (const [i, j] of links) if ((pts[i].near && pts[j].near ? 1 : 0) === layer) { g.moveTo(X[i], Y[i]); g.lineTo(X[j], Y[j]); } g.strokeStyle = layer ? near : far; g.lineWidth = layer ? 2 : 1.5; g.stroke(); }
      // Signals run along the links, each at its own beat.
      for (const [i, j, s] of links) { const at = (t * 0.42 + s * 7) % 7; if (at < 1) { const x = X[i] + (X[j] - X[i]) * at; const y = Y[i] + (Y[j] - Y[i]) * at; g.drawImage(spark, x - 16, y - 16); } }
      for (let i = 0; i < n; i += 1) { const p = pts[i]; const on = Math.max(0, Math.sin(t * 0.9 + p.p * 3)) ** 3; if (on > 0.05) { g.globalAlpha = on * 0.8; g.drawImage(p.near ? lamp : lamp2, X[i] - 46, Y[i] - 46); g.globalAlpha = 1; } }
      g.fillStyle = theme.hush(theme.main, 4.6); g.beginPath(); for (let i = 0; i < n; i += 1) if (pts[i].near) { g.moveTo(X[i] + pts[i].s, Y[i]); g.arc(X[i], Y[i], pts[i].s, 0, 6.3); } g.fill(); g.fillStyle = theme.hush(theme.second, 4.6); g.beginPath(); for (let i = 0; i < n; i += 1) if (!pts[i].near) { g.moveTo(X[i] + pts[i].s * 0.7, Y[i]); g.arc(X[i], Y[i], pts[i].s * 0.7, 0, 6.3); } g.fill();
    } };
  },
  rule(g, w, h, theme) { g.fillStyle = theme.accent; g.fillRect(0, 0, w * 0.55, h); g.fillStyle = theme.second; for (let i = 0; i < 4; i += 1) g.fillRect(w * 0.62 + i * w * 0.1, 0, w * 0.06, h); },
  iconBehind(b, x, y, size, at) {
    const { theme } = b; const c = size / 2; const ring = (r, parts, gap, color, wide) => sprite(size, size, (g) => { g.strokeStyle = color; g.lineWidth = wide; for (let i = 0; i < parts; i += 1) { const a = i * Math.PI * 2 / parts; g.beginPath(); g.arc(c, c, r, a, a + Math.PI * 2 / parts * (1 - gap)); g.stroke(); } }); const [one, two] = [ring(size * 0.48, 3, 0.28, theme.accent, 5), ring(size * 0.425, 40, 0.55, theme.hush(theme.second, 3), 10)];
    b.live((g, t, k) => { for (const [im, v] of [[one, 0.35], [two, -0.16]]) { g.save(); g.translate(x + c, y + c); g.rotate(t * v + (1 - k) * 2); g.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k); g.drawImage(im, -c, -c); g.restore(); } }, { at });
  },
  icon(g, name, size, theme) { const c = size / 2; g.drawImage(softSpot(Math.round(size * 0.44), theme.main, 0.3), c - size * 0.44, c - size * 0.44); poly(g, ngon(c, c, size * 0.36, 6, Math.PI / 6), theme.panel, theme.line, 3); drawIcon(g, name, c, c, size * 0.4, theme.hotPanel, 1.4); },
  // The scan line that passes over the drawing.
  iconFront(b, x, y, size, at) { const beam = sprite(size, 90, (g) => { const q = g.createLinearGradient(0, 0, 0, 90); q.addColorStop(0, fade(b.theme.main, 0)); q.addColorStop(0.97, fade(b.theme.main, 0.28)); q.addColorStop(1, fade(b.theme.main, 0.9)); g.fillStyle = q; g.fillRect(0, 0, size, 90); }); b.live((g, t) => { const u = (t * 0.34) % 1; const r = size * 0.36; const v = u * 2 * r - r; const half = Math.min(r * 0.86, (r - Math.abs(v)) * 1.75); if (half > 2) g.drawImage(beam, size / 2 - half, 0, half * 2, 90, x + size / 2 - half, y + size / 2 + v - 88, half * 2, 90); }, { at: at + 0.4 }); },
  row(g, w, h, i, { theme }) { const c = 22; poly(g, cut(0, 0, w, h, c), theme.panel, theme.line, 2.5); g.fillStyle = theme.accent; g.fillRect(0, c + 6, 6, h - c - 12); g.fillStyle = theme.line; for (let k = 0; k < 3; k += 1) g.fillRect(w - 40 - k * 16, 12, 10, 4); },
  badge(g, { cx, cy, size, step, mark, fill, ink, theme, say, sign }) { if (step || mark) { poly(g, ngon(cx, cy, size * 0.54, 6, 0), step ? theme.panel : fill, step ? theme.accent : fill, 4); if (step) say(String(step), theme.hotPanel, 0.6); else sign(ink); } else { disc(g, cx, cy, size * 0.3, null, theme.accent, 3); disc(g, cx, cy, size * 0.13, theme.accent); } },
  column(g, w, h, c, { theme }) { poly(g, cut(0, 0, w, h, 20), c ? theme.accent : theme.panel, c ? theme.accent : theme.line, 3); },
  cell(g, w, h, c, { theme }) { poly(g, cut(0, 0, w, h, 20), theme.panel, c ? theme.accent : theme.line, 2.5); },
  card(g, w, h, theme) { poly(g, cut(0, 0, w, h, 24), theme.panel, theme.accent, 3); },
  quote(b, { x, y, w, height }) { const { theme } = b; b.live((g, t, k) => { const e = (1 - k) * 60; corners(g, x - 14 - e, y - 34 - e, w + 28 + 2 * e, height + 68 + 2 * e, 60, theme.accent, 6); }); },
  figure(b, { x, y, block, at }) { const { theme } = b; const w = Math.min(b.box.w, block.width + 90); b.live((g, t, k) => { const e = (1 - k) * 70; corners(g, x - 24 - e, y - 4 - e, w + 2 * e, block.height + 8 + 2 * e, 46, theme.second, 5); }, { at }); b.text(block, x + 20, y, { w: b.box.w - 20, at, move: 'depth', color: theme.hot }); return { done: true }; },
  // A beam crosses the frame and leaves the next scene behind it.
  cover: { before: 0.28, after: 0.32, draw(g, k, { W, H, to }) {
    if (this.key !== to.bg + to.main + H) { this.key = to.bg + to.main + H; const c = to.main; this.beam = sprite(260, H, (q) => { const s = q.createLinearGradient(0, 0, 260, 0); s.addColorStop(0, fade(c, 0)); s.addColorStop(0.94, fade(c, 0.4)); s.addColorStop(0.96, mix(c, '#ffffff', 0.4)); s.addColorStop(1, fade(c, 0)); q.fillStyle = s; q.fillRect(0, 0, 260, H); }); this.net = sprite(W, H, (q) => { q.fillStyle = mix(to.bg, to.main, 0.05); q.fillRect(0, 0, W, H); const s = 60; q.strokeStyle = mix(to.bg, to.main, 0.16); q.lineWidth = 2; for (let y = 0; y * s * 1.5 < H + s; y += 1) for (let x = 0; x * s * 1.74 < W + s * 2; x += 1) { q.beginPath(); ngon(x * s * 1.74 + (y % 2 ? s * 0.87 : 0), y * s * 1.5, s - 4, 6, Math.PI / 6).forEach(([a, b], i) => (i ? q.lineTo(a, b) : q.moveTo(a, b))); q.closePath(); q.stroke(); } }); }
    const x = k < 0.5 ? swing(k * 2) * W : swing(k * 2 - 1) * W; if (k < 0.5) { if (x > 1) g.drawImage(this.net, 0, 0, x, H, 0, 0, x, H); } else g.drawImage(this.net, x, 0, W - x, H, x, 0, W - x, H); if (W - x > 0) g.drawImage(this.beam, x - 250, 0);
  } },
  caption: { now: 'color', plate(g, { x, y, w, h, theme }) { poly(g, cut(x, y, w, h, 18), theme.capBack, theme.line, 2.5); g.fillStyle = theme.accent; g.fillRect(x + 18, y - 2, 44, 5); g.fillRect(x + w - 62, y + h - 3, 44, 5); } },
  progress(g, k, { W, H, theme }) { const n = 60; const s = W / n; g.fillStyle = theme.line; for (let i = Math.ceil(k * n); i < n; i += 1) g.fillRect(i * s + 2, H - 8, s - 4, 8); g.fillStyle = theme.accent; for (let i = 0; i < k * n; i += 1) g.fillRect(i * s + 2, H - 8, Math.min(1, k * n - i) * (s - 4), 8); },
  window(g, x, y, r) { ngon(x, y, r, 6, Math.PI / 6).forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); },
};
