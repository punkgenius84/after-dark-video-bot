// A picture or a video behind the words, in place of a look's own background, with a shade that
// keeps every word readable. How to use it is at the top of stage.js.
import { contrast, light, mix, readable, sprite } from './kit.js';

// The brightest (or, for dark words, the darkest) pixel that counts. A single spark doesn't.
function worstOf(picture, dark) { const c = sprite(320, 180, (g) => { g.imageSmoothingEnabled = false; g.drawImage(picture, 0, 0, 320, 180); }); const { data } = c.getContext('2d').getImageData(0, 0, 320, 180); const all = []; for (let i = 0; i < data.length; i += 4) all.push([data[i], data[i + 1], data[i + 2]]); all.sort((a, b) => light(a) - light(b)); const [r, g, b] = all[Math.floor((all.length - 1) * (dark ? 0.996 : 0.004))]; const soft = (v) => Math.round(dark ? Math.min(255, v + 24) : Math.max(0, v - 24)); return `#${[r, g, b].map((v) => soft(v).toString(16).padStart(2, '0')).join('')}`; }
const NEED = 5.6;
// How strong the shade is where words are, and the ground they then stand on at worst.
export function shadeFor(theme, picture = null) { const worst = picture ? worstOf(picture, theme.dark) : theme.dark ? '#ffffff' : '#000000'; for (let a = 0.3; a < 0.95; a += 0.02) { const ground = mix(worst, theme.bg, a); if (contrast(theme.text, ground) >= NEED) return { a, ground }; } return { a: 0.95, ground: mix(worst, theme.bg, 0.95) }; }
// The same theme, with the colors of words moved until they stand out from that ground too.
export function over(theme, ground) { const clear = (c) => readable(readable(c, theme.bg, theme.text, 4.8), ground, theme.text, 4.8); return { ...theme, hot: clear(theme.hot), hot2: clear(theme.hot2), muted: clear(theme.muted), ground }; }
// Darker where the words are and lighter elsewhere, with a soft edge between the two.
export function shade(W, H, theme, a, areas, rest = 0.4) {
  const base = Math.min(a, a * rest + 0.08); const more = 1 - (1 - a) / (1 - base); const k = 8; const w = Math.ceil(W / k); const h = Math.ceil(H / k); const edge = 17; const alpha = new Float32Array(w * h);
  for (const b of areas) { const [x0, y0, x1, y1] = [(b.x - 30) / k, (b.y - 24) / k, (b.x + b.w + 30) / k, (b.y + b.h + 24) / k]; for (let y = Math.max(0, Math.floor(y0 - edge)); y < Math.min(h, y1 + edge); y += 1) for (let x = Math.max(0, Math.floor(x0 - edge)); x < Math.min(w, x1 + edge); x += 1) { const d = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1)); const v = d >= edge ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / edge); if (v > alpha[y * w + x]) alpha[y * w + x] = v; } }
  const small = sprite(w, h, (g) => { const im = g.createImageData(w, h); const c = [1, 3, 5].map((i) => parseInt(theme.bg.slice(i, i + 2), 16)); for (let i = 0; i < w * h; i += 1) { im.data.set(c, i * 4); im.data[i * 4 + 3] = Math.round(255 * (1 - (1 - base) * (1 - more * alpha[i]))); } g.putImageData(im, 0, 0); });
  return sprite(W, H, (g) => { g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, w, h, 0, 0, w * k, h * k); });
}
