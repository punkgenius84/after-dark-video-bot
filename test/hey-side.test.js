// "Hey AI, put a clock on the left side of my head": the side, the thing by itself, and what never
// happens: the other side without a word, or anything over a face.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { temp } from './helpers.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { understand } from '../utils/ask/understand.js';
import { besideHead, choose, over, placeOne, sideNote, split } from '../utils/ask/place.js';
import { cutOut } from '../utils/ask/cutout.js';
import { thingOf } from '../utils/ask/pictures.js';
import { withoutBars } from '../utils/ask/record.js';
import { goesSmall, smallChart } from '../utils/charts/small.js';
import { ffmpeg } from '../utils/ffmpeg.js';
import { change } from '../utils/ask/list.js';

const W = 1920; const H = 1080; const seenAt = (x, y, w) => [{ t: 1, faces: [{ x, y, w, h: w * 1.35 }], people: [{ x: x - w, y: y - w * 0.4, w: w * 3, h: H - y + w * 0.4 }] }];
test('every way to say a side is heard, and is not looked for', () => {
  for (const [said, side] of [['show a clock on the left side of the wall', 'left'], ['put a clock over the left side of my head', 'left'], ['put a clock on the left side of me', 'left'], ['show a clock to my left', 'left'], ['put a clock on my left side', 'left'], ['a clock next to the right side of my head', 'right'], ['show a clock right of me', 'right'], ['show a clock on my right-hand side', 'right'], ['put a clock above my head', 'top']]) { const w = understand(said); assert.equal(w.side, side, said); assert.equal(w.about, 'clock', said); assert.equal(w.thing, true, said); }
  for (const said of ['show a clock right here', 'show me a clock right now', 'show a clock on the wall behind me', 'put a clock beside me']) { const w = understand(said); assert.equal(w.side, undefined, said); assert.equal(w.about, 'clock', said); }
  for (const said of ['show new york city', 'show a clip of a clock', 'show an old phone ringing', 'show a phone on a table', 'show a crowd on the left']) assert.ok(!understand(said).thing, said); assert.equal(understand('show a left turn sign').side, undefined);
});
test('a clock goes beside the head on the side you said, about as big as your head and never over the face', () => {
  for (const side of ['left', 'right']) for (const [x, y, w] of [[800, 300, 260], [560, 280, 240], [1100, 320, 240], [860, 420, 180], [820, 250, 330]]) { const seen = seenAt(x, y, w); const b = besideHead(seen, { W, H, ratio: 1, side }); const f = seen[0].faces[0]; assert.equal(b.where, side); assert.equal(over(b, f), 0); assert.ok(side === 'left' ? b.x + b.w <= f.x : b.x >= f.x + f.w); assert.ok(b.h < f.h * 1.6 && b.h > f.h * 0.4, `${b.h} beside ${f.h}`); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H); }
  const b = besideHead(seenAt(20, 300, 300), { W, H, ratio: 1, side: 'left' }); assert.notEqual(b.where, 'left'); assert.match(sideNote('left', b.where), /no room on the left/); assert.equal(sideNote('left', 'left'), null); assert.equal(sideNote(null, 'right'), null); assert.equal(besideHead([{ t: 1, faces: [], people: [] }], { W, H, ratio: 1 }), null);
});
test('a box you asked for on the left is never put on the right', () => {
  for (const x of [200, 400, 560, 700, 1000, 1300]) { const seen = seenAt(x, 300, 240); const b = choose(seen, { W, H, kind: 'image', side: 'left' }); if (b) assert.ok(b.x + b.w / 2 < W / 2, `${x}`); else { const s = split(seen, { W, H, side: 'left' }); assert.ok(s.box.x < 100 && s.you.x >= 900); } const r = choose(seen, { W, H, kind: 'image', side: 'right' }); if (r) assert.ok(r.x + r.w / 2 > W / 2, `${x}`); }
});
const clock = (bg, more = () => {}) => { const c = createCanvas(700, 600); const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 700, 600); } more(g); g.fillStyle = '#23272c'; g.beginPath(); g.arc(350, 300, 200, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(350, 300, 176, 0, 7); g.fill(); return c; };
test('a thing on a plain background comes out clean, and a busy photo is left as it is', async () => {
  for (const bg of [null, '#ffffff', '#f3efe6', '#1f6fd0']) { const c = await cutOut(await clock(bg).encode('png')); assert.ok(c, String(bg)); assert.ok(Math.abs(c.w - 404) < 8 && Math.abs(c.h - 404) < 8, `${bg}: ${c.w}x${c.h}`); const g = c.canvas.getContext('2d'); assert.equal(g.getImageData(3, 3, 1, 1).data[3], 0, 'the corner is clear'); assert.equal(g.getImageData(c.w >> 1, c.h >> 1, 1, 1).data[3], 255, 'its white face stays'); }
  const busy = clock('#888888', (g) => { for (let i = 0; i < 300; i += 1) { g.fillStyle = `hsl(${i * 47} 50% 50%)`; g.fillRect((i * 97) % 700, (i * 61) % 600, 90, 60); } }); assert.equal(await cutOut(await busy.encode('png')), null); assert.equal(await cutOut(await createCanvas(400, 400).encode('png')), null); assert.equal(await cutOut(Buffer.from('no picture')), null);
  const at = path.join(temp, 'thing'); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'a.png'), await clock('#ffffff').encode('png')); fs.writeFileSync(path.join(at, 'b.png'), await busy.encode('png')); const a = await thingOf(path.join(at, 'a.png'), at); assert.deepEqual([a.file, a.clean], ['thing.png', true]); assert.ok((await loadImage(path.join(at, 'thing.png'))).width > 300); const b = await thingOf(path.join(at, 'b.png'), at); assert.deepEqual([b.file, b.clean], ['picture.jpg', false]);
});
test('the black bars of a phone picture are found, and a dark room keeps its sides', async () => {
  const make = async (name, filter) => { const to = path.join(temp, name); await ffmpeg(['-v', 'error', '-y', '-f', 'lavfi', '-i', filter, '-t', '3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', to]); return to; };
  const phone = await withoutBars(await make('phone.mp4', 'testsrc=s=404x720:r=10,pad=1280:720:438:0:black'), { w: 1280, h: 720, seconds: 3 }); assert.ok(Math.abs(phone.x - 438) < 8 && Math.abs(phone.w - 404) < 14 && phone.h === 720 && phone.y === 0, JSON.stringify(phone)); assert.ok(phone.x % 2 === 0 && phone.w % 2 === 0);
  assert.equal(await withoutBars(await make('full.mp4', 'testsrc=s=1280x720:r=10'), { w: 1280, h: 720, seconds: 3 }), null); assert.equal(await withoutBars(await make('one.mp4', 'testsrc=s=900x720:r=10,pad=1280:720:380:0:black'), { w: 1280, h: 720, seconds: 3 }), null, 'dark on one side is a room'); assert.equal(await withoutBars(await make('black.mp4', 'color=black:s=1280x720:r=10'), { w: 1280, h: 720, seconds: 3 }), null);
});
test('the side can be changed on the list, and the whole screen gets a clip in place of the cutout', () => {
  const list = { asks: [{ id: 'a1', by: 'typed', state: 'on', text: 'clock', want: { kind: 'clip', about: 'clock', thing: true }, full: null, side: 'left', got: { scene: {} } }] }; assert.equal(change(list, 'a1', { side: 'right' }), null); assert.equal(list.asks[0].side, 'right'); assert.ok(list.asks[0].got); change(list, 'a1', { side: '' }); assert.equal(list.asks[0].side, null); assert.throws(() => change(list, 'a1', { side: 'under' }), /Pick a side/); assert.equal(change(list, 'a1', { mode: 'half' }), null); assert.equal(list.asks[0].size, 'half'); change(list, 'a1', { mode: 'small' }); assert.equal(list.asks[0].size, 'small'); assert.ok(change(list, 'a1', { mode: 'full' })); assert.equal(list.asks[0].got, null); assert.equal(list.asks[0].size, null); assert.throws(() => change(list, 'a1', { mode: 'huge' }), /how it shows/);
});

