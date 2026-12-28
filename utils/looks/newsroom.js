// Newsroom: headlines on hard slabs at the bottom of the frame, and wipes that cut straight through.
import { clamp, drawIcon, face, fade, mix, poly, sprite, swing } from './kit.js';

const lean = (x, y, w, h, s) => [[x + s, y], [x + w + s, y], [x + w, y + h], [x, y + h]];

export default {
  id: 'newsroom', name: 'Newsroom', group: 'Bold', blurb: 'Hard wipes and headline bars. News and updates',
  tags: ['news', 'law', 'finance'], suits: { kinds: ['news', 'reaction'], energy: ['steady', 'high'] },
  colors: { back: '#0c1e4a', main: '#e11d2e', second: '#ffffff' }, text: '#ffffff',
  fonts: { display: face('ArchivoBlack-Regular', '"Agent Display"'), text: face('BarlowCondensed-SemiBold', '"Agent Text"'), bold: face('BarlowCondensed-ExtraBold'), figure: face('ArchivoBlack-Regular', '"Agent Display"') },
  panel: (t) => (t.dark ? (t.second === '#ffffff' ? '#ffffff' : mix(t.second, '#ffffff', 0.86)) : '#101623'), line: (t) => mix(t.bg, t.text, 0.3),
  behind: (t) => [t.hush(mix(t.bg, t.text, 0.24))],
  set: { side: { wide: 110, short: 70 }, rule: { before: true, size: 12, wide: 190, space: 24 }, title: { max: 104, short: 96, leading: 1.08 }, head: { max: 72, short: 74, leading: 1.08 }, row: { badge: 104, gap: 16, pad: 0, space2: 34, size: 58, max: 124, short: 168 }, icon: { side: 'right', wide: 440, short: 340 }, number: { max: 230, short: 190 }, quote: { max: 78, short: 72, side: 70, right: 40, label: 52 }, compare: { gap: 24, head: 84, between: 14, caps: true, size: 54, name: 54 },
    moves: { icon: 'wipe', rule: 'grow', title: 'wipe', head: 'wipe', row: 'slide', figure: 'slide', label: 'slide', quote: 'wipe', column: 'slide', cell: 'slide', card: 'slide' }, pace: 0.36, leave: 'none' },
  scenery({ W, H, tall, theme }) {
    const deep = mix(theme.bg, '#000000', theme.dark ? 0.4 : 0.08); const base = sprite(W, H, (g) => { const f = g.createLinearGradient(0, 0, W, H); f.addColorStop(0, theme.bg); f.addColorStop(1, deep); g.fillStyle = f; g.fillRect(0, 0, W, H); });
    const slab = (w, a) => sprite(w + H * 0.5, H, (g) => { const f = g.createLinearGradient(0, 0, w + H * 0.5, 0); f.addColorStop(0, fade(theme.hush(mix(theme.bg, theme.text, 0.13)), a)); f.addColorStop(1, fade(theme.hush(mix(theme.bg, theme.text, 0.13)), 0)); g.fillStyle = f; g.beginPath(); g.moveTo(H * 0.36, 0); g.lineTo(w + H * 0.36, 0); g.lineTo(w, H); g.lineTo(0, H); g.fill(); }); const slabs = [[slab(520, 1), 46, 0], [slab(260, 0.8), 74, 700], [slab(140, 0.9), 118, 1500]];
    // A globe made of points, turning.
    const R = tall ? 430 : 470; const [cx, cy] = tall ? [W * 0.72, H * 0.3] : [W * 0.79, H * 0.46]; const dots = []; for (let a = -80; a <= 80; a += 10) { const c = Math.cos(a * Math.PI / 180); const n = Math.max(4, Math.round(36 * c)); for (let i = 0; i < n; i += 1) dots.push([i / n * Math.PI * 2, c, Math.sin(a * Math.PI / 180)]); } const dot = theme.hush(mix(theme.bg, theme.text, 0.3)); const dimmer = theme.hush(mix(theme.bg, theme.text, 0.13));
    return { draw(g, t) { g.drawImage(base, 0, 0); for (const [im, v, o] of slabs) { const long = W + im.width; g.drawImage(im, Math.round((t * v + o) % long) - im.width, 0); } const turn = t * 0.16; for (const front of [0, 1]) { g.fillStyle = front ? dot : dimmer; g.beginPath(); for (const [a, c, s] of dots) { const z = Math.cos(a + turn) * c; if ((z > 0 ? 1 : 0) !== front) continue; const x = cx + Math.sin(a + turn) * c * R; const y = cy + s * R; const q = front ? 3 + z * 3 : 2.5; g.rect(x - q, y - q, q * 2, q * 2); } g.fill(); } } };
  },
  rule(g, w, h, theme) { poly(g, lean(0, 0, w * 0.66, h, 8), theme.accent); poly(g, lean(w * 0.72, 0, w * 0.18, h, 8), theme.second === theme.bg ? theme.text : theme.second); },
  scenes: {
    // The headline sits low, like the bar under a presenter. The drawing gets the space above it.
    title(b) {
      const { theme, tall, W, m, top, bottom, scene, set } = b; const s = set.title; const w = W - 2 * m; const extra = scene.kind === 'end' ? b.endLine : ''; const e = extra ? b.fit(extra, 'text', { width: w - 100, height: 64, max: 48, min: 28, maxLines: 1 }) : null; const most = b.icon ? (tall ? 470 : 330) : 560; const block = b.fit(scene.heading, 'display', { width: w - 90, height: most, max: b.icon ? s.max : s.max + 20, min: 44, leading: s.leading }); const h = block.height + 56; const strip = e ? 78 : 0;
      const y = b.icon || tall ? bottom - h - strip : top + (bottom - top - h - strip) / 2; if (b.icon) { const size = Math.min(tall ? 520 : 460, y - top - 70); Object.assign(b.icon, { size, y: top, x: tall ? (W - size) / 2 : W - m - size - 40 }); }
      b.add({ x: m, y: y - 46, w: 250, h: 46, at: b.t0, move: 'slide' }, (g) => { poly(g, lean(0, 0, 210, 46, 16), theme.accent); const n = b.count; const each = Math.min(26, 150 / n); for (let i = 0; i < n; i += 1) { g.fillStyle = i <= b.index ? theme.onAccent : fade(theme.onAccent, 0.35); g.fillRect(28 + i * each, 18, each - 6, 10); } });
      b.add({ x: m, y, w, h, at: b.t0 + 0.05, move: 'slide' }, (g) => { g.fillStyle = theme.panel; g.fillRect(0, 0, w, h); g.fillStyle = theme.accent; g.fillRect(0, 0, 18, h); b.write(g, block, 50, 28, theme.onPanel); }); if (e) b.add({ x: m, y: y + h, w, h: strip, at: b.t0 + 0.4, move: 'slide' }, (g) => { g.fillStyle = theme.accent; g.fillRect(0, 0, w, strip); b.write(g, e, 50, (strip - e.height) / 2, theme.onAccent); }); return true;
    },
  },
  icon(g, name, size, theme) { const s = size * 0.12; poly(g, lean(0, size * 0.06, size - s, size * 0.94, s), theme.accent); poly(g, [[size - s * 0.3, size * 0.62], [size, size * 0.62], [size - s * 0.45, size], [size * 0.5, size]], fade('#000000', 0.18)); drawIcon(g, name, size / 2, size * 0.53, size * 0.58, theme.onAccent, 1.6); },
  row(g, w, h, i, { theme }) { g.fillStyle = theme.panel; g.fillRect(0, 0, w, h); },
  badge(g, { cx, cy, size, high, step, mark, fill, ink, theme, say, sign }) { g.fillStyle = step || !mark ? theme.accent : fill; g.fillRect(cx - size / 2, cy - high / 2, size, high); if (step) say(String(step), theme.onAccent, 0.56); else if (mark) sign(ink, 0.8, 0.13); else poly(g, [[cx - size * 0.12, cy - size * 0.17], [cx + size * 0.17, cy], [cx - size * 0.12, cy + size * 0.17]], theme.onAccent); },
  column(g, w, h, c, { theme }) { g.fillStyle = c ? theme.accent : mix(theme.bg, '#000000', theme.dark ? 0.45 : 0.86); g.fillRect(0, 0, w, h); return { color: c ? theme.onAccent : '#ffffff' }; },
  cell(g, w, h, c, { theme }) { g.fillStyle = theme.panel; g.fillRect(0, 0, w, h); if (c) { g.fillStyle = theme.accent; g.fillRect(w - 10, 0, 10, h); } },
  card(g, w, h, theme) { g.fillStyle = theme.panel; g.fillRect(0, 0, w, h); g.fillStyle = theme.accent; g.fillRect(0, 0, 18, h); },
  quote(b, { x, y, w, height }) { const { theme } = b; b.add({ x, y: y - 44, w, h: height + 88, move: 'slide' }, (g) => { g.fillStyle = theme.panel; g.fillRect(0, 0, w, height + 88); g.fillStyle = theme.accent; g.fillRect(0, 0, 18, height + 88); }); return { color: theme.onPanel, label: theme.hotPanel }; },
  figure: (b) => ({ color: b.theme.text }),
  // Three slabs cut across, one right behind the other.
  cover: { before: 0.28, after: 0.26, draw(g, k, { W, H, to }) { const s = H * 0.28; const go = (from, to_) => swing(clamp((k - from) / (to_ - from))); const colors = [to.accent, to.second, mix(to.bg, '#000000', 0.35)]; const heads = colors.map((_, i) => -s + go(i * 0.07, 0.42 + i * 0.04) * (W + 2 * s)); const tails = colors.map((_, i) => -s + go(0.5 + i * 0.05, 0.86 + i * 0.07) * (W + 2 * s)); for (let i = 0; i < 3; i += 1) { const [a, b] = [heads[i], tails[i]]; if (a <= b) continue; poly(g, [[b, 0], [a, 0], [a - s, H], [b - s, H]], colors[i]); } } },
  caption: { scale: 1.16, now: 'color', plate(g, { y, h, W, theme }) { g.fillStyle = theme.capBack; g.fillRect(0, y - 4, W, h + 8); g.fillStyle = theme.accent; g.fillRect(0, y - 4, 90, h + 8); poly(g, [[90, y - 4], [112, y - 4], [90, y + h + 4]], theme.accent); g.fillStyle = theme.accent; g.fillRect(0, y - 9, W, 5); } }, tune: () => ({ capBack: '#0a0f1c', capText: '#ffffff' }),
  progress(g, k, { W, H, theme }) { g.fillStyle = mix(theme.bg, '#000000', 0.5); g.fillRect(0, H - 10, W, 10); g.fillStyle = theme.accent; g.fillRect(0, H - 10, W * k, 10); g.fillStyle = theme.text; g.fillRect(W * k - 5, H - 16, 10, 16); }, window(g, x, y, r) { g.rect(x - r, y - r, r * 2, r * 2); }, windowWidth: 14, windowLine: (t) => t.panel,
};
