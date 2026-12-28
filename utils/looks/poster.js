// Big type: flat color, words as wide as the frame, and a new color for every scene.
import { clamp, contrast, disc, drawIcon, ease, face, mix, on, swing, textWidth } from './kit.js';
import { UserError } from '../logger.js';

// Lines that each fill the width. Of all the ways to break the words, the one that fills most.
function stack(text, family, { width, height, max, leading = 1.0 }) {
  const list = text.split(/\s+/); const n = Math.min(list.length - 1, 11); let best = null; const wide = new Map(); const measure = (t) => { if (!wide.has(t)) wide.set(t, textWidth(t, `100px ${family}`)); return wide.get(t); };
  for (let c = 0; c < 2 ** n; c += 1) { const lines = [list[0]]; for (let i = 1; i < list.length; i += 1) { if (i <= n && c & (1 << (i - 1))) lines.push(list[i]); else lines[lines.length - 1] += ` ${list[i]}`; } if (lines.length > 6) continue; const sizes = lines.map((l) => Math.min(max, width / measure(l) * 100)); const total = sizes.reduce((a, b) => a + b, 0) * leading; const s = Math.min(1, height / total); const area = sizes.reduce((a, q, i) => a + q * s * measure(lines[i]) * q * s, 0); const least = Math.min(...sizes) * s; const score = area * (least < 60 ? 0.3 : 1) * (Math.max(...sizes) / Math.min(...sizes) > 2.6 ? 0.7 : 1); if (!best || score > best.score) best = { score, lines, sizes: sizes.map((q) => Math.floor(q * s)), least }; }
  if (!best || best.least < 34) return null; return best;
}

