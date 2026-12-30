// Three thumbnails from the same words, or your own picture, and which one a video uses.
// thumbnail.jpg is the one that counts: the approval covers it. The others only wait there.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import { FONT, contrast, coverImage, drawLines, light, mix, on, roundBox, textWidth, themeFor } from './draw.js';
import { asMade } from './looks.js';
import { ICONS } from './icons.js';
import { loadSettings, paths, writeJsonFile } from './config.js';
import { mediaItem, move } from './media.js';
import { parseScript } from './script-file.js';
import { cleanWords, dangerous, iconFor, isSeed, notInVideo, strongestScene, subjectOf, toneOf, wordsFor } from './thumbnail-words.js';
import { canPaint, paint } from './ai-picture.js';
import { drawScene, fits, hasScenes, moodOf, nameOf, scenesFor } from './thumbnail-scenes.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('picture');
// A Short's thumbnail is tall. YouTube trims it in some places, so everything stays in the middle 4:5.
export const SHAPES = { wide: { W: 1280, H: 720 }, short: { W: 1080, H: 1920 } };
export const NAMES = { 1: 'Big words', 2: 'Split', 3: 'Sign' };
const CAPS = 0.727; // how tall a capital is in Inter, next to its size
const familyOf = (theme) => theme.fonts?.thumb ?? theme.fonts?.display ?? FONT.display; const caps = new Map();
function capsOf(family) { if (!caps.has(family)) { const g = createCanvas(8, 8).getContext('2d'); g.font = `200px ${family}`; caps.set(family, g.measureText('H').actualBoundingBoxAscent / 200); } return Math.min(CAPS, caps.get(family)); }
export const leastSize = ({ W, H }) => Math.ceil(0.09 * Math.min(W, H) / CAPS); // a capital fills 9% of the picture, so it reads on a phone
const BIGGEST = 1.9e6; // YouTube takes 2 MB everywhere, and more only in some places

/* colors */
export { contrast };

/* words */
// Every way to break them over lines, and the one that comes out biggest.
function lay(text, { width, height, max, min, family, leading = 1.02 }) {
  const list = text.split(' '); let best = null; const probe = 100; const wide = new Map(); const measure = (t) => { if (!wide.has(t)) wide.set(t, textWidth(t, `${probe}px ${family}`)); return wide.get(t); };
  const tryLines = (lines) => { const size = Math.min(max, height / (lines.length * leading), ...lines.map((l) => width / measure(l) * probe)); const even = Math.min(...lines.map(measure)) / Math.max(...lines.map(measure)); const score = size * (1 + even * 0.06); if (!best || score > best.score) best = { size: Math.floor(size), lines, score }; };
  const n = Math.min(list.length - 1, 9); for (let cut = 0; cut < 2 ** n; cut += 1) { const lines = [list[0]]; for (let i = 1; i < list.length; i += 1) { if (i <= n && cut & (1 << (i - 1))) lines.push(list[i]); else lines[lines.length - 1] += ` ${list[i]}`; } tryLines(lines); }
  if (best.size < min) return null; const { size, lines } = best; return { size, lines, font: `${size}px ${family}`, leading: size * leading, height: lines.length * size * leading };
}
// Long words get more room before they get smaller. A video that took minutes to draw must
// not fail here, so words the bot picked may end up smaller. Words you type may not.
function room(text, shape, boxes, strict, theme) {
  const family = familyOf(theme); const min = Math.ceil(leastSize(shape) * CAPS / capsOf(family)); for (const b of boxes) { const block = lay(text, { min, family, ...b }); if (block) return { block, box: b }; }
  if (!strict) { const b = boxes.at(-1); const block = lay(text, { ...b, family, min: 12 }); if (block) return { block, box: b }; } throw new UserError('Those words are too long to read on a phone. Use fewer or shorter ones.', 'bad_words');
}
// The line to pick out in color: the one that says what is wrong, or the subject, or the last.
function loudLine(lines) { if (lines.length < 2) return -1; const i = lines.findIndex((l) => dangerous(l)); if (i >= 0) return i; const s = lines.findIndex((l) => subjectOf(l)); return s >= 0 ? s : lines.length - 1; }

