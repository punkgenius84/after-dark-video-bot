// What the [source] and [chart] scenes share: colors, fonts and how things come in.
import { FONT, textWidth } from './draw.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => 1 - (1 - clamp(x)) ** 3;
export const glide = (x) => { const k = clamp(x); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; };
export const mix = (a, b, k) => a + (b - a) * k;
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const isDark = (hex) => { const [r, g, b] = rgb(hex); return r * 0.299 + g * 0.587 + b * 0.114 < 128; };
export const seeThrough = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
// Words are in the look's own font. Small numbers stay in the plain one, since a 7 drawn by hand can
// read as a 1. Short of room, all of it is plain.
export const fontsOf = (fonts, tight) => ({ ...FONT, number: FONT.text, ...(fonts && !tight ? { text: fonts.text ?? FONT.text, display: fonts.figure ?? fonts.display ?? FONT.display } : {}) });

// Draws with an extra fade on top of the one that the scene already has.
export function faded(ctx, alpha, paint) { if (alpha <= 0) return; const had = ctx.globalAlpha; ctx.globalAlpha = had * Math.min(1, alpha); paint(); ctx.globalAlpha = had; }
// Text cut to one line, with dots when it had to be cut.
export function oneLine(text, font, width) { let t = String(text).replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim(); if (textWidth(t, font) <= width) return t; while (t && textWidth(`${t}…`, font) > width) t = [...t].slice(0, -1).join(''); return `${t.trimEnd()}…`; }
