// How parts come in and go out. k runs from 0 to 1, already eased; raw is the same before easing.
// Whole pixels while something rests: that is sharper, and twice as fast.
import { back, clamp, ease, mix, swing } from './kit.js';

const at = (ctx, p, x, y) => ctx.drawImage(p.image, Math.round(x - p.pad), Math.round(y - p.pad));
function sized(ctx, p, s, sy = s, turn = 0, dx = 0, dy = 0) { const cx = p.x + p.w / 2 + dx; const cy = p.y + p.h / 2 + dy; if (turn) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(turn); ctx.scale(s, sy); ctx.drawImage(p.image, -p.w / 2 - p.pad, -p.h / 2 - p.pad); ctx.restore(); return; } const w = p.image.width * s; const h = p.image.height * sy; if (w > 0.5 && h > 0.5) ctx.drawImage(p.image, cx - w / 2, cy - h / 2, w, h); }
// A window that opens from one side. dir: the side it starts on.
function open(ctx, p, k, dir = 'left', dx = 0, dy = 0) {
  const { width: W, height: H } = p.image; const x = Math.round(p.x - p.pad + dx); const y = Math.round(p.y - p.pad + dy); if (k >= 1) { ctx.drawImage(p.image, x, y); return; }
  if (dir === 'left') { const w = Math.ceil(W * k); if (w > 0) ctx.drawImage(p.image, 0, 0, w, H, x, y, w, H); } else if (dir === 'right') { const w = Math.ceil(W * k); if (w > 0) ctx.drawImage(p.image, W - w, 0, w, H, x + W - w, y, w, H); } else if (dir === 'top') { const h = Math.ceil(H * k); if (h > 0) ctx.drawImage(p.image, 0, 0, W, h, x, y, W, h); } else { const h = Math.ceil(H * k); if (h > 0) ctx.drawImage(p.image, 0, H - h, W, h, x, y + H - h, W, h); }
}

export const MOVES = {
  none: (c, p) => at(c, p, p.x, p.y),
  fade: (c, p) => at(c, p, p.x, p.y),
  rise: (c, p, k) => at(c, p, p.x, p.y + (1 - k) * 40),
  fall: (c, p, k) => at(c, p, p.x, p.y - (1 - k) * 40),
  left: (c, p, k) => at(c, p, p.x - (1 - k) * 70, p.y),
  right: (c, p, k) => at(c, p, p.x + (1 - k) * 70, p.y),
  float: (c, p, k, raw, t) => { const y = p.y + (1 - k) * 40 + Math.sin(t * 1.1) * 8; c.drawImage(p.image, Math.round(p.x - p.pad), y - p.pad); },
  pop: (c, p, k, raw) => (raw >= 1 ? at(c, p, p.x, p.y) : sized(c, p, 0.7 + 0.3 * back(raw))),
  slam: (c, p, k, raw) => (raw >= 0.6 ? at(c, p, p.x, p.y) : sized(c, p, 1 + 0.35 * (1 - ease(raw / 0.6)))),
  depth: (c, p, k) => (k > 0.998 ? at(c, p, p.x, p.y) : sized(c, p, 0.88 + 0.12 * k)),
  settle: (c, p, k) => (k > 0.998 ? at(c, p, p.x, p.y) : sized(c, p, 1.08 - 0.08 * k, 1.08 - 0.08 * k, (1 - k) * (p.row % 2 ? 0.05 : -0.05), 0, (k - 1) * 60)),
  flip: (c, p, k) => (k > 0.998 ? at(c, p, p.x, p.y) : sized(c, p, 1, k)),
  wipe: (c, p, k) => open(c, p, k),
  wipeback: (c, p, k) => open(c, p, k, 'right'),
  unroll: (c, p, k) => open(c, p, k, 'top'),
  lift: (c, p, k) => open(c, p, k, 'bottom'),
  grow: (c, p, k) => open(c, p, k),
  // Comes up from behind an edge.
  peek: (c, p, k) => { const h = Math.ceil(p.image.height * k); if (h > 0) c.drawImage(p.image, 0, 0, p.image.width, h, Math.round(p.x - p.pad), Math.round(p.y - p.pad + p.image.height - h), p.image.width, h); },
  slide: (c, p, k) => open(c, p, Math.min(1, k * 1.15), 'left', (1 - k) * -46),
  // Two pale copies that become one.
  merge: (c, p, k) => { if (k > 0.99) { at(c, p, p.x, p.y); return; } const a = c.globalAlpha; const d = (1 - k) * 80; c.globalAlpha = a * (0.45 + 0.1 * k); at(c, p, p.x - d, p.y); at(c, p, p.x + d, p.y); c.globalAlpha = a * k * k; at(c, p, p.x, p.y); c.globalAlpha = a; },
  // Line by line, a few letters at a time.
  type: (c, p, k, raw) => { if (raw >= 1) { at(c, p, p.x, p.y); return; } const n = p.lines ?? 1; const h = p.h / n; const steps = 22; const done = Math.floor(raw * n * steps) / steps; for (let i = 0; i < n; i += 1) { const part = clamp(done - i); if (!part) break; const y0 = i ? p.pad + i * h : 0; const y1 = i === n - 1 ? p.image.height : p.pad + (i + 1) * h; const w = part >= 1 ? p.image.width : p.pad + Math.ceil(p.w * part); c.drawImage(p.image, 0, y0, w, y1 - y0, Math.round(p.x - p.pad), Math.round(p.y - p.pad + y0), w, y1 - y0); } },
};
// These show by moving their edge, so they are solid from the start.
export const SOLID = new Set(['none', 'wipe', 'wipeback', 'unroll', 'lift', 'grow', 'peek', 'slide', 'type', 'flip']);

