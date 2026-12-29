import './helpers.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { paths } from '../utils/config.js';
import { ffmpeg, probe } from '../utils/ffmpeg.js';
import { addMediaFile } from '../utils/media.js';
import { checkReact, keepMain, layout, mergeReact, mineFile } from '../utils/react.js';

fs.mkdirSync(paths.data, { recursive: true }); const at = (n) => path.join(paths.data, n);
// The video gets lighter every second, so a picture of it tells which second it is. You are green.
const made = async (name, vf, seconds, size, tone) => { const f = at(name); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${size}:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=${tone}:sample_rate=48000:duration=${seconds}`, '-vf', vf, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f]); return f; };
const lum = (s) => 40 + 20 * s; let main; let folder;
async function setUp(size = '640x360', seconds = 8) {
  main = await addMediaFile(await made(`main-${size}.mp4`, "geq=lum='40+20*floor(T)':cb=128:cr=128", seconds, size, 440)); folder = fs.mkdtempSync(at('react-')); fs.mkdirSync(path.join(folder, 'recording')); fs.copyFileSync(await made('me.mp4', "geq=lum='120':cb=60:cr=60", 12, '640x360', 880), mineFile(folder)); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '12', '-c:a', 'pcm_s16le', path.join(folder, 'recording', 'voice.wav')]); return keepMain(main.id, folder);
}
async function look(file, t) { const shot = `${file}.png`; await ffmpeg(['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-update', '1', shot]); const p = await loadImage(shot); const c = createCanvas(p.width, p.height); const g = c.getContext('2d'); g.drawImage(p, 0, 0); return (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3); }
const gray = ([r, g, b]) => Math.abs(r - g) < 14 && Math.abs(g - b) < 14; const green = ([r, g, b]) => g > r + 60 && g > b + 60; const second = ([r]) => Math.round(((r / 255 * 219 + 16) - 40) / 20);
const go = (about, seconds) => mergeReact(folder, about, { seconds, voice: path.join(folder, 'recording', 'voice.wav') });

test('the video stops where you stopped it, you are where you put yourself, and not a frame is lost', async () => {
  const about = { format: 'wide', main: await setUp(), me: { w: 640, h: 360 }, sound: 'on', ...checkReact({ sound: 'on', spots: [{ at: 0, x: 0, y: 0, shape: 'circle' }, { at: 6, x: 1, y: 1 }, { at: 8, mode: 'beside' }, { at: 9, mode: 'me' }, { at: 10, mode: 'off' }], plays: [{ t: 1, at: 0, on: true }, { t: 3.5, at: 2.5, on: false }, { t: 5, at: 2.5, on: true }] }, { format: 'wide' }) };
  const { file, sound, pieces } = await go(about, 12); assert.equal(sound, true); assert.ok(pieces >= 7); const info = await probe(file); const v = info.streams.find((s) => s.codec_type === 'video'); assert.deepEqual([v.width, v.height, Number(v.nb_frames)], [1920, 1080, 360]); assert.ok(Math.abs(Number(v.duration) - 12) < 0.01, v.duration); assert.ok(!fs.existsSync(path.join(folder, 'recording', 'work')));
  const center = async (t) => { const p = await look(file, t); return p(960, 540); };
  // 0 to 1 it waits, 1 to 3.5 it plays, then it is held, and from 5 it goes on.
  for (const [t, s] of [[0.5, 0], [1.5, 0], [2.5, 1], [3.4, 2], [4.5, 2], [5.3, 2], [5.8, 3], [7.8, 5]]) { const c = await center(t); assert.ok(gray(c), `${t}: ${c}`); assert.equal(second(c), s, `at ${t} it shows second ${second(c)} and not ${s}`); }
  const first = await look(file, 2); const circle = layout.place('wide', about.main, about.me, about.spots[0]).me; assert.ok(green(first(circle.x + circle.w / 2, circle.y + circle.h / 2))); assert.ok(!green(first(circle.x + 4, circle.y + 4)), 'the corner of the circle shows the video'); assert.ok(!green(first(1800, 1000)));
  const moved = await look(file, 7); assert.ok(green(moved(1700, 960)) && !green(moved(circle.x + circle.w / 2, circle.y + circle.h / 2)));
  const next = await look(file, 8.5); const p = layout.place('wide', about.main, about.me, about.spots[2]); assert.ok(green(next(p.me.x + p.me.w / 2, 540)) && gray(next(p.main.x + p.main.w - 20, 540)) && gray(next(p.main.x + 20, 540))); assert.ok(green((await look(file, 9.5))(300, 300))); assert.ok(gray((await look(file, 11.5))(1700, 960)));
});
test('its sound stops with the picture, and Off means off', async () => {
  const about = { format: 'short', main: await setUp(), me: { w: 640, h: 360 }, ...checkReact({ sound: 'on', spots: [{ at: 0, mode: 'beside' }], plays: [{ t: 2, at: 0, on: true }, { t: 4, at: 2, on: false }] }, { format: 'short' }) }; const { file } = await go(about, 6);
  const loud = async (a, d) => { const { stderr } = await ffmpeg(['-ss', String(a), '-t', String(d), '-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-']); return Number(/max_volume: (-?[\d.]+)/.exec(stderr)?.[1] ?? -99); };
  assert.ok(await loud(0.3, 1.4) < -55); assert.ok(await loud(2.5, 1.2) > -25); assert.ok(await loud(4.3, 1.4) < -55); const top = await look(file, 3); assert.ok(gray(top(540, 200)) && green(top(540, 1700)), 'the video is on top and you are under it');
  const off = await go({ ...about, sound: 'off' }, 6); assert.equal(off.sound, false); assert.ok(!(await probe(off.file)).streams.some((s) => s.codec_type === 'audio'));
});
test('a video that ends before you do holds its last picture', async () => { const about = { format: 'wide', main: await setUp('640x360', 3), me: { w: 640, h: 360 }, ...checkReact({ spots: [{ mode: 'off' }] }, { format: 'wide' }) }; const { file } = await go(about, 9); assert.equal(second((await look(file, 8.5))(960, 540)), 2); assert.equal(Number((await probe(file)).streams[0].nb_frames), 270); });
test('an upright video in a wide frame is whole, with something soft beside it', async () => { const about = { format: 'wide', main: await setUp('360x640', 5), me: { w: 640, h: 360 }, ...checkReact({ spots: [{ x: 0, y: 0.5 }] }, { format: 'wide' }) }; const { file } = await go(about, 4); const p = await look(file, 2.5); assert.equal(second(p(960, 20)), 2); assert.ok(gray(p(1800, 540))); assert.ok(p(1800, 540)[0] < p(960, 20)[0], 'the sides are darker'); });
test('what can\'t work is refused in plain words', () => {
  assert.throws(() => checkReact(null, { format: 'wide' }), /Pick the video/); assert.throws(() => checkReact({ spots: Array(41).fill({}) }, { format: 'wide' }), /more than 40 moves/); assert.throws(() => checkReact({ plays: Array(601).fill({}) }, { format: 'wide' }), /too many times/); for (const url of ['javascript:alert(1)', 'mine', 'my own video', '']) assert.deepEqual(checkReact({ credit: { url } }, { format: 'wide' }).credit, { name: '', url: '' }, 'no credit is never a stop'); assert.deepEqual(checkReact({}, { format: 'wide' }).credit, { name: '', url: '' }); assert.equal(checkReact({ credit: { url: 'example.com/v' } }, { format: 'wide' }).credit.url, 'https://example.com/v'); assert.throws(() => keepMain('../../x', at('x')), /isn't on this PC/);
  assert.equal(checkReact({ credit: { name: '<b>A\u0000 name</b>\nx', url: 'https://example.com/a' } }, { format: 'wide' }).credit.name, 'b A name /b x');
});
