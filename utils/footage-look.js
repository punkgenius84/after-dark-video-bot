// How a clip sits in a scene: filling the screen, darker behind the words, or in a frame
// beside them. utils/scenes.js calls these and does the rest of the drawing itself.
import { createCanvas } from '@napi-rs/canvas';
import { ClipReader } from './clips.js';

const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3; const FADE = 0.35;
export const PANE = { w: 600, h: 700 };

export function backPart(back, { x = 0, y = 0, w, h, start, reach = 0 }) {
  // Behind words a smaller picture is enough, and it keeps an older PC from waiting for it.
  const s = back.mode === 'behind' ? 2 / 3 : 1; return { clip: new ClipReader(back.file, w * s, h * s, back.own ? { own: back.own, loop: true } : {}), from: back.own ? start : back.from ?? start, at: start - 1, move: 'back', back, x, y, w, h, reach, stay: true, texts: [], pace: 0.45 };
}
// 0 while the words are up, 1 while the clip has the screen to itself.
export function clearAt(back, t) { if (!back?.shots || back.mode !== 'behind') return 0; let most = 0; for (const s of back.shots) if (s.clear && t > s.start - 0.05 && t < s.end + FADE) most = Math.max(most, Math.min(ease((t - s.start) / FADE), t > s.end - FADE && !back.shots.some((n) => n.clear && Math.abs(n.start - s.end) < 0.01) ? 1 - ease((t - s.end + FADE) / FADE) : 1)); return most; }

/* How much of the look's own color goes over a clip. As little as the words allow: a dark clip on a
   dark look keeps most of its light, a white room gets a lot more over it. */
const parts = (hex) => { const h = /^#([0-9a-f]{3,8})$/i.exec(hex ?? '')?.[1]; if (!h) return null; const full = h.length < 6 ? [...h].map((c) => c + c).join('') : h; return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)); };
const bright = (rgb) => { const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const apart = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export function cover({ low = 0, high = 255 } = {}, theme) {
  const bg = parts(theme.bg); if (!bg) return 0.86; const need = [[theme.text, 5], [theme.muted, 4], [theme.accent, 3]].map(([c, least]) => { const rgb = parts(c); if (!rgb) return null; const l = bright(rgb); const most = apart(l, bright(bg)); return c === theme.accent && c !== theme.text && most < 4 ? null : { l, least: Math.min(least, most * 0.94) }; }).filter(Boolean); // an accent that is weak on its own background is never a color for words
  for (let a = 0.42; a < 0.93; a += 0.02) { const seen = [low, high].map((v) => bright(bg.map((c) => c * a + v * (1 - a)))); if (need.every(({ l, least }) => seen.every((s) => apart(l, s) >= least))) return a; } return 0.93;
}

// A preview is one picture, so there the light is read from that picture.
const seen = (canvas) => { const c = createCanvas(48, 28); const g = c.getContext('2d'); g.drawImage(canvas, 0, 0, 48, 28); const d = g.getImageData(0, 0, 48, 28).data; const all = []; for (let i = 0; i < d.length; i += 4) all.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]); all.sort((a, b) => a - b); return { low: all[Math.floor(all.length * 0.04)], high: all[Math.floor(all.length * 0.96)] }; };

export function drawBack(ctx, part, t, { W, H, theme, look }) {
  const { back, clip, x, y, w, h } = part;
  if (back.mode === 'window') {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 28); ctx.clip(); ctx.drawImage(clip.canvas, x, y, w, h); ctx.restore(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 28); ctx.strokeStyle = look?.windowLine?.(theme) ?? theme.accent; ctx.lineWidth = 5; ctx.stroke(); return;
  }
  ctx.drawImage(clip.canvas, 0, 0, W, H); if (back.mode !== 'behind') return;
  const shot = back.shots?.findLast((s) => t >= s.start - 0.017) ?? back.shots?.[0]; part.covers ??= new Map(); if (!part.covers.has(shot)) part.covers.set(shot, cover(shot?.light ?? seen(clip.canvas), theme)); const words = 1 - clearAt(back, t); const a = 0.08 + (part.covers.get(shot) - 0.08) * words;
  // Up to where the words end it is even. Past that the clip gets some of its light back.
  const base = ctx.globalAlpha; const rgb = parts(theme.bg); ctx.globalAlpha = 1; if (!rgb || !part.reach || part.reach > W - 160) { ctx.globalAlpha = base * a; ctx.fillStyle = theme.bg; } else { const side = ctx.createLinearGradient(0, 0, W, 0); const say = (k) => `rgba(${rgb.join(',')},${(base * a * k).toFixed(3)})`; side.addColorStop(0, say(1)); side.addColorStop(Math.min(0.98, (part.reach + 30) / W), say(1)); side.addColorStop(1, say(0.4)); ctx.fillStyle = side; }
  ctx.fillRect(0, 0, W, H); ctx.globalAlpha = base;
}

// Captions with no plate of their own get a soft band of the look's caption color under them, but
// only over a clip. The quiet style needs more of it than the ones with a thick outline.
const BAND = { clean: 0.78, pop: 0.3, big: 0.3 };
export function underCaptions(ctx, painter, theme) {
  const most = BAND[painter.wordy?.style]; const rgb = parts(theme.capBack) ?? parts(theme.bg); if (!most || !rgb) return; const { W, H } = painter; const [top, full, low, end] = H > W ? [1330, 1430, 1560, 1680] : [800, 890, 1030, H]; const say = (k) => `rgba(${rgb.join(',')},${(most * k).toFixed(3)})`;
  const g = ctx.createLinearGradient(0, top, 0, end); g.addColorStop(0, say(0)); g.addColorStop((full - top) / (end - top), say(1)); g.addColorStop((low - top) / (end - top), say(1)); g.addColorStop(1, say(H > W ? 0 : 0.9)); const was = ctx.globalAlpha; ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, top, W, end - top); ctx.globalAlpha = was;
}