// Leaving: what happens to the whole set of parts in the last moment of a scene.
export const LEAVES = {
  none: (p) => ({ a: 1, dx: 0, dy: 0 }), fade: (p, k) => ({ a: 1 - k, dx: 0, dy: -30 * k }), sink: (p, k) => ({ a: 1 - k, dx: 0, dy: 40 * k }), left: (p, k) => ({ a: 1 - k, dx: -120 * k, dy: 0 }), right: (p, k) => ({ a: 1 - k, dx: 120 * k, dy: 0 }), still: (p, k) => ({ a: 1 - k, dx: 0, dy: 0 }),
  // Flies past the camera.
  past: (p, k) => ({ a: (1 - k) ** 1.5, dx: 0, dy: 0, s: 1 + 0.35 * k }),
};

// A part at rest that still does something: swells, turns over, or shows a second picture up to k.
export function resting(ctx, p, image, { s = 1, turn = 1, k = 1, dy = 0 } = {}) {
  const { width: w, height: h } = image; if (s === 1 && turn === 1) { const x = Math.round(p.x - p.pad); const y = p.move === 'float' ? p.y - p.pad + dy : Math.round(p.y - p.pad); if (k >= 1) ctx.drawImage(image, x, y); else if (k > 0) ctx.drawImage(image, 0, 0, Math.ceil(w * k), h, x, y, Math.ceil(w * k), h); return; }
  const sx = s * Math.abs(turn); if (sx < 0.004) return; const x = p.x + p.w / 2 - w * sx / 2; const y = p.y + p.h / 2 + dy - h * s / 2; if (k >= 1) ctx.drawImage(image, x, y, w * sx, h * s); else if (k > 0) ctx.drawImage(image, 0, 0, w * k, h, x, y, w * k * sx, h * s);
}

