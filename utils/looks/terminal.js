// Terminal: everything happens in one window. Lines type themselves, and pictures are made of blocks.
import { dice, drawIcon, face, fade, mix, roundBox, sprite, textWidth } from './kit.js';

const FRAME = { wide: { x: 44, y: 40, bar: 58 }, short: { x: 28, y: 90, bar: 84 } };
// The line drawing as big square cells, the way an old screen would show it.
function blocks(name, cells, weight = 1.9) { const small = sprite(cells, cells, (g) => { drawIcon(g, name, cells / 2, cells / 2, cells * 0.94, '#ffffff', weight); }); const { data } = small.getContext('2d').getImageData(0, 0, cells, cells); return Array.from({ length: cells * cells }, (_, i) => data[i * 4 + 3] / 255); }

export default {
  id: 'terminal', name: 'Terminal', group: 'Tech', blurb: 'A code window that types itself. Coding, privacy',
  tags: ['coding', 'privacy', 'security', 'tech'], suits: { kinds: ['howto', 'explainer', 'mistakes'], energy: ['calm', 'steady'] }, vary: { glow: false },
  colors: { back: '#08110d', main: '#3fdc84', second: '#ffd166' }, text: '#dcf5e5',
  fonts: { display: face('JetBrainsMono-ExtraBold', '"Agent Display"'), text: face('JetBrainsMono-Medium', '"Agent Text"'), bold: face('JetBrainsMono-ExtraBold') },
  panel: (t) => mix(t.bg, t.main, 0.07),
  behind: (t) => [mix(t.bg, t.main, 0.12)],
  set: { side: { wide: 190, short: 92 }, top: { wide: 150, short: 270 }, rule: { before: true, size: 30, wide: 300, space: 18 }, title: { max: 104, short: 92, leading: 1.16 }, head: { max: 62, short: 66, leading: 1.16 }, row: { badge: 74, gap: 8, pad: 0, space2: 40, size: 44, max: 124, short: 150, space: 30, top: false }, icon: { side: 'right', wide: 400, short: 310, room: 70 }, number: { max: 210, short: 190 }, quote: { max: 80, short: 74, side: 60 }, compare: { gap: 0, head: 80, between: 0 },
    moves: { icon: 'unroll', rule: 'type', title: 'type', head: 'type', row: 'type', figure: 'type', label: 'type', quote: 'type', column: 'type', cell: 'type', card: 'unroll' }, pace: 0.4, leave: 'none' },
  scenery({ W, H, tall, theme }) {
    const F = FRAME[tall ? 'short' : 'wide']; const r = dice(21); const dim = theme.hush(mix(theme.bg, theme.main, tall ? 0.1 : 0.2)); const rowH = tall ? 34 : 30; const side = tall ? 0 : 74;
    const base = sprite(W, H, (g) => {
      g.fillStyle = mix(theme.bg, theme.dark ? '#000000' : '#ffffff', 0.45); g.fillRect(0, 0, W, H); roundBox(g, F.x, F.y, W - 2 * F.x, H - F.y - (tall ? 90 : 40), 22, theme.bg, theme.line, 3); g.save(); g.beginPath(); g.roundRect(F.x + 1, F.y + 1, W - 2 * F.x - 2, F.bar, [21, 21, 0, 0]); g.fillStyle = theme.panel; g.fill(); g.restore(); g.fillStyle = theme.line; g.fillRect(F.x, F.y + F.bar, W - 2 * F.x, 3);
      for (const [i, c] of [theme.main, theme.second, theme.line].entries()) { g.fillStyle = c; g.fillRect(F.x + 28 + i * 34, F.y + F.bar / 2 - 9, 18, 18); } g.fillStyle = theme.line; g.fillRect(W / 2 - 150, F.y + F.bar / 2 - 6, 300, 12);
      if (side) { g.fillStyle = mix(theme.bg, theme.main, 0.035); g.fillRect(F.x + 2, F.y + F.bar + 3, side, H - 2 * F.y - F.bar - 25); g.fillStyle = theme.line; for (let y = F.y + F.bar + 34; y < H - 70; y += 44) { const n = 12 + r() * 16; g.fillRect(F.x + side - 16 - n, y, n, 6); } }
      for (let y = 0; y < H; y += 4) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(0, y, W, 1); }
    });
    // Lines of code far back, as bars with no words in them.
    const code = sprite(560, 1400, (g) => { let deep = 0; for (let y = 0; y < 1400; y += rowH) { if (r() < 0.16) { deep = 0; continue; } deep = Math.min(4, Math.max(0, deep + Math.round(r() * 2 - 0.9))); let x = deep * 34; const parts = 1 + Math.floor(r() * 4); for (let i = 0; i < parts && x < 520; i += 1) { const w = 26 + r() * 110; g.fillStyle = r() < 0.2 ? theme.hush(mix(theme.bg, theme.second, tall ? 0.1 : 0.22)) : dim; g.beginPath(); g.roundRect(x, y, Math.min(w, 550 - x), 10, 3); g.fill(); x += w + 12; } } });
    const y0 = F.y + F.bar + 6; const h = H - y0 - (tall ? 96 : 46);
    return { draw(g, t) { g.drawImage(base, 0, 0); g.save(); g.beginPath(); g.rect(F.x + 3, y0, W - 2 * F.x - 6, h); g.clip(); const y = Math.floor(t * 1.6) * rowH % 1400; const x = W - F.x - 600; g.drawImage(code, x, y0 - y); g.drawImage(code, x, y0 - y + 1400); g.restore(); } };
  },
  // A prompt, and a block that blinks once a second at the end of what was typed.
  rule(g, w, h, theme) { g.fillStyle = theme.accent; g.beginPath(); g.moveTo(0, 2); g.lineTo(18, h / 2); g.lineTo(0, h - 2); g.lineTo(0, h - 11); g.lineTo(8, h / 2); g.lineTo(0, 11); g.fill(); g.fillStyle = theme.second; g.fillRect(32, h / 2 - 4, 90, 8); g.fillStyle = theme.line; g.fillRect(134, h / 2 - 4, 60, 8); g.fillRect(206, h / 2 - 4, 26, 8); },
  scenes: { title(b) { b.title(); const { block, y } = b.titleAt; const last = block.lines.at(-1); const x = b.box.x + textWidth(last, block.font, block.tracking) + block.size * 0.18; const top = y + (block.lines.length - 0.5) * block.leading - block.size * 0.42; const w = block.size * 0.5; if (x + w < b.W - b.m) b.live((g, t) => { if ((t * 0.9) % 1 < 0.55) { g.fillStyle = b.theme.accent; g.fillRect(x, top, w, block.size * 0.84); } }, { at: b.t0 + 0.45 }); } },
  icon(g, name, size, theme) { const n = 22; const s = Math.floor(size / n); const o = (size - s * n) / 2; g.fillStyle = theme.bg; g.fillRect(-8, -8, size + 16, size + 16); blocks(name, n).forEach((a, i) => { const x = o + (i % n) * s; const y = o + Math.floor(i / n) * s; g.fillStyle = a > 0.32 ? theme.accent : fade(theme.main, 0.055); g.fillRect(x + 1, y + 1, s - 2, s - 2); }); g.strokeStyle = theme.line; g.lineWidth = 3; g.strokeRect(-8, -8, size + 16, size + 16); },
  row: (g, w, h, i, { theme }) => ({ color: theme.text }),
  badge(g, { cx, cy, size, step, mark, fill, ink, theme, say, sign }) { const s = size * 0.8; if (step) { g.fillStyle = theme.accent; g.fillRect(cx - s / 2, cy - s / 2, s, s); say(String(step), theme.onAccent, 0.6); return; } if (mark) { g.fillStyle = fill; g.fillRect(cx - s / 2, cy - s / 2, s, s); sign(ink, 0.95, 0.15); return; } g.fillStyle = theme.accent; g.fillRect(cx - s * 0.36, cy - s * 0.07, s * 0.72, s * 0.14); },
  column(g, w, h, c, { theme }) { g.fillStyle = c ? theme.accent : theme.panel; g.fillRect(0, 0, w, h); g.strokeStyle = c ? theme.accent : theme.line; g.lineWidth = 3; g.strokeRect(0, 0, w, h); },
  cell(g, w, h, c, { theme, row }) { g.fillStyle = row % 2 ? mix(theme.bg, theme.main, 0.035) : theme.panel; g.fillRect(0, 0, w, h); g.strokeStyle = theme.line; g.lineWidth = 3; g.strokeRect(0, 0, w, h); return { color: theme.onPanel }; },
  card(g, w, h, theme) { g.fillStyle = theme.bg; g.fillRect(0, 0, w, h); g.strokeStyle = theme.accent; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.fillStyle = theme.accent; g.fillRect(0, 0, 12, h); return { color: theme.text }; },
  quote(b, { x, y, height }) { b.add({ x, y, w: 20, h: height, move: 'unroll' }, (g) => { g.fillStyle = b.theme.accent; for (let k = 0; k < height - 10; k += 36) g.fillRect(0, k, 14, 24); }); return { label: b.theme.hot2 }; },
  // The screen fills with blocks, line by line, and clears the same way.
  cover: { before: 0.3, after: 0.32, draw(g, k, { W, H, to }) { const n = 18; const h = Math.ceil(H / n); const c = mix(to.bg, to.main, 0.13); const edge = to.accent; for (let i = 0; i < n; i += 1) { const lag = i / n * 0.45; const u = k < 0.5 ? (k * 2 - lag) / 0.55 : ((k - 0.5) * 2 - lag) / 0.55; const step = Math.floor(Math.min(1, Math.max(0, u)) * 20) / 20; const x = Math.round(W * step); if (k < 0.5) { if (step > 0) { g.fillStyle = c; g.fillRect(0, i * h, x, h); if (step < 1) { g.fillStyle = edge; g.fillRect(x - 26, i * h + 4, 26, h - 8); } } } else if (step < 1) { g.fillStyle = c; g.fillRect(x, i * h, W - x, h); if (step > 0) { g.fillStyle = edge; g.fillRect(x, i * h + 4, 26, h - 8); } } } } },
  caption: { now: 'block', scale: 0.92, pad: 34, space: 0.55, plate(g, { x, y, w, h, theme }) { g.fillStyle = theme.capBack; g.fillRect(x, y, w, h); g.strokeStyle = theme.line; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.fillStyle = theme.accent; g.fillRect(x, y, 8, h); } },
  progress(g, k, { W, H, tall, theme }) { const F = FRAME[tall ? 'short' : 'wide']; const n = 40; const x = W - F.x - 40 - n * 9; const y = F.y + F.bar / 2 - 9; g.fillStyle = theme.panel; g.fillRect(x - 10, y - 6, n * 9 + 20, 30); for (let i = 0; i < n; i += 1) { g.fillStyle = i < Math.ceil(k * n) ? theme.accent : theme.line; g.fillRect(x + i * 9, y, 6, 18); } },
  window(g, x, y, r) { g.rect(x - r, y - r, r * 2, r * 2); },
};
