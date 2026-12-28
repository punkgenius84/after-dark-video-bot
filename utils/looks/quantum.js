// Quantum waves: two sources whose waves add up and cancel out, worked out for every frame.
import { ImageData } from '@napi-rs/canvas';
import { disc, drawIcon, face, fade, line, mix, rgb, roundBox, softSpot, sprite } from './kit.js';

export default {
  id: 'quantum', name: 'Quantum waves', group: 'Tech', blurb: 'Two waves that meet. Science, physics, learning',
  tags: ['physics', 'science', 'space', 'ai'], suits: { kinds: ['explainer'], energy: ['calm', 'steady'] },
  colors: { back: '#0b0a1f', main: '#7df9c6', second: '#ff7ab6' }, text: '#f3f1ff',
  fonts: { display: face('Exo2-ExtraBold', '"Agent Display"'), text: face('Exo2-SemiBold', '"Agent Text"'), bold: face('Exo2-ExtraBold') },
  panel: (t) => mix(t.bg, t.main, 0.07), line: (t) => mix(t.bg, t.main, 0.42),
  behind: (t) => [t.hush(mix(t.bg, t.main, 0.27)), t.hush(mix(t.bg, t.second, 0.24))],
  set: { align: 'center', rule: { before: false, size: 30, wide: 380, space: 16 }, title: { max: 122, short: 116 }, icon: { side: 'top', wide: 310, short: 340, room: 26 }, row: { badge: 62, gap: 24, pad: 34, space2: 26, size: 48, max: 116 }, number: { max: 250, short: 210, side: 40, pad: 46 }, quote: { max: 92, short: 84, side: 0 }, compare: { gap: 90, head: 80 },
    moves: { icon: 'depth', rule: 'depth', title: 'merge', head: 'merge', row: 'merge', figure: 'merge', label: 'fade', quote: 'merge', column: 'merge', cell: 'merge', card: 'merge' }, pace: 0.38, leave: 'still' }, tall: { compare: { gap: 40 } },
  scenery({ W, H, tall, theme }) {
    const [w, h] = tall ? [108, 192] : [192, 108]; const small = sprite(w, h, () => {}); const q = small.getContext('2d'); const px = new Uint32Array(w * h); const N = 256; const lut = new Uint32Array(N); const [lo, mid, hi] = [rgb(theme.bg), rgb(theme.hush(mix(theme.bg, theme.second, 0.24))), rgb(theme.hush(mix(theme.bg, theme.main, 0.27)))];
    // Low is one color, high is the other, and where they cancel it is dark.
    for (let i = 0; i < N; i += 1) { const v = i / (N - 1) * 2 - 1; const to = v < 0 ? mid : hi; const k = Math.abs(v) ** 1.35; const c = lo.map((a, n) => Math.round(a + (to[n] - a) * k)); lut[i] = (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0; }
    const wave = new Float32Array(1024).map((_, i) => Math.cos(i / 1024 * Math.PI * 2)); const S = 1024 / (Math.PI * 2); const dist = (x0, y0) => { const d = new Float32Array(w * h); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) d[y * w + x] = Math.hypot(x - x0, y - y0); return d; };
    const [one, two] = tall ? [dist(w * 0.12, h * 0.16), dist(w * 0.9, h * 0.84)] : [dist(w * 0.1, h * 0.12), dist(w * 0.92, h * 0.88)]; const far = Math.hypot(w, h); const falls = [one, two].map((d) => d.map((v) => 0.5 - v / far * 0.18));
    return { draw(g, t) { const a = t * 1.5 * S; const k1 = 0.34 * S; const k2 = (0.34 + 0.025 * Math.sin(t * 0.13)) * S; for (let i = 0; i < px.length; i += 1) { const v = wave[(one[i] * k1 - a + 1048576) & 1023] * falls[0][i] + wave[(two[i] * k2 - a * 0.83 + 1048576) & 1023] * falls[1][i]; px[i] = lut[Math.max(0, Math.min(255, ((v + 1) * 127.5) | 0))]; } q.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0); g.drawImage(small, 0, 0, w, h, 0, 0, W, H); } };
  },
  // A wave packet.
  rule(g, w, h, theme) { const p = []; for (let x = 0; x <= w; x += 2) { const u = (x / w - 0.5) * 2; p.push([x, h / 2 + Math.cos(u * 26) * Math.exp(-u * u * 5) * (h / 2 - 3)]); } g.lineJoin = 'round'; line(g, p, theme.accent, 5); },
  iconBehind(b, x, y, size, at) { const c = size / 2; b.live((g, t, k) => { g.translate(x + c, y + c); g.globalAlpha *= k; for (let i = 0; i < 3; i += 1) { g.save(); g.rotate(i * Math.PI / 3 + t * 0.05); g.beginPath(); g.ellipse(0, 0, c * 1.04, c * 0.42, 0, 0, 6.3); g.strokeStyle = i === 1 ? b.theme.second : b.theme.line; g.lineWidth = 3; g.stroke(); const a = t * (1.1 + i * 0.23) + i * 2; disc(g, Math.cos(a) * c * 1.04, Math.sin(a) * c * 0.42, 9, i === 1 ? b.theme.second : b.theme.accent); g.restore(); } }, { at }); },
  icon(g, name, size, theme) { const c = size / 2; disc(g, c, c, size * 0.31, theme.bg, theme.accent, 4); g.drawImage(softSpot(Math.round(size * 0.3), theme.main, 0.35), c - size * 0.3, c - size * 0.3); drawIcon(g, name, c, c, size * 0.34, theme.hot, 1.5); },
  row(g, w, h, i, { theme }) { roundBox(g, 0, 0, w, h, h / 2, theme.panel, theme.line, 3); },
  badge(g, { cx, cy, size, step, mark, fill, ink, theme, say, sign }) { if (step) { disc(g, cx, cy, size / 2, null, theme.accent, 4); g.save(); g.beginPath(); g.ellipse(cx, cy, size * 0.62, size * 0.2, -0.5, 0, 6.3); g.strokeStyle = theme.second; g.lineWidth = 2.5; g.stroke(); g.restore(); disc(g, cx, cy, size * 0.4, theme.panel); say(String(step), theme.hotPanel, 0.54); } else if (mark) { disc(g, cx, cy, size / 2, fill); sign(ink); } else { disc(g, cx, cy, size * 0.32, null, fade(theme.main, 0.45), 3); disc(g, cx, cy, size * 0.13, theme.accent); } },
  column(g, w, h, c, { theme }) { roundBox(g, 0, 0, w, h, h / 2, c ? theme.accent : theme.second); return { color: c ? theme.onAccent : theme.onSecond }; },
  cell(g, w, h, c, { theme }) { roundBox(g, 0, 0, w, h, Math.min(h / 2, 60), theme.panel, c ? theme.accent : theme.second, 3); },
  card(g, w, h, theme) { roundBox(g, 0, 0, w, h, Math.min(h / 2, 60), theme.bg, theme.line, 3); return { color: theme.text }; },
  quote(b, { x, y, w, height }) { b.add({ x: x - 20, y: y - 46, w: w + 40, h: height + 92, move: 'fade' }, (g) => { roundBox(g, 0, 0, w + 40, height + 92, 70, fade(b.theme.bg, 0.72), b.theme.line, 3); }); return { label: b.theme.hot2 }; },
  figure(b, { x, y, w, block, at }) { const cx = x + w / 2; const cy = y + block.height / 2; const rx = Math.min(w / 2 + 40, block.width / 2 + 100); b.live((g, t, k) => { g.globalAlpha *= k; for (const [i, tilt] of [-0.07, 0.07].entries()) { g.save(); g.translate(cx, cy); g.rotate(tilt); g.beginPath(); g.ellipse(0, 0, rx, block.height * 0.7, 0, 0, 6.3); g.strokeStyle = mix(b.theme.bg, i ? b.theme.second : b.theme.accent, 0.34); g.lineWidth = 4; g.stroke(); const a = t * (0.9 + i * 0.3) + i * 3; disc(g, Math.cos(a) * rx, Math.sin(a) * block.height * 0.7, 11, i ? b.theme.second : b.theme.accent); g.restore(); } }, { at }); return {}; },
  // One ring goes out from the middle.
  cover: null,
  caption: { pad: 40, plate(g, { x, y, w, h, theme }) { roundBox(g, x, y, w, h, h / 2, theme.capBack, theme.line, 3); } },
  progress(g, k, { W, H, theme, t }) { const n = 96; const y = H - 16; g.lineJoin = 'round'; const at = (u) => y + Math.sin(u * 60 - t * 2) * 7; const p = []; const q = []; for (let i = 0; i <= n; i += 1) { const u = i / n; (u <= k ? p : q).push([u * W, at(u)]); } if (q.length > 1) line(g, q, theme.line, 3); if (p.length > 1) line(g, p, theme.accent, 6); disc(g, k * W, at(k), 9, theme.second); },
};
