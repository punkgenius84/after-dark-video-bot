// Is every word easy to read? Compares each text color with the picture it stands on. 4.5 is the usual line.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createCanvas, loadImage } from '@napi-rs/canvas';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dashboard', 'skins'); const css = fs.readFileSync(path.join(root, 'all.css'), 'utf8');
const lum = (c) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const hex = (h) => { const x = h.trim().slice(1); const y = x.length === 3 ? [...x].map((q) => q + q).join('') : x; return [0, 2, 4].map((i) => parseInt(y.slice(i, i + 2), 16)); };
const ratio = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };
let low = 0;
for (const [, id, body] of css.matchAll(/\[data-skin=((?:deck|hifi|drive|gel|myth|gear)-\d)\] \{([^}]*)\}/g)) {
  const v = Object.fromEntries([...body.matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
  const seen = {}; const under = async (part) => (seen[part] ??= await (async () => { const im = await loadImage(path.join(root, 'art', `${id}-${part}.webp`)); const c = createCanvas(im.width, im.height); const x = c.getContext('2d'); x.drawImage(im, 0, 0); const whole = part === 'face'; const [a, b, w, h] = whole ? [0, 0, im.width, im.height] : [im.width * 0.42, im.height * 0.34, im.width * 0.16, im.height * 0.32]; const d = x.getImageData(a, b, w, h).data; const all = []; for (let i = 0; i < d.length; i += whole ? 52 : 4) all.push([d[i], d[i + 1], d[i + 2]]); all.sort((p, q) => lum(p) - lum(q)); return [all[Math.floor(all.length * 0.05)], all[Math.floor(all.length * 0.95)]]; })());
  const out = []; for (const [text, part, need = 4.5] of [['silver', 'face'], ['steel', 'face'], ['linkink', 'face'], ['onface', 'face'], ['bad', 'face'], ['good', 'face'], ['ink', 'key'], ['onink', 'on'], ['goink', 'go'], ['ondark', 'lcd'], ['ondim', 'lcd'], ['led', 'lcd'], ['ondark-good', 'lcd'], ['ondark-bad', 'lcd'], ['signal', 'face', 3]]) { const r = Math.min(...(await under(part)).map((c) => ratio(hex(v[text]), c))); if (r < need) out.push(`${text} on ${part} ${r.toFixed(1)}`); }
  console.log(id, out.length ? out.join(', ') : 'fine'); low += out.length;
}
process.exitCode = low ? 1 : 0;
