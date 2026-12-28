// Draws the pictures for the download page with the bot's own drawing code, so they show what it
// really makes. Run it again when the looks change:  node tools/make-pictures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { frameOf } from '../utils/preview.js';
import { DEFAULT_SETTINGS } from '../utils/config.js';
import { THEMES } from '../utils/draw.js';

const root = path.resolve(import.meta.dirname, '..'); const { name: NAME, tagline: LINE } = JSON.parse(fs.readFileSync(path.join(root, 'release-config.json'), 'utf8')); const out = path.join(root, 'docs', 'img'); fs.mkdirSync(out, { recursive: true }); const file = path.join(root, 'my-scripts', 'sim-swap.md');
// [name, look, shape, scene]. A look that is gone falls back to the first one there is.
const SHOTS = [['wide-1', 'casefile', 'wide', 2], ['wide-2', 'vault', 'wide', 3], ['wide-3', 'comic', 'wide', 4], ['wide-4', 'atlas', 'wide', 1], ['short-1', 'neon', 'short', 0], ['short-2', 'command', 'short', 1]]; const made = {};
for (const [name, look, format, scene] of SHOTS) { const theme = Object.hasOwn(THEMES, look) ? look : Object.keys(THEMES)[0]; made[name] = await frameOf({ file, version: 1, theme, format, scene, settings: { ...DEFAULT_SETTINGS } }); fs.writeFileSync(path.join(out, `${name}.jpg`), made[name]); }

const c = createCanvas(1200, 630); const g = c.getContext('2d'); g.fillStyle = '#04080d'; g.fillRect(0, 0, 1200, 630); g.strokeStyle = 'rgba(62,120,150,.14)'; for (let i = 28; i < 1200; i += 28) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 630); g.moveTo(0, i); g.lineTo(1200, i); g.stroke(); }
const pic = async (name, x, y, w) => { const i = await loadImage(made[name]); const h = w * i.height / i.width; g.drawImage(i, x, y, w, h); g.strokeStyle = '#3a5a72'; g.lineWidth = 2; g.strokeRect(x, y, w, h); };
await pic('wide-1', 610, 30, 540); await pic('wide-3', 740, 276, 440); await pic('short-1', 520, 180, 225); g.textBaseline = 'top'; g.fillStyle = '#e3f0f7'; g.font = '800 54px "Inter Display"'; ['Your script.', 'Your voice.', 'A real video.'].forEach((t, i) => g.fillText(t, 60, 150 + i * 64)); g.fillStyle = '#2fdcff'; g.font = '700 30px Inter'; g.fillText('32 looks. Free. On your PC.', 60, 370); g.fillStyle = '#e3f0f7'; g.font = '700 30px Inter'; g.fillText(NAME, 60, 470); g.fillStyle = '#9fb5c4'; g.font = '500 17px Inter'; g.fillText(LINE, 60, 512);
fs.writeFileSync(path.join(out, 'preview.jpg'), await c.encode('jpeg', 88));
const s = createCanvas(180, 180); const k = s.getContext('2d'); k.fillStyle = '#071018'; k.fillRect(0, 0, 180, 180); k.strokeStyle = '#2fdcff'; k.lineWidth = 10; k.strokeRect(24, 38, 132, 104); k.fillStyle = '#ffb938'; k.beginPath(); k.moveTo(74, 62); k.lineTo(74, 118); k.lineTo(120, 90); k.fill(); fs.writeFileSync(path.join(root, 'docs', 'icon.png'), await s.encode('png'));
console.log('Drawn.'); process.exit(0);