/* drawings: the same icons as in the video, filled in and with an edge, so they hold up small */
const INSIDE = { phone: [1], sim: [1, 2, 3], lock: [2], shield: [1], warning: [1, 2], money: [1, 2, 3], chat: [1, 2], globe: [1, 2, 3], clock: [1], bulb: [0, 1], check: [1] };
function solid(g, name, cx, cy, size, { fill, ink, edge, turn = 0, back = null }) {
  g.save(); g.translate(cx, cy); g.rotate(turn); g.scale(size / 24, size / 24); g.translate(-12, -12); g.lineCap = 'round'; g.lineJoin = 'round'; const all = ICONS[name].map((d) => ({ d, path: new Path2D(d) })); const inside = INSIDE[name] ?? []; const body = all.filter((_, i) => !inside.includes(i));
  g.save(); g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = size * 0.07; g.shadowOffsetY = size * 0.035; g.strokeStyle = edge; for (const p of body) { g.lineWidth = /z/i.test(p.d) ? 2.4 : 4.6; g.stroke(p.path); } g.restore();
  for (const p of body) { if (/z/i.test(p.d)) { g.fillStyle = name === 'search' && back ? back : fill; g.fill(p.path); if (name === 'search') { g.strokeStyle = fill; g.lineWidth = 2.6; g.stroke(p.path); } } else { g.strokeStyle = fill; g.lineWidth = 2.6; g.stroke(p.path); } }
  g.strokeStyle = ink; for (const i of inside) { g.lineWidth = name === 'globe' ? 1.1 : name === 'warning' ? 2.1 : 1.5; g.stroke(all[i].path); }
  if (name === 'phone') { g.fillStyle = ink; g.beginPath(); g.roundRect(7.7, 4.6, 8.6, 12.2, 0.7); g.fill(); }
  if (name === 'key') { g.fillStyle = ink; g.beginPath(); g.arc(6.6, 7.1, 1.6, 0, Math.PI * 2); g.fill(); } g.restore();
}
// The sheet a recovery phrase is written on: twelve lines, and none of them readable.
function seedSheet(g, cx, cy, size, { fill, ink, edge, turn }) {
  const [w, h] = [size * 0.86, size]; g.save(); g.translate(cx, cy); g.rotate(turn); g.save(); g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = size * 0.07; g.shadowOffsetY = size * 0.035; roundBox(g, -w / 2, -h / 2, w, h, size * 0.05, '#f6f2e6', edge, size * 0.035); g.restore();
  for (let i = 0; i < 12; i += 1) { const x = -w / 2 + w * (i % 2 ? 0.53 : 0.08); const y = -h / 2 + h * (0.1 + Math.floor(i / 2) * 0.143); roundBox(g, x, y, w * 0.39, h * 0.095, size * 0.018, '#ded6c0'); g.fillStyle = i === 3 || i === 6 ? fill : ink; g.beginPath(); g.roundRect(x + w * 0.035, y + h * 0.03, w * [0.27, 0.2, 0.31, 0.24, 0.29, 0.22][i % 6], h * 0.036, size * 0.012); g.fill(); } g.restore();
}
const backdrop = (g, { W, H }, theme, x, y) => { g.fillStyle = theme.bg; g.fillRect(0, 0, W, H); const r = g.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.52); r.addColorStop(0, mix(theme.bg, theme.accent, 0.42)); r.addColorStop(1, theme.bg); g.fillStyle = r; g.fillRect(0, 0, W, H); };