test('half and small do what they say, and a small price chart shows the real price', async () => {
  const at = Date.UTC(2026, 10, 13); const points = Array.from({ length: 46 }, (_, i) => ({ at: at + i * 864e5, value: 91000 + i * 100 })); const scene = { kind: 'chart', chart: { type: 'price' }, data: { series: [{ name: 'Bitcoin', short: 'BTC', points }], growth: false, credit: 'Data: test', mark: points.at(-1) } }; const seen = seenAt(900, 300, 240); const o = { W, H, shown: { x: 0, y: 0, w: W, h: H }, captions: true, strips: undefined };
  const half = placeOne({ from: 0, to: 2, scene, ask: { size: 'half', side: 'left' } }, seen, o); assert.ok(half.you && half.box.x < 100 && half.where === 'left'); const small = placeOne({ from: 0, to: 2, scene, ask: { size: 'small', side: 'left' } }, seen, o); assert.ok(!small.you && small.box.w <= 640 && small.where === 'left'); assert.equal(over(small.box, seen[0].faces[0]), 0);
  assert.ok(goesSmall(scene, small.box)); assert.ok(!goesSmall(scene, half.box)); const said = []; const c = createCanvas(600, 420); const g = c.getContext('2d'); const real = g.fillText.bind(g); g.fillText = (t, ...rest) => { said.push(t); real(t, ...rest); }; smallChart({ scene, time: { start: 0, end: 5, sentences: [] }, theme: { bg: '#101418', text: '#ffffff', muted: '#aaaaaa', accent: '#ffb020', panel: '#101418', line: '#333333' }, box: { x: 10, y: 10, w: 560, h: 390 } }).draw(g, 3); for (const t of ['Bitcoin, Dec 28', '$95,500', '+4.9%', 'Nov 13', 'Data: test']) assert.ok(said.includes(t), `${t} in ${said.join(' | ')}`);
});