export default {
  id: 'poster', name: 'Big type', group: 'Bold', blurb: 'Huge words on flat color. Fitness, sport, opinion', least: 6,
  tags: ['fitness', 'sport', 'opinion', 'business'], suits: { kinds: ['explainer', 'howto', 'reaction'], energy: ['high'] }, vary: { glow: false },
  colors: { back: '#ffd60a', main: '#14110f', second: '#ff5a36' },
  fonts: { display: face('Anton-Regular', '"Agent Display"'), text: face('BarlowCondensed-ExtraBold', '"Agent Bold"'), bold: face('Anton-Regular', '"Agent Display"') },
  panel: (t) => t.text, line: (t) => mix(t.bg, t.text, 0.25),
  // Three colors take turns. The accent is always one of the other two.
  sceneTheme(theme, i) { this.turns ??= new WeakMap(); if (!this.turns.has(theme)) { const { back, main, second } = theme; this.turns.set(theme, [theme.with({ back, main: second, second: main }), theme.with({ back: main, main: back, second }), theme.with({ back: second, main: back, second: main })]); } return this.turns.get(theme)[i % 3]; },
  behind: (t) => [t.hush(mix(t.bg, t.text, 0.09), 4.8)],
  thumbnail(theme) { return this.sceneTheme(theme, 0); },
  set: { side: { wide: 90, short: 64 }, top: { wide: 80, short: 230 }, rule: { before: false, size: 0, space: 0 }, title: { caps: true }, head: { max: 132, short: 128, leading: 1.18, caps: true }, row: { badge: 104, gap: 12, pad: 24, space2: 34, size: 72, max: 140, short: 186, space: 26, caps: true }, icon: { side: 'right', wide: 560, short: 400, room: 50 }, number: { max: 480, short: 400, leading: 1.18, pad: 24, side: 30, caps: true }, quote: { max: 150, short: 126, side: 0, leading: 1.2, caps: true, label: 58 }, compare: { gap: 0, head: 104, between: 0, caps: true, size: 58, name: 70 },
    moves: { icon: 'slam', title: 'lift', head: 'lift', row: 'wipe', figure: 'lift', label: 'wipe', quote: 'lift', column: 'lift', cell: 'lift', card: 'lift' }, pace: 0.3, leave: 'none' },
  scenery({ W, H }) { return { draw(g, t, { theme, since }) { g.fillStyle = theme.bg; g.fillRect(0, 0, W, H); const k = ease(since / 0.8); g.fillStyle = theme.hush(mix(theme.bg, theme.text, 0.09), 4.8); const w = W * 0.34; const x = W - w * (0.55 + 0.45 * k) + Math.sin(t * 0.25) * 30; g.beginPath(); g.moveTo(x, 0); g.lineTo(W, 0); g.lineTo(W, H); g.lineTo(x - H * 0.22, H); g.fill(); } }; },
  scenes: {
    title(b) {
      const { theme, scene, box, tall, W, top, bottom, m } = b; const extra = scene.kind === 'end' ? b.endLine : ''; const e = extra ? b.fit(extra, 'text', { width: W - 2 * m, height: 80, max: 60, min: 30 }) : null; const spare = e ? e.height + 40 : 0; const small = b.face || (tall && b.icon); const area = small ? box : { x: m, y: top, w: W - 2 * m, h: bottom - top };
      const caps = scene.heading.toLocaleUpperCase(); const family = b.family('display'); const got = stack(caps, family, { width: area.w, height: (area.h - spare) / 1.2, max: tall ? 520 : 560 }); if (!got) return false; const total = got.sizes.reduce((a, s) => a + s * 1.2, 0); if (total + spare > area.h + 2) throw new UserError(`This text doesn't fit on screen, so shorten it: "${scene.heading}"`, 'bad_script');
      let y = area.y + (area.h - total - spare) / 2; const hot = got.lines.length > 1 ? got.lines.length - 1 : -1; const [slab, ink] = slabOf(theme);
      if (b.icon && !b.face && !tall) { const size = 760; b.icon = { x: W - size * 0.72, y: H2(b) - size / 2, size }; b.quietIcon = true; }
      got.lines.forEach((l, i) => { const size = got.sizes[i]; const font = `${size}px ${family}`; const block = { lines: [l], size, font, family, leading: size * 1.2, height: size * 1.2, width: textWidth(l, font), tracking: 0 }; if (i === hot) b.add({ x: area.x, y: y + size * 0.03, w: block.width, h: size * 1.14, at: b.t0 + i * 0.07, move: 'wipe', pad: 24 }, (g) => { g.fillStyle = slab; g.fillRect(-20, 0, block.width + 40, size * 1.14); b.write(g, block, 0, -size * 0.03, ink); }); else b.text(block, area.x, y, { w: area.w, at: b.t0 + i * 0.07, move: 'lift', pad: 24 }); y += size * 1.2; }); if (e) b.text(e, area.x, y + 30, { w: area.w, at: b.t0 + 0.35, move: 'wipe' }); return true;
    },
  },
  icon(g, name, size, theme, rand, stage) { const c = size / 2; if (stage.quietIcon) { g.save(); g.translate(c, c); g.rotate(-0.16); drawIcon(g, name, 0, 0, size, theme.hush(mix(theme.bg, theme.text, 0.17), 4.7), 2.4); g.restore(); return; } disc(g, c, c, c, theme.accent); g.save(); g.translate(c, c); g.rotate(-0.12); drawIcon(g, name, 0, 0, size * 0.62, theme.onAccent, 2.1); g.restore(); },
  row(g, w, h, i, { theme }) { const c = i % 2 ? theme.accent : theme.text; g.fillStyle = c; g.fillRect(0, 0, w, h); return { color: on(c) }; },
  badge(g, { cx, cy, size, high, step, mark, fill, ink, theme, say, sign, i }) { const c = i % 2 ? theme.accent : theme.text; if (step) { say(String(step), on(c), 0.98); return; } if (mark) { g.fillStyle = fill; g.fillRect(cx - size / 2 - 24, cy - high / 2, size + 24, high); sign(ink, 0.95, 0.16); return; } g.fillStyle = on(c); g.fillRect(cx - size * 0.24, cy - size * 0.08, size * 0.48, size * 0.16); },
  column(g, w, h, c, { theme }) { const k = c ? theme.accent : theme.text; g.fillStyle = k; g.fillRect(0, 0, w + 1, h); return { color: on(k) }; },
  cell(g, w, h, c, { theme, row }) { const k = c ? theme.accent : theme.text; g.fillStyle = k; g.fillRect(0, -1, w + 1, h + 2); g.fillStyle = on(k); g.globalAlpha = 0.25; g.fillRect(36, 0, w - 72, 4); g.globalAlpha = 1; return { color: on(k), row }; },
  card(g, w, h, theme) { g.fillStyle = theme.accent; g.fillRect(0, 0, w, h); return { color: theme.onAccent }; },
  quote: () => ({ label: undefined }),
  figure(b, { x, y, block, at }) { const [slab, ink] = slabOf(b.theme); b.add({ x, y, w: block.width + 60, h: block.height, at, move: 'wipe' }, (g) => { g.fillStyle = slab; g.fillRect(0, 0, block.width + 60, block.height); b.write(g, block, 30, 0, ink); }); return { done: true }; },
  // The next scene's color comes up as one slab, with the other two on its edge.
  cover: { before: 0.26, after: 0.2, draw(g, k, { W, H, to, index }) { const u = k < 0.5 ? swing(k * 2) : 1; const side = index % 4; const bands = [to.text, to.accent, to.bg]; const put = (c, from) => { g.fillStyle = c; const d = clamp(from); if (d <= 0) return; if (side === 0) g.fillRect(0, H * (1 - d), W, H * d); else if (side === 1) g.fillRect(0, 0, W * d, H); else if (side === 2) g.fillRect(0, 0, W, H * d); else g.fillRect(W * (1 - d), 0, W * d, H); }; if (k < 0.5) bands.forEach((c, i) => put(c, u * 1.16 - i * 0.08)); else { g.globalAlpha = 1 - clamp((k - 0.5) * 2 / 0.4); g.fillStyle = to.bg; g.fillRect(0, 0, W, H); } } },
  caption: { caps: true, now: 'block', scale: 1.06, pad: 34, tall: 1.6, plate(g, { x, y, w, h, theme }) { g.fillStyle = theme.capBack; g.fillRect(x, y, w, h); } }, tune: (t) => ({ capBack: t.text, capText: on(t.text), capBlock: t.accent }),
  progress(g, k, { W, H, theme }) { g.fillStyle = theme.text; g.fillRect(0, H - 22, W * k, 22); },
  window(g, x, y, r) { g.rect(x - r, y - r, r * 2, r * 2); }, windowWidth: 16, windowLine: (t) => t.text,
};
const H2 = (b) => b.H * 0.47;
// The loud line stands on a slab: the accent on dark, or dark on the accent.
function slabOf(theme) { return contrast(theme.accent, theme.text) >= 4.5 ? [theme.text, theme.accent] : [theme.accent, theme.onAccent]; }