// All of them, drawn from { words, icon, second, picture, seed, tone }.
const DESIGNS = {
  // Words as big as they go, and the subject beside them.
  1(g, shape, theme, { words, icon, seed }, strict) {
    const { W, H } = shape; const tall = H > W; const at = tall ? [W / 2, H * 0.31] : [W * 0.805, H * 0.45]; backdrop(g, shape, theme, ...at); const accent = contrast(theme.accent, theme.bg) >= 4.5 ? theme.accent : theme.text; const box = { height: tall ? H * 0.36 : H * 0.8, max: tall ? 260 : 220 };
    const { block, box: used } = room(words.toUpperCase(), shape, tall ? [{ ...box, width: W - 140 }] : [{ ...box, width: W * 0.58 }, { ...box, width: W * 0.7 }, { ...box, width: W - 120 }], strict, theme); const free = tall ? W : W - 60 - used.width;
    if (free > W * 0.2) { const size = tall ? 560 : Math.min(470, free * 1.25); const look = { fill: theme.accent, ink: on(theme.accent), edge: mix(theme.bg, '#000000', 0.35), back: theme.panel }; const x = tall ? at[0] : W - free / 2 - 6; if (seed) { seedSheet(g, x - (tall ? 90 : size * 0.06), at[1] - size * 0.06, size * 0.86, { ...look, turn: -0.12 }); solid(g, icon, x + size * 0.17, at[1] + size * 0.2, size * 0.62, { ...look, turn: -0.1 }); } else solid(g, icon, x, at[1], size, { ...look, turn: icon === 'phone' || icon === 'sim' ? 0.14 : -0.08 }); }
    const x = 60; const y = tall ? H * 0.5 + (H * 0.33 - block.height) / 2 : (H - block.height) / 2; const loud = loudLine(block.lines);
    g.save(); g.lineJoin = 'round'; g.lineWidth = block.size * 0.16; g.strokeStyle = theme.bg; g.font = block.font; g.textBaseline = 'middle'; g.textAlign = tall ? 'center' : 'left'; block.lines.forEach((l, i) => g.strokeText(l, tall ? W / 2 : x, y + block.leading * (i + 0.5))); g.restore();
    block.lines.forEach((l, i) => drawLines(g, { ...block, lines: [l] }, tall ? W / 2 : x, y + block.leading * i, i === loud ? accent : theme.text, tall ? 'center' : 'left'));
    return { block, ink: theme.text, ground: theme.bg };
  },
  // A slab of color with the words, and a picture of yours or the strongest scene's drawing.
  2(g, shape, theme, { words, icon, second, picture }, strict) {
    const { W, H } = shape; const tall = H > W; const ink = on(theme.accent); const boxes = tall ? [{ width: W - 140, height: H * 0.29, max: 230, leading: 1.08 }] : [0.5, 0.62, 0.86].map((k) => ({ width: W * k - 60, height: H * 0.8, max: 190, leading: 1.08 }));
    const { block, box } = room(words, shape, boxes, strict, theme); const edge = tall ? H * 0.5 : box.width + 100; const slant = tall ? 90 : 80; const from = tall ? [0, 0, W, edge + slant] : [edge - slant, 0, W - edge + slant, H];
    if (picture) coverImage(g, picture, ...from, 1, 0.5, 0.4); else {
      g.fillStyle = theme.panel; g.fillRect(...from); const [cx, cy] = tall ? [W / 2, H * 0.32] : [(edge + W) / 2 + 24, H * 0.46]; const r = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.4); r.addColorStop(0, mix(theme.panel, theme.text, 0.32)); r.addColorStop(1, theme.panel); g.fillStyle = r; g.fillRect(...from);
      const size = tall ? 520 : Math.min(420, (W - edge) * 0.8); const look = { fill: theme.onPanel ?? theme.text, ink: theme.bg, edge: mix(theme.bg, '#000000', 0.4), back: theme.panel }; if (W - edge > 200 || tall) { solid(g, icon, cx, cy, size, { ...look, turn: 0.1 }); if (second) solid(g, second, cx + size * 0.3, cy - size * 0.24, size * 0.58, { ...look, fill: theme.accent, ink, turn: 0.1 }); }
    }
    g.fillStyle = theme.accent; g.beginPath(); if (tall) { g.moveTo(0, edge + slant); g.lineTo(W, edge); g.lineTo(W, H); g.lineTo(0, H); } else { g.moveTo(0, 0); g.lineTo(edge + slant / 2, 0); g.lineTo(edge - slant / 2, H); g.lineTo(0, H); } g.closePath(); g.fill();
    g.strokeStyle = ink; g.lineWidth = 12; g.beginPath(); if (tall) { g.moveTo(-9, edge + slant); g.lineTo(W + 9, edge); } else { g.moveTo(edge + slant / 2, -9); g.lineTo(edge - slant / 2, H + 9); } g.stroke();
    drawLines(g, block, 54 + (tall ? 16 : 0), tall ? edge + slant + 40 + (H * 0.29 - block.height) / 2 : (H - block.height) / 2, ink); return { block, ink, ground: theme.accent };
  },
  // A sign: stripes for a warning, a question mark for a question, the subject otherwise.
  3(g, shape, theme, { words, icon, tone }, strict) {
    const { W, H } = shape; const tall = H > W; const ink = on(theme.accent); const deep = light(theme.bg) < 0.2 ? theme.bg : '#17130e'; g.fillStyle = theme.accent; g.fillRect(0, 0, W, H);
    if (tone === 'warning') { g.save(); g.fillStyle = '#0b0f14'; const step = tall ? 190 : 150; for (let x = -H; x < W + H; x += step) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + step / 2, H); g.lineTo(x + step / 2 + H, 0); g.lineTo(x + H, 0); g.fill(); } g.restore(); }
    const pad = tall ? { x: 56, y: 300, w: W - 112, h: H - 600 } : { x: 52, y: 52, w: W - 104, h: H - 104 }; roundBox(g, pad.x, pad.y, pad.w, pad.h, 34, deep, theme.accent, 14); const badge = tall ? 350 : 290;
    const { block, box } = room(words.toUpperCase(), shape, tall ? [{ width: pad.w - 100, height: pad.h - badge - 170, max: 230 }] : [{ width: pad.w - badge - 130, height: pad.h - 90, max: 210 }, { width: pad.w - 90, height: pad.h - 90, max: 210 }], strict, theme); const beside = tall || box.width < pad.w - 100; const text = '#ffffff'; let pop = theme.accent; while (contrast(pop, deep) < 4.5) pop = mix(pop, text, 0.12);
    if (beside) { const cx = tall ? W / 2 : pad.x + 44 + badge / 2; const cy = tall ? pad.y + 80 + badge / 2 : H / 2; if (tone === 'question') { g.fillStyle = theme.accent; g.beginPath(); g.arc(cx, cy, badge / 2, 0, Math.PI * 2); g.fill(); g.fillStyle = ink; g.font = `${badge * 0.82}px ${familyOf(theme)}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', cx, cy + badge * 0.03); } else solid(g, tone === 'warning' ? 'warning' : icon, cx, cy, badge * 1.08, { fill: theme.accent, ink, edge: deep, back: deep }); }
    const left = tall ? 0 : beside ? pad.x + badge + 85 : pad.x + 45; const cx = tall ? W / 2 : left + (pad.x + pad.w - 45 - left) / 2; const y = tall ? pad.y + badge + 110 + (pad.h - badge - 150 - block.height) / 2 : (H - block.height) / 2; const loud = loudLine(block.lines); block.lines.forEach((l, i) => drawLines(g, { ...block, lines: [l] }, cx, y + block.leading * i, i === loud ? pop : text, 'center'));
    return { block, ink: text, ground: deep };
  },
  // A picture of yours, whole when filling the frame would cut most of it off.
  own(g, shape, theme, { words, over, picture }, strict) {
    const { W, H } = shape; const tall = H > W; const a = picture.width / picture.height; const cut = Math.min(a, W / H) / Math.max(a, W / H) < 0.55; if (!cut) coverImage(g, picture, 0, 0, W, H); else { g.filter = 'blur(26px)'; coverImage(g, picture, -60, -60, W + 120, H + 120); g.filter = 'none'; g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, 0, W, H); const s = Math.min(W / picture.width, H / picture.height); g.drawImage(picture, (W - picture.width * s) / 2, (H - picture.height * s) / 2, picture.width * s, picture.height * s); }
    if (!over) return { block: null }; const { block } = room(words.toUpperCase(), shape, tall ? [{ width: W - 160, height: H * 0.3, max: 190, leading: 1.2 }] : [{ width: W * 0.5, height: H * 0.78, max: 150, leading: 1.2 }, { width: W * 0.86, height: H * 0.6, max: 150, leading: 1.2 }], strict, theme); const deep = '#0b0f14'; const loud = loudLine(block.lines); const x = tall ? 60 : 44; let y = tall ? 1560 - block.height : H - 44 - block.height;
    // Each line sits on its own strip, so it reads on any picture.
    for (const [i, l] of block.lines.entries()) { const w = textWidth(l, block.font); const hot = i === loud; roundBox(g, x, y, w + 44, block.leading + 1, 0, hot ? theme.accent : deep); drawLines(g, { ...block, lines: [l] }, x + 22, y + block.leading * 0.055, hot ? on(theme.accent) : '#ffffff'); y += block.leading; } return { block, ink: '#ffffff', ground: deep };
  },
};
export function drawThumbnail(kind, { format = 'wide', theme: given, strict = false, ...what }) { const theme = given.look?.thumbnail?.(given) ?? given; const shape = SHAPES[format] ?? SHAPES.wide; const canvas = createCanvas(shape.W, shape.H); return { canvas, ...DESIGNS[kind](canvas.getContext('2d'), shape, theme, what, strict) }; }
async function save(canvas, file) { let data; for (const quality of [92, 84, 74, 60]) { data = await canvas.encode('jpeg', quality); if (data.length < BIGGEST) break; } const half = `${file}.tmp`; fs.writeFileSync(half, data); await move(half, file); }

/* a video's thumbnails */
const at = (video, name) => path.join(video.folder, name); const NOTE = 'thumbnail-choice.json';
const CHOICES = ['1', '2', '3', 'ai', 'own']; const RAW = 'thumbnail-ai-picture.jpg'; // what the AI made, before the words went on
export const fileOf = (choice) => `thumbnail-${choice}.jpg`;
export function readChoice(folder) { try { const c = JSON.parse(fs.readFileSync(path.join(folder, NOTE), 'utf8')); return CHOICES.includes(c.choice) && typeof c.words === 'string' ? c : null; } catch { return null; } }

// The picture the video shows, for the second design. An older video only has its script and its files.
function pictureIn(folder, script) {
  const placed = script.scenes.map((s) => s.imageFile ?? s.stillFile).find(Boolean); if (placed) return placed; const root = path.join(folder, 'media'); const still = path.join(folder, 'still.jpg');
  try { const plan = JSON.parse(fs.readFileSync(path.join(folder, 'media.json'), 'utf8')); const m = (plan.items ?? []).map((p) => mediaItem(p.id, root)).find((x) => x?.kind === 'picture'); if (m) return m.file; } catch { /* it has none */ }
  if (fs.existsSync(still)) return still; const named = script.scenes.find((s) => s.image)?.image; const file = named && path.resolve(paths.scripts, named); return file && fs.existsSync(file) ? file : null;
}
const openPicture = async (file) => { try { return file ? await loadImage(file) : null; } catch { return null; } };
// Three pictures, each with another real-looking object, or with your own picture in the second. Says what they are called.
async function drawThree(script, folder, { words, theme, format, strict, over = true }) {
  if (hasScenes()) {
    const scenes = scenesFor(script, words); const mine = await openPicture(pictureIn(folder, script)); const down = moodOf(words, script.title) === 'down'; const made = []; for (const [i, scene] of scenes.entries()) made.push(await drawScene({ scene, picture: i === 1 ? mine : null, words: over ? words : '', format, strict, down }));
    for (const [i, m] of made.entries()) await save(m.canvas, path.join(folder, fileOf(i + 1))); return Object.fromEntries(scenes.map((s, i) => [i + 1, i === 1 && mine ? 'From the video' : nameOf(s)])); // all or none, if the words don't fit
  }
  const icon = iconFor(script); const strong = strongestScene(script)?.icon ?? icon; const picture = await openPicture(pictureIn(folder, script)); const what = { words, format, theme, strict, picture, tone: toneOf(script, words) };
  const looks = { 1: { icon, seed: isSeed(`${script.thumbnail} ${script.title}`) }, 2: { icon: strong === icon ? script.scenes.map((s) => s.icon).find((i) => i && i !== icon) ?? icon : strong, second: icon }, 3: { icon } }; if (looks[2].icon === icon) looks[2].second = what.tone === 'warning' && icon !== 'warning' ? 'warning' : null;
  const made = [1, 2, 3].map((n) => drawThumbnail(n, { ...what, ...looks[n] })); for (const n of [1, 2, 3]) await save(made[n - 1].canvas, path.join(folder, fileOf(n))); return NAMES;
}

// The picture that was made for this video, with the words on it.
async function drawMade(script, folder, { words, format, strict, over = true }) { const made = await openPicture(path.join(folder, RAW)); if (!made) return false; await save((await drawScene({ made, words: over ? words : '', format, strict, down: moodOf(words, script.title) === 'down' })).canvas, path.join(folder, fileOf('ai'))); return true; }
const askFor = (script, { words, format }) => ({ title: script.title, words, format, said: script.scenes.map((s) => s.narration).join(' ') });
async function keepMade(folder, data) { const file = path.join(folder, RAW); fs.writeFileSync(`${file}.tmp`, data); await move(`${file}.tmp`, file); }

// Called at the end of a run. A choice made before stays as it was.
// When none of the ready-made pictures is about this subject and there is a Cloudflare key, one is made for it.
// If that doesn't work out, the video goes on with the ready-made ones.
export async function makeThumbnails(script, folder, { theme, format, facts, painter = paint }) {
  const had = readChoice(folder); const kept = had && !(had.doubts?.length && !had.checked) ? had : null; const words = kept?.words ?? wordsFor(script, facts); const over = kept?.over !== false; const names = await drawThree(script, folder, { words, theme, format, over }); let ai = kept?.ai ?? null; let fresh = false;
  if (!kept && canPaint() && hasScenes() && !fits(script, words)) try { const got = await painter(askFor(script, { words, format })); await keepMade(folder, got.data); ai = got.about; fresh = true; } catch (error) { log.info(error instanceof UserError ? error.message : `No picture was made for this video: ${error.message}`); }
  if (ai && !await drawMade(script, folder, { words, format, over })) { ai = null; fresh = false; } const choice = fresh ? 'ai' : kept && fs.existsSync(path.join(folder, fileOf(kept.choice))) ? kept.choice : !hasScenes() && pictureIn(folder, script) ? '2' : '1';
  await use(folder, choice); writeJsonFile(path.join(folder, NOTE), { ...(kept ?? { words, over: true, checked: false, doubts: [] }), choice, names, ai });
}
async function use(folder, choice) { const file = path.join(folder, 'thumbnail.jpg'); fs.copyFileSync(path.join(folder, fileOf(choice)), `${file}.tmp`); await move(`${file}.tmp`, file); }

const LOCKED = 'You approved this video with its thumbnail, so it can\'t change now.';
export const lockedWhy = (video) => (['draft', 'uploaded'].includes(video.status) ? null : ['approved', 'uploading'].includes(video.status) ? LOCKED : 'This video isn\'t finished, so it has no thumbnail yet.');
function scriptOf(video) { const file = at(video, 'script.md'); if (!fs.existsSync(file)) throw new UserError('The script of this video is gone, so its thumbnail can\'t be drawn again.', 'not_found'); return parseScript(fs.readFileSync(file, 'utf8'), 'script.md'); }
const looksOf = (video) => ({ format: video.details?.format === 'short' ? 'short' : 'wide', theme: themeFor(asMade(loadSettings(), video.details)) });
const versionOf = (video) => { let v = 0; for (const n of ['thumbnail.jpg', ...CHOICES.map(fileOf)]) try { v = Math.max(v, fs.statSync(at(video, n)).mtimeMs); } catch { /* not there */ } return Math.round(v); };

// What the page shows. An older video gets its three drawn here, and keeps the one it has.
const drawn = new Map(); // an older video keeps its thumbnail until you pick, so there is no note yet to keep the names in
export async function thumbnailsOf(video) {
  const locked = lockedWhy(video); let note = readChoice(video.folder); const look = looksOf(video);
  if (!locked && [1, 2, 3].some((n) => !fs.existsSync(at(video, fileOf(n))))) { const script = scriptOf(video); note ??= { choice: null, words: wordsFor(script, video.facts), over: true, checked: false, doubts: [] }; const names = await drawThree(script, video.folder, { ...look, words: note.words, over: note.over }); note = { ...note, names }; if (note.choice) writeJsonFile(at(video, NOTE), note); else drawn.set(video.folder, names); } else if (!note && !locked) note = { choice: null, words: wordsFor(scriptOf(video), video.facts), over: true, checked: false, doubts: [] };
  const doubts = note?.doubts ?? []; return { locked, format: look.format, choice: note?.choice ?? null, words: note?.words ?? '', over: note?.over !== false, picture: note?.picture ?? null, own: fs.existsSync(at(video, fileOf('own'))), ai: fs.existsSync(at(video, fileOf('ai'))) ? note?.ai ?? '' : null, paints: canPaint(), doubts, checked: Boolean(note?.checked), pending: doubts.length > 0 && !note.checked && note.over !== false, names: note?.names ?? drawn.get(video.folder) ?? NAMES, version: versionOf(video) };
}

// Draws what was asked for, and makes it thumbnail.jpg unless it says something the video doesn't.
// "still" is asked again right before that file changes, because an approval may have come in meanwhile.
export async function chooseThumbnail(video, wish, still = () => null) {
  const stop = () => { const why = lockedWhy(video) ?? still(); if (why) throw new UserError(why, 'wrong_state'); }; stop(); const before = await thumbnailsOf(video); const script = scriptOf(video); const look = looksOf(video);
  const words = wish.words === undefined ? before.words : cleanWords(wish.words); const choice = String(wish.choice ?? before.choice ?? '1'); if (!CHOICES.includes(choice)) throw new UserError('Pick one of the thumbnails, or your own picture.'); const over = wish.over === undefined ? before.over : wish.over === true; const again = words !== before.words; const redraw = again || over !== before.over;
  let { picture, names, ai } = before; const kept = ['png', 'jpg'].map((e) => at(video, `thumbnail-picture.${e}`));
  if (wish.picture) { const m = mediaItem(String(wish.picture)); if (!m || m.kind !== 'picture') throw new UserError('That picture isn\'t on this PC any more. Pick another one, or add it again.', 'no_media'); stop(); for (const f of kept) fs.rmSync(f, { force: true, maxRetries: 3 }); fs.copyFileSync(m.file, m.png ? kept[0] : kept[1]); picture = { id: m.id, name: m.name }; }
  if (redraw) names = await drawThree(script, video.folder, { ...look, words, over, strict: true });
  if (wish.made) { stop(); await keepMade(video.folder, wish.made.data); ai = wish.made.about; } if (wish.made || (redraw && ai !== null)) ai = await drawMade(script, video.folder, { ...look, words, over, strict: true }) ? ai : null; if (choice === 'ai' && ai === null) throw new UserError('There is no picture made for this video yet. Press the button for it first.');
  if (picture && (again || wish.picture || over !== before.over || !before.own)) { const image = await openPicture(kept.find((f) => fs.existsSync(f))); if (image) await save(drawThumbnail('own', { ...look, words, over, picture: image, strict: true }).canvas, at(video, fileOf('own'))); else picture = null; }
  if (choice === 'own' && !picture) throw new UserError('Pick a picture first.'); const doubts = again ? notInVideo(words, script) : before.doubts; const checked = doubts.length > 0 && (wish.checked === undefined ? !again && before.checked : wish.checked === true);
  stop(); writeJsonFile(at(video, NOTE), { choice, words, over, picture, doubts, checked, names, ai }); if (!doubts.length || checked || !over) await use(video.folder, choice); return thumbnailsOf(video);
}
// A new picture for this video, made by the AI. Making it takes a while, so that part runs beside everything
// else, and "store" puts the result in when it is there.
export async function paintThumbnail(video, { store, painter = paint }) {
  const why = lockedWhy(video); if (why) throw new UserError(why, 'wrong_state'); const script = scriptOf(video); const now = await thumbnailsOf(video); const made = await painter(askFor(script, { words: now.words, format: now.format })); return store({ made, choice: 'ai' });
}
