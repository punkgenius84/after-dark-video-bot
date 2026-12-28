// What every look is built from: the fonts, colors that stay readable, and small drawing tools.
import path from 'node:path';
import { createCanvas, GlobalFonts, Path2D } from '@napi-rs/canvas';
import { paths } from '../config.js';
import { ICONS } from '../icons.js';
import { UserError } from '../logger.js';

/* fonts: they travel with the project, so a video looks the same on every PC */
const register = (file, name) => { if (!GlobalFonts.registerFromPath(path.join(paths.fonts, file), name)) throw new Error(`assets/fonts/${file} is missing`); };
for (const [file, name] of [['Inter-Medium.otf', 'Agent Text'], ['Inter-Bold.otf', 'Agent Bold'], ['InterDisplay-ExtraBold.otf', 'Agent Display']]) register(file, name);
export const FONT = { text: '"Agent Text"', bold: '"Agent Bold"', display: '"Agent Display"' };

// Most of these hold Western letters in one file and the rest of Europe's in an "-Ext" one.
// A letter that neither has (Greek, Cyrillic) comes from Inter, so nothing is ever a blank box.
const NO_EXT = ['Orbitron-ExtraBold', 'ShareTechMono-Regular'];
const FILES = ['Anton-Regular', 'ArchivoBlack-Regular', 'Bangers-Regular', 'BarlowCondensed-ExtraBold', 'BarlowCondensed-SemiBold', 'CaveatBrush-Regular', 'ChakraPetch-Bold', 'ChakraPetch-SemiBold', 'Exo2-ExtraBold', 'Exo2-SemiBold', 'Fraunces-ExtraBold', 'JetBrainsMono-ExtraBold', 'JetBrainsMono-Medium', 'JosefinSans-SemiBold', 'Lora-SemiBold', 'Nunito-Black', 'Nunito-Bold', 'Orbitron-ExtraBold', 'Oswald-Bold', 'PatrickHand-Regular', 'PlayfairDisplay-BoldItalic', 'PlayfairDisplay-ExtraBold', 'Quicksand-Bold', 'Rajdhani-Bold', 'Rajdhani-SemiBold', 'ShareTechMono-Regular', 'SpaceGrotesk-Bold', 'SpaceGrotesk-Medium'];
for (const f of FILES) { register(`${f}.woff2`, `Look ${f}`); if (!NO_EXT.includes(f)) register(`${f}-Ext.woff2`, `Look ${f} Ext`); }
export const LOOK_FONTS = FILES;
export const face = (file, after = '"Agent Bold"') => { if (!FILES.includes(file)) throw new Error(`No font ${file}`); return `"Look ${file}", ${NO_EXT.includes(file) ? '' : `"Look ${file} Ext", `}${after}`; };