// Ways from one scene to the next that any look can use, in its own colors. Half way, all is covered.
const tones = (to) => [mix(to.bg, to.main, 0.16), mix(to.bg, to.second, 0.15), to.accent];
const halves = (k) => (k < 0.5 ? [swing(k * 2), true] : [1 - swing((k - 0.5) * 2), false]);
export const COVERS = {
  sweep: { before: 0.32, after: 0.34, draw(g, k, { W, H, to, index }) { const [a, , edge] = tones(to); const [u, closing] = halves(k); const w = W * u; const right = (index % 2 === 0) === closing; g.fillStyle = a; g.fillRect(right ? W - w : 0, 0, w, H); if (u > 0 && u < 1) { g.fillStyle = edge; g.fillRect(right ? W - w - 14 : w, 0, 14, H); } } },
  corner: { before: 0.34, after: 0.34, draw(g, k, { W, H, to, index }) { const [a, b, edge] = tones(to); const lean = H * 0.32; const far = W + lean; const flip = index % 2; if (flip) { g.translate(W, 0); g.scale(-1, 1); } const band = (x0, x1, c) => { if (x1 <= x0) return; g.fillStyle = c; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 0); g.lineTo(x1 - lean, H); g.lineTo(x0 - lean, H); g.fill(); }; if (k < 0.5) { const u = swing(k * 2); band(-lean, far * u * 1.04, edge); band(-lean, far * u * 1.04 - 22 * (1 - u), b); band(-lean, far * Math.max(0, u * 1.12 - 0.12) + 1, a); } else { const u = swing((k - 0.5) * 2); band(far * u, far + lean, edge); band(far * u + 22, far + lean, a); } } },
  blinds: { before: 0.34, after: 0.36, draw(g, k, { W, H, to, index }) { const [a, b, edge] = tones(to); const n = W > H ? 10 : 7; const w = Math.ceil(W / n); for (let i = 0; i < n; i += 1) { const lag = (index % 2 ? i : n - 1 - i) / n * 0.4; const u = k < 0.5 ? ease(clamp((k * 2 - lag) / 0.6)) : 1 - swing(clamp(((k - 0.5) * 2 - lag) / 0.6)); if (u <= 0) continue; const h = Math.ceil(H * u); const top = (i % 2 === 0) === (k < 0.5); g.fillStyle = i % 2 ? a : b; g.fillRect(i * w, top ? 0 : H - h, w + 1, h); if (u < 1) { g.fillStyle = edge; g.fillRect(i * w, top ? h - 8 : H - h, w + 1, 8); } } } },
  shutters: { before: 0.3, after: 0.34, draw(g, k, { W, H, tall, to, index }) { const [a, b, edge] = tones(to); const [u] = halves(k); const side = tall ? false : index % 2 === 0; const half = Math.ceil((side ? W : H) / 2 * u); if (half <= 0) return; const box = (at, c, d) => { g.fillStyle = c; if (side) g.fillRect(at, 0, d, H); else g.fillRect(0, at, W, d); }; const long = side ? W : H; box(0, a, half + 1); box(long - half, b, half); box(half - 5, edge, 5); box(long - half, edge, 5); } },
  iris: { before: 0.34, after: 0.38, draw(g, k, { W, H, to, index }) { const [a, , edge] = tones(to); const [u] = halves(k); const r = Math.hypot(W, H) * 0.53 * (1 - u); const cx = W * (index % 2 ? 0.42 : 0.58); g.fillStyle = a; g.beginPath(); g.rect(0, 0, W, H); if (r > 0) g.arc(cx, H / 2, r * 1.15, 0, Math.PI * 2, true); g.fill('evenodd'); if (r > 4) { g.beginPath(); g.arc(cx, H / 2, r * 1.15, 0, Math.PI * 2); g.strokeStyle = edge; g.lineWidth = 12; g.stroke(); } } },
  veil: { before: 0.4, after: 0.45, draw(g, k, { W, H, to }) { const [a] = tones(to); g.globalAlpha = k < 0.5 ? ease(k * 2) : 1 - ease((k - 0.5) * 2) ** 1.4; g.fillStyle = a; g.fillRect(0, 0, W, H); } },
};