/* colors */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const light = (c) => { const [r, g, b] = (typeof c === 'string' ? rgb(c) : c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
export const mix = (a, b, k) => { const [x, y] = [rgb(a), rgb(b)]; return hex(x.map((v, i) => v + (y[i] - v) * k)); };
export const fade = (c, a) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; };
export const DARK = '#0b0f14'; export const WHITE = '#ffffff';
export const on = (c) => (contrast(DARK, c) >= contrast(WHITE, c) ? DARK : WHITE);
// The same color, moved just far enough toward "to" to stand out from "ground".
export function readable(c, ground, to, least = 4.5) { for (let k = 0; k < 1; k += 0.04) { const m = mix(c, to, k); if (contrast(m, ground) >= least) return m; } return to; }
export const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// Red for a mistake, amber for a risk, green for good, whatever the look.
export const SIGNS = { bad: ['#e5484d', '#ffffff'], risk: ['#f6b73c', '#14181f'], ok: ['#1f9d57', '#ffffff'] };

/* words */
const ruler = createCanvas(8, 8).getContext('2d');
export function textWidth(text, font, tracking = 0) { ruler.font = font; ruler.letterSpacing = `${tracking}px`; return ruler.measureText(text).width; }
export function wrap(text, font, width, tracking = 0) {
  ruler.font = font; ruler.letterSpacing = `${tracking}px`; const lines = []; let line = '';
  for (const word of text.split(/\s+/)) { const next = line ? `${line} ${word}` : word; if (line && ruler.measureText(next).width > width) { lines.push(line); line = word; } else line = next; }
  if (line) lines.push(line); return lines;
}
// The largest size at which the text fits its box. Throws when even the
// smallest size overflows, so nothing is ever drawn off the edge.
export function fit(text, family, { width, height, max, min, leading = 1.15, maxLines = 99, tracking = 0 }) {
  for (let size = max; size >= min; size -= 2) {
    const font = `${size}px ${family}`; const space = tracking * size; const lines = wrap(text, font, width, space);
    if (lines.length <= maxLines && lines.length * size * leading <= height && lines.every((l) => textWidth(l, font, space) <= width)) return { size, font, family, lines, leading: size * leading, height: lines.length * size * leading, tracking: space, width: Math.max(...lines.map((l) => textWidth(l, font, space))) };
  }
  throw new UserError(`This text doesn't fit on screen, so shorten it: "${text}"`, 'bad_script');
}
// Letters sit a little off the middle in some fonts. Capitals decide where the middle is.
const drops = new Map();
export function drop(font) { if (!drops.has(font)) { ruler.font = font; ruler.letterSpacing = '0px'; ruler.textBaseline = 'middle'; const m = ruler.measureText('H'); drops.set(font, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); } return drops.get(font); }
export function drawLines(ctx, block, x, y, color, align = 'left') {
  ctx.font = block.font; ctx.letterSpacing = `${block.tracking ?? 0}px`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; const d = drop(block.font);
  block.lines.forEach((line, i) => ctx.fillText(line, x, y + block.leading * (i + 0.5) + d)); ctx.letterSpacing = '0px';
}

/* shapes */
export function roundBox(ctx, x, y, w, h, r, fill, stroke, lineWidth = 2) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}
export function poly(ctx, points, fill, stroke, lineWidth = 2) { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); } }
export const line = (ctx, points, color, width = 2) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
export const disc = (ctx, x, y, r, fill, stroke, lineWidth = 2) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); } };
export const ngon = (x, y, r, n, turn = 0, inner = null) => Array.from({ length: inner ? n * 2 : n }, (_, i) => { const a = turn + i * Math.PI * 2 / (inner ? n * 2 : n); const q = inner && i % 2 ? inner : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });
// A box with its corners cut off.
export const cut = (x, y, w, h, c, all = false) => (all ? [[x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]] : [[x + c, y], [x + w, y], [x + w, y + h - c], [x + w - c, y + h], [x, y + h], [x, y + c]]);

export function drawIcon(ctx, name, cx, cy, size, color, weight = 1.5) {
  ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const d of ICONS[name]) ctx.stroke(new Path2D(d));
  ctx.restore();
}
// The check, the cross and the warning, always the same three shapes.
export function glyph(ctx, mark, cx, cy, size, color, weight = 0.12) {
  const go = (...pts) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(cx + size * x, cy + size * y) : ctx.moveTo(cx + size * x, cy + size * y))); ctx.stroke(); };
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = size * weight; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (mark === 'ok') go([-0.22, 0.02], [-0.06, 0.18], [0.24, -0.17]); else if (mark === 'bad') { go([-0.18, -0.18], [0.18, 0.18]); go([0.18, -0.18], [-0.18, 0.18]); } else if (mark === 'risk') { go([0, -0.24], [0, 0.06]); go([0, 0.24], [0, 0.241]); }
  ctx.restore();
}
export function coverImage(ctx, image, x, y, w, h, zoom = 1, panX = 0.5, panY = 0.5) {
  const scale = Math.max(w / image.width, h / image.height) * zoom; const sw = w / scale; const sh = h / scale;
  ctx.drawImage(image, (image.width - sw) * panX, (image.height - sh) * panY, sw, sh, x, y, w, h);
}

/* tools for backgrounds */
// Something drawn once and used in every frame.
export function sprite(w, h, paint) { const canvas = createCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); paint(canvas.getContext('2d'), canvas.width, canvas.height); return canvas; }
// Chance that comes out the same every time, so the preview and the video agree.
export function dice(seed) { let a = (seed * 2654435761 + 1013904223) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const softSpot = (r, color, power = 1) => sprite(r * 2, r * 2, (g) => { const f = g.createRadialGradient(r, r, 0, r, r, r); for (let i = 0; i <= 8; i += 1) f.addColorStop(i / 8, fade(color, power * (1 - i / 8) ** 2)); g.fillStyle = f; g.fillRect(0, 0, r * 2, r * 2); });
// Fine grain, so big flat areas don't look like plastic.
export function grain(g, w, h, color, amount, seed = 7, size = 2) { const r = dice(seed); g.fillStyle = color; const n = w * h / 900 * amount; for (let i = 0; i < n; i += 1) { g.globalAlpha = 0.25 + r() * 0.75; g.fillRect(r() * w, r() * h, size * (0.5 + r()), size * (0.5 + r())); } g.globalAlpha = 1; }

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => 1 - (1 - clamp(x)) ** 3;
export const swing = (x) => { const k = clamp(x); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; };
export const back = (x) => { const k = clamp(x); return 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; };
export const wave = (t, seconds, from = 0) => Math.sin((t / seconds + from) * Math.PI * 2);
