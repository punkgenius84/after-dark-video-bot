import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo, carryOn } from '../pipeline.js';
import { FaceMaker } from '../utils/faces.js';
import { paths } from '../utils/config.js';
import { themeFor } from '../utils/draw.js';
import { ffmpeg, probe, verifyVideo } from '../utils/ffmpeg.js';
import { addMediaFile, exifTurn, kindOf, library, listMedia, LIMITS, mediaItem, receive, removeMedia, shownName, tidyMedia } from '../utils/media.js';
import { checkPlan, mixSounds, overLength, placeMedia, planFromFlags, spreadOver, wordsToScript } from '../utils/media-plan.js';
import { VideoPainter } from '../utils/scenes.js';
import { parseScript } from '../utils/script-file.js';
import { buildTimeline } from '../utils/timeline.js';
import { RATE } from '../utils/tts.js';
import { writeWav } from '../utils/wav.js';

const at = (name) => path.join(temp, name); const RED = [220, 30, 30]; const BLUE = [30, 30, 220]; const GREEN = [30, 200, 30];
const near = (got, want, by = 45) => got.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= by); const same = (got, want, why) => assert.ok(near([...got], want), `${why}: got ${[...got].slice(0, 3)}, wanted ${want}`);
const rgb = ([r, g, b]) => `rgb(${r},${g},${b})`; const hex = (c) => `0x${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
// Top half red, bottom half blue, with a green left edge, so every turn and flip shows.
async function photo(name, w, h, kind = 'jpeg') { const c = createCanvas(w, h); const g = c.getContext('2d'); g.fillStyle = rgb(RED); g.fillRect(0, 0, w, h / 2); g.fillStyle = rgb(BLUE); g.fillRect(0, h / 2, w, h / 2); g.fillStyle = rgb(GREEN); g.fillRect(0, 0, w / 8, h); fs.writeFileSync(at(name), await c.encode(kind)); return at(name); }
async function film(name, seconds, { source = 'testsrc=s=640x360:r=30', hum = null, more = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p'] } = {}) { await ffmpeg(['-f', 'lavfi', '-i', source, ...(hum ? ['-f', 'lavfi', '-i', `sine=f=${hum}:r=48000`] : []), '-t', String(seconds), ...more, ...(hum ? ['-c:a', 'aac'] : []), at(name)]); return at(name); }
// First red, then green, then blue, a second each.
const traffic = async (name, hum) => { await ffmpeg([...[RED, GREEN, BLUE].flatMap((c) => ['-f', 'lavfi', '-i', `color=${hex(c)}:s=640x360:r=30:d=1`]), ...(hum ? ['-f', 'lavfi', '-i', `sine=f=${hum}:r=48000:d=3`] : []), '-filter_complex', '[0][1][2]concat=n=3[v]', '-map', '[v]', ...(hum ? ['-map', '3:a', '-c:a', 'aac'] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', at(name)]); return addMediaFile(at(name)); };
const pixel = async (file) => { const im = await loadImage(file); const c = createCanvas(im.width, im.height).getContext('2d'); c.drawImage(im, 0, 0); return (x, y) => c.getImageData(Math.floor(x * (im.width - 1)), Math.floor(y * (im.height - 1)), 1, 1).data; };
const frame = async (video, t) => { const f = at(`shot-${Math.random()}.png`); await ffmpeg(['-ss', String(t), '-i', video, '-frames:v', '1', f]); return pixel(f); };
const base = { speakWith: tone, fetchImpl: pages({}), readOptions: open }; const scriptFile = at('small.md'); fs.writeFileSync(scriptFile, SMALL);
// The painter alone, so most tests don't need a whole render.
async function painted(script, plan, format = 'wide') { const placed = placeMedia(script, checkPlan(plan), { format }); const timeline = await buildTimeline(placed, tone); const painter = await new VideoPainter({ script: placed, timeline, theme: themeFor({ theme: 'ink' }), format, captions: false }).prepare(); return { timeline, close: () => painter.close(), look: async (t) => { await painter.seek(t); painter.draw(t); return (x, y) => painter.ctx.getImageData(Math.floor(x * (painter.W - 1)), Math.floor(y * (painter.H - 1)), 1, 1).data; } }; }

// A HEIC file built the way an iPhone builds one: a grid of HEVC tiles, a crop and a turn.
async function heic(name, { cols, rows, w, h, irot = 0 }) {
  const T = 128; const u8 = (...v) => Buffer.from(v); const u16 = (...v) => Buffer.concat(v.map((x) => { const b = Buffer.alloc(2); b.writeUInt16BE(x); return b; })); const u32 = (...v) => Buffer.concat(v.map((x) => { const b = Buffer.alloc(4); b.writeUInt32BE(x); return b; })); const box = (type, ...parts) => { const body = Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p))); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); }; const full = (v = 0) => u32(v << 24);
  const colors = [RED, BLUE, GREEN, [230, 230, 230], [20, 20, 20], [220, 200, 30]]; const tiles = []; let sets;
  for (let i = 0; i < cols * rows; i += 1) { const f = at(`tile${i}.hevc`); await ffmpeg(['-f', 'lavfi', '-i', `color=${hex(colors[i])}:s=${T}x${T}`, '-frames:v', '1', '-c:v', 'libx265', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=none:info=0', '-f', 'hevc', f]); const nals = fs.readFileSync(f).toString('latin1').split(/\0\0\0?\x01/).slice(1).map((s) => Buffer.from(s, 'latin1')); const type = (n) => (n[0] >> 1) & 63; sets ??= nals.filter((n) => type(n) >= 32 && type(n) <= 34); tiles.push(Buffer.concat(nals.filter((n) => type(n) < 32).flatMap((n) => [u32(n.length), n]))); }
  const n = tiles.length; const hvcC = box('hvcC', Buffer.alloc(21), u8(3, sets.length), ...sets.flatMap((s) => [u8((s[0] >> 1) & 63), u16(1, s.length), s])); const infe = (id, type) => box('infe', full(2), u16(id, 0), type, u8(0)); const grid = Buffer.concat([u8(0, 0, rows - 1, cols - 1), u16(w, h)]);
  const build = (start) => { let p = start; const locs = tiles.map((t, i) => { const l = Buffer.concat([u16(i + 1, 0, 0, 1), u32(p, t.length)]); p += t.length; return l; });
    return Buffer.concat([box('ftyp', 'heic', u32(0), 'mif1heic'), box('meta', full(), box('hdlr', full(), u32(0), 'pict', Buffer.alloc(13)), box('pitm', full(), u16(99)), box('iinf', full(), u16(n + 1), ...tiles.map((_, i) => infe(i + 1, 'hvc1')), infe(99, 'grid')), box('iref', full(), box('dimg', u16(99, n, ...tiles.map((_, i) => i + 1)))),
      box('iprp', box('ipco', hvcC, box('ispe', full(), u32(T, T)), box('ispe', full(), u32(w, h)), box('irot', u8(irot))), box('ipma', full(), u32(n + 1), ...tiles.map((_, i) => Buffer.concat([u16(i + 1), u8(2, 0x81, 2)])), u16(99), u8(2, 3, 0x84))), box('idat', grid), box('iloc', full(1), u16(0x4400), u16(n + 1), ...locs.map((l) => l), u16(99, 1, 0, 1), u32(0, grid.length)))]); };
  // iloc version 1 has a "how" field, which the tiles leave at 0.
  const fix = (start) => build(start); const size = fix(0).length; fs.writeFileSync(at(name), Buffer.concat([fix(size + 8), box('mdat', ...tiles)])); return at(name);
}

test('pictures of every kind come in, upright, under a name that we make', async () => {
  const seen = await addMediaFile(await photo('a.jpg', 800, 600)); assert.deepEqual([seen.kind, seen.w, seen.h, seen.name], ['picture', 800, 600, 'a.jpg']); assert.match(path.relative(library(), seen.file), /^[a-f0-9]{16}[\\/]picture\.jpg$/);
  await photo('a.png', 400, 300, 'png'); await photo('a.webp', 400, 300, 'webp'); for (const f of ['a.png', 'a.webp']) { const p = await pixel((await addMediaFile(at(f))).file); same(p(0.5, 0.2), RED, f); same(p(0.5, 0.8), BLUE, f); }
  await ffmpeg(['-f', 'lavfi', '-i', `color=${hex(RED)}:s=200x100:r=5:d=1`, at('a.gif')]); const gif = await addMediaFile(at('a.gif')); same((await pixel(gif.file))(0.5, 0.5), RED, 'gif'); assert.match(gif.note, /first picture/);
  // A see-through logo stays see-through.
  const c = createCanvas(100, 100); c.getContext('2d').fillRect(0, 0, 50, 100); fs.writeFileSync(at('logo.png'), await c.encode('png')); const logo = await addMediaFile(at('logo.png')); assert.equal((await pixel(logo.file))(0.9, 0.5)[3], 0); assert.match(logo.file, /png$/);
  assert.equal((await addMediaFile(at('a.jpg'))).id, seen.id, 'the same file twice is one file'); assert.deepEqual(fs.readdirSync(library()).filter((f) => f.startsWith('new-')), []); assert.ok(!fs.readdirSync(path.dirname(seen.file)).includes('original'));
});
test('a photo is turned the way the phone held it, for all 8 ways', async () => {
  const jpg = fs.readFileSync(await photo('up.jpg', 320, 200)); const where = { 1: [0.5, 0.2, RED], 2: [0.5, 0.2, RED], 3: [0.5, 0.8, RED], 4: [0.5, 0.8, RED], 5: [0.2, 0.5, RED], 6: [0.8, 0.5, RED], 7: [0.8, 0.5, RED], 8: [0.2, 0.5, RED] }; const green = { 1: [0.02, 0.5], 2: [0.98, 0.5], 3: [0.98, 0.5], 4: [0.02, 0.5], 5: [0.5, 0.02], 6: [0.5, 0.02], 7: [0.5, 0.98], 8: [0.5, 0.98] };
  for (let turn = 1; turn <= 8; turn += 1) {
    const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0', 'latin1'), Buffer.from([turn, 0, 0, 0, 0, 0, 0])]); const head = Buffer.alloc(4); head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(exif.length + 2, 2); const file = at(`turn${turn}.jpg`); fs.writeFileSync(file, Buffer.concat([jpg.subarray(0, 2), head, exif, jpg.subarray(2)])); assert.equal(exifTurn(fs.readFileSync(file)), turn);
    const m = await addMediaFile(file); assert.deepEqual([m.w, m.h], turn > 4 ? [200, 320] : [320, 200]); const p = await pixel(m.file); const [x, y, color] = where[turn]; same(p(x, y), color, `way ${turn}`); same(p(...green[turn]), GREEN, `way ${turn}, the edge`);
  }
});
test('an iPhone photo is put together from its tiles, cropped and turned', async () => {
  const m = await addMediaFile(await heic('phone.heic', { cols: 3, rows: 2, w: 370, h: 250 })); assert.deepEqual([m.kind, m.w, m.h], ['picture', 370, 250]); const p = await pixel(m.file); same(p(0.1, 0.1), RED, 'first tile'); same(p(0.5, 0.1), BLUE, 'second'); same(p(0.9, 0.1), GREEN, 'third'); same(p(0.9, 0.9), [220, 200, 30], 'last');
  const t = await addMediaFile(await heic('turned.heic', { cols: 3, rows: 2, w: 370, h: 250, irot: 3 })); assert.deepEqual([t.w, t.h], [250, 370]); const q = await pixel(t.file); same(q(0.9, 0.1), RED, 'turned right'); same(q(0.1, 0.9), [220, 200, 30], 'turned right, last');
  const broken = fs.readFileSync(at('phone.heic')).subarray(0, 700); fs.writeFileSync(at('cut.heic'), broken); await assert.rejects(addMediaFile(at('cut.heic')), /Most Compatible/);
});
test('phone videos come in upright as H.264, and good ones are only repacked', async () => {
  await film('hevc.mov', 1, { source: `color=${hex(RED)}:s=640x360:r=30,drawbox=y=180:h=180:c=${hex(BLUE)}:t=fill`, hum: 300, more: ['-c:v', 'libx265', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=none'] });
  for (const [turn, size, x, y] of [[-90, [360, 640], 0.8, 0.5], [90, [360, 640], 0.2, 0.5], [180, [640, 360], 0.5, 0.8]]) {
    await ffmpeg(['-display_rotation', String(turn), '-i', at('hevc.mov'), '-c', 'copy', '-metadata', 'location=+29.1-082.1/', at(`phone${turn}.mov`)]); const m = await addMediaFile(at(`phone${turn}.mov`)); assert.deepEqual([m.kind, m.w, m.h, m.sound], ['video', ...size, true]); same((await frame(m.file, 0.5))(x, y), RED, `turned ${turn}`);
    const info = await probe(m.file); const v = info.streams.find((s) => s.codec_type === 'video'); assert.equal(v.codec_name, 'h264'); assert.ok(!v.side_data_list?.some((s) => s.rotation), 'not turned twice'); assert.ok(!JSON.stringify(info).includes('082.1'), 'where it was filmed stays out');
  }
  await film('web.webm', 1, { more: ['-c:v', 'libvpx-vp9'] }); assert.equal((await probe((await addMediaFile(at('web.webm'))).file)).streams[0].codec_name, 'h264');
  await film('hdr.mov', 1, { more: ['-c:v', 'libx265', '-pix_fmt', 'yuv420p10le', '-color_trc', 'arib-std-b67', '-color_primaries', 'bt2020', '-colorspace', 'bt2020nc', '-x265-params', 'log-level=none'] }); assert.equal((await probe((await addMediaFile(at('hdr.mov'))).file)).streams[0].pix_fmt, 'yuv420p');
});
test('files that aren\'t what they say, or point somewhere else, are refused', async () => {
  const bad = async (name, bytes, why) => { fs.writeFileSync(at(name), bytes); await assert.rejects(addMediaFile(at(name)), (e) => { assert.equal(e.name, 'UserError'); assert.match(e.message, why); return true; }); };
  await bad('list.mp4', '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n', /points at other files/); await bad('list2.mov', 'ffconcat version 1.0\nfile /etc/passwd\n', /points at other files/); await bad('x.jpg', '<svg xmlns="http://www.w3.org/2000/svg"><image href="http://127.0.0.1/"/></svg>', /points at other files/); await bad('dash.webm', '<?xml version="1.0"?><MPD></MPD>', /points at other files/);
  await bad('text.png', 'hello there', /isn't a picture or video/); await bad('empty.jpg', '', /empty/); await bad('half.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400)]), /can't be read/); await bad('half.mp4', fs.readFileSync(await film('whole.mp4', 1)).subarray(0, 3000), /can't be read/);
  await film('sound.mp4', 1, { more: ['-vn'], hum: 200 }); await bad('sound.mp4', fs.readFileSync(at('sound.mp4')), /only sound/); assert.throws(() => kindOf(Buffer.from('\0\0\0\x1cftypavif\0\0\0\0mif1avif', 'latin1')), /AVIF/);
  assert.deepEqual(fs.readdirSync(library()).filter((f) => f.startsWith('new-')), [], 'nothing is left behind');
});
test('too big is refused, by what it says and by what arrives', async () => {
  const jpg = Buffer.concat([fs.readFileSync(at('a.jpg')), Buffer.alloc(5000)]); const limits = { picture: 3000, video: 1e6 }; await assert.rejects(receive(Readable.from([jpg]), { name: 'a', limits }), /picture is over/); await assert.rejects(receive(Readable.from([Buffer.from('hi')]), { name: 'a', length: LIMITS.video + 1 }), /can be 2\.1 GB at most/); assert.deepEqual([LIMITS.picture, LIMITS.video], [62914560, 2147483648]);
});
test('odd names are only ever text', async () => {
  assert.equal(shownName('..\\..\\Windows\\evil<img src=x>.jpg'), 'evil<img src=x>.jpg'); assert.equal(shownName('../../etc/passwd'), 'passwd'); assert.equal(shownName('a\u202Egpj.exe\n\0'), 'a gpj.exe'); assert.equal(shownName(''), 'No name'); assert.equal(shownName('x'.repeat(500)).length, 100);
  for (const id of ['..', '../agent.db', 'plans', '', undefined, 'A'.repeat(16)]) assert.equal(mediaItem(id), null); assert.throws(() => removeMedia('../..'), /gone already/);
  fs.mkdirSync(path.join(library(), 'new-999999999-abc')); fs.mkdirSync(path.join(library(), `new-${process.pid}-abc`)); tidyMedia(); assert.ok(!fs.existsSync(path.join(library(), 'new-999999999-abc'))); assert.ok(fs.existsSync(path.join(library(), `new-${process.pid}-abc`)), 'one that is still arriving stays'); fs.rmSync(path.join(library(), `new-${process.pid}-abc`), { recursive: true });
});

test('a picture fills the frame, or shows whole with blurred or plain sides', async () => {
  const tall = await addMediaFile(await photo('tall.jpg', 300, 600)); const script = parseScript(SMALL); const view = async (more, format) => { const p = await painted(script, { items: [{ id: tall.id, scene: 0, ...more }] }, format); const look = await p.look(1.6); return look; };
  const whole = await view({ fit: 'whole', sides: 'theme' }); same(whole(0.5, 0.25), RED, 'the middle'); same(whole(0.03, 0.3), [16, 21, 29], 'plain sides show the look\'s own color'); const blur = await view({ fit: 'whole' }); const side = blur(0.7, 0.2); assert.ok(side[0] > 60 && side[0] < 190 && side[2] < 80, `a darker copy at the sides: ${side}`); same(blur(0.5, 0.25), RED, 'the middle, blurred sides');
  const fill = await view({ fit: 'fill' }); same(fill(0.97, 0.2), RED, 'filled to the edge'); const unsaid = await view({}); assert.ok(!near([...unsaid(0.97, 0.2)], RED), 'a tall photo in a wide frame shows whole by itself'); same((await view({}, 'short'))(0.9, 0.2), RED, 'and fills a tall frame');
});
test('a video starts and ends where you say, then holds its last frame or starts over', async () => {
  const m = await traffic('traffic.mp4'); const script = parseScript(SMALL); const run = async (more) => { const p = await painted(script, { items: [{ id: m.id, scene: 1, start: 1.1, end: 2.6, ...more }] }); const s = p.timeline.scenes[1]; const out = []; for (const t of [0.6, 1.2, 1.9, 2.8]) out.push([...(await p.look(s.start + t))(0.5, 0.1)]); p.close(); return { out, long: s.end - s.start }; };
  const hold = await run({}); assert.ok(hold.long > 3, 'the words take longer than the piece'); same(hold.out[0], GREEN, 'starts at 1.1'); same(hold.out[1], BLUE, 'goes on'); same(hold.out[2], BLUE, 'holds'); same(hold.out[3], BLUE, 'still holds');
  const loop = await run({ short: 'loop' }); same(loop.out[1], BLUE, 'to its end'); same(loop.out[2], GREEN, 'starts over at 1.1, not at red'); same(loop.out[3], BLUE, 'and again');
  assert.throws(() => checkPlan({ items: [{ id: m.id, scene: 0, start: 2, end: 2.1 }] }), /half a second/); assert.throws(() => checkPlan({ items: [{ id: m.id, scene: 0, start: -1 }] }), /like 0:05/); assert.throws(() => checkPlan({ items: [{ id: m.id, scene: 0, sound: 'loud' }] }), /must be one of/); assert.throws(() => checkPlan({ items: [{ id: '0'.repeat(16), scene: 0 }] }), /isn't on this PC/); assert.throws(() => checkPlan({ items: [{ id: m.id, scene: 0 }, { id: m.id, scene: 0 }] }), /Two files/);
  const tail = await painted(script, { items: [{ id: m.id, scene: 0, start: 2.45, end: 99 }] }); same((await tail.look(1.4))(0.5, 0.1), BLUE, 'the very end still gives a frame'); tail.close();
});
test('files without a scene are spread in order, around the ones you placed', () => {
  const scenes = Array.from({ length: 6 }, (_, i) => ({ kind: i === 2 ? 'image' : 'statement', face: i === 0 })); const go = (...at_) => { const { items, unused } = spreadOver(scenes, at_.map((scene, n) => ({ n, scene }))); return [items.map((p) => `${p.n}@${p.scene}`).join(' '), unused.length]; };
  assert.deepEqual(go(null, null), ['0@3 1@5', 0]); assert.deepEqual(go(null, null, null, null), ['0@1 1@3 2@4 3@5', 0]); assert.deepEqual(go(null, 1), ['1@1 0@4', 0]); assert.equal(go(...Array(6).fill(null))[0], '0@0 1@1 2@2 3@3 4@4 5@5'); assert.equal(go(...Array(8).fill(null))[1], 2);
  assert.throws(() => placeMedia({ scenes: scenes.slice(0, 2) }, { items: [{ id: listMedia()[0].id, scene: 4 }] }, { format: 'wide' }), /has 2 scenes now/);
});
const level = async (file, hz) => { const { stderr } = await ffmpeg(['-i', file, '-af', `bandpass=f=${hz}:width_type=h:w=60,bandpass=f=${hz}:width_type=h:w=60,volumedetect`, '-f', 'null', '-']); return Number(/mean_volume: (-?[\d.]+|-inf)/.exec(stderr)[1]); };
test('a video\'s own sound is off, low under the voice, or on', async () => {
  const m = await traffic('loud.mp4', 1500); const script = parseScript(SMALL); const got = {};
  for (const sound of ['off', 'low', 'on']) { const placed = placeMedia(script, checkPlan({ items: [{ id: m.id, scene: 0, sound }] }), { format: 'wide' }); const timeline = await buildTimeline(placed, tone); const wav = at(`${sound}.wav`); writeWav(wav, timeline.audio, RATE); const n = await mixSounds(placed, timeline, wav); assert.equal(n, sound === 'off' ? 0 : 1); got[sound] = [await level(wav, 1500), await level(wav, 220)]; assert.ok(Math.abs(Number((await probe(wav)).format.duration) - timeline.seconds) < 0.05); }
  assert.ok(got.off[0] < -60, `off: ${got.off}`); assert.ok(got.on[0] - got.low[0] > 13 && got.on[0] - got.low[0] < 19, `on is 16 louder than low: ${got.on} ${got.low}`); assert.ok(got.low[1] - got.low[0] > 15, 'low stays well under the voice'); for (const s of ['low', 'on']) assert.ok(Math.abs(got[s][1] - got.off[1]) < 1, 'the voice stays as it was');
});

test('a whole video with your files: they show, are heard, and the plan is kept beside it', async () => {
  const pic = await addMediaFile(await photo('wide.jpg', 1600, 900)); const m = await traffic('kept.mp4', 1500); const media = { items: [{ id: pic.id, scene: 0 }, { id: m.id, scene: 1, sound: 'on', short: 'loop' }] }; const db = new Database(); const before = fs.readFileSync(scriptFile, 'utf8');
  const v = await makeVideo({ ...base, db, scriptFile, media }); assert.equal(v.status, 'draft'); assert.equal(v.details.files, '2 of your files'); assert.equal(fs.readFileSync(scriptFile, 'utf8'), before); assert.equal(fs.readFileSync(path.join(v.folder, 'script.md'), 'utf8'), SMALL); const mp4 = path.join(v.folder, 'video.mp4');
  same((await frame(mp4, 1.8))(0.6, 0.2), RED, 'the picture'); const { scenes } = JSON.parse(fs.readFileSync(path.join(v.folder, 'wave.json'))); const clip = async (t) => (await frame(mp4, scenes[1] + t))(0.98, 0.3); same(await clip(0.7), RED, 'the clip'); same(await clip(1.5), GREEN, 'goes on'); same(await clip(3.5), RED, 'and starts over'); assert.ok(await level(mp4, 1500) > -45); assert.match(fs.readFileSync(path.join(v.folder, 'captions.srt'), 'utf8'), /second lock/);
  // Deleted from the list, the video's own copy still makes the same picture again.
  removeMedia(pic.id); removeMedia(m.id); const again = await planFromFlags({ media: [path.join(v.folder, 'media.json')] }); assert.equal(again.media.items.length, 2); const placed = placeMedia(parseScript(SMALL), again.media, { format: 'wide', root: again.mediaRoot }); assert.ok(placed.scenes[0].imageFile.startsWith(v.folder)); db.close();
});
test('a run that waits for a paid face carries on with the same files', async () => {
  const pic = await addMediaFile(await photo('face.jpg', 1600, 900)); const db = new Database(); let asked = 0; process.env.HEYGEN_API_KEY = 'x'; process.env.HEYGEN_AVATAR_ID = 'y';
  try {
    const faceMaker = new FaceMaker(); faceMaker.make = async ({ script, allowed }) => { asked += 1; assert.equal(script.scenes[0].kind, 'image'); if (!allowed) throw Object.assign(new Error('price'), { code: 'needs_spending', quote: { dollars: 1, seconds: 3 } }); return {}; };
    const v = await makeVideo({ ...base, db, scriptFile, media: { items: [{ id: pic.id, scene: 0 }] }, face: 'heygen', faceMaker }); assert.equal(v.status, 'waiting'); removeMedia(pic.id); const done = await carryOn({ db, id: v.id, dollars: 1, speakWith: tone, faceMaker }); assert.equal(done.status, 'draft'); assert.equal(asked, 2); same((await frame(path.join(v.folder, 'video.mp4'), 1.8))(0.6, 0.2), RED, 'the picture');
  } finally { process.env.HEYGEN_API_KEY = ''; process.env.HEYGEN_AVATAR_ID = ''; db.close(); }
});

test('plain words become a script, and a blank line is a pause', async () => {
  const s = wordsToScript('One here.\nSame breath.\n\nTwo here.\n\n\n\nThree.', 'T'); assert.deepEqual(s.scenes.map((x) => [x.narration, x.pause]), [['One here. Same breath.', 1], ['Two here.', 3], ['Three.', undefined]]); const t = (await buildTimeline(s, tone)).scenes.map((x) => x.sentences); assert.ok(Math.abs(t[1][0].start - t[0].at(-1).end - 1) < 0.01); assert.ok(Math.abs(t[2][0].start - t[1][0].end - 3) < 0.01);
  assert.throws(() => wordsToScript('Hi.', ''), /title/); assert.throws(() => wordsToScript(' \n ', 'T'), /Type the words/);
  const over = { seconds: 10, voiceLonger: 'freeze', videoLonger: 'play' }; assert.deepEqual(overLength(12, over), { seconds: 12, slow: 1 }); assert.deepEqual(overLength(12, { ...over, voiceLonger: 'slow' }), { seconds: 12, slow: 1.2 }); assert.equal(overLength(30, { ...over, voiceLonger: 'slow' }).slow, 4 / 3); assert.equal(overLength(6, over).seconds, 10); assert.equal(overLength(6, { ...over, videoLonger: 'voice' }).seconds, 6);
});
test('your voice over a video: the whole video is the picture, longer or shorter than the voice', async () => {
  const m = await traffic('over.mp4', 1500); const db = new Database(); const go = (words, more) => makeVideo({ ...base, db, sound: { captions: 'look' }, media: { over: { id: m.id, words, title: 'My trip', ...more } } });
  const long = await go('This is a good deal longer than the video.\n\nAnd it goes on after it.', { voiceLonger: 'slow', captions: false, sound: 'low' }); assert.ok(long.details.seconds > 4.5); const a = path.join(long.folder, 'video.mp4'); same((await frame(a, 0))(0.5, 0.5), RED, 'from the first frame, no fade'); same((await frame(a, 1.15))(0.5, 0.999), RED, 'slowed down, and no bar at the bottom'); same((await frame(a, 1.6))(0.5, 0.5), GREEN, 'the second color comes later'); same((await frame(a, long.details.seconds - 0.2))(0.5, 0.5), BLUE, 'then the last frame holds'); assert.ok(await level(a, 1500) > -60); assert.equal(long.title, 'My trip'); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(long.folder, 'youtube.json'))).chapters, []);
  const short = await go('Look.', { captions: true }); assert.ok(Math.abs(short.details.seconds - 3) < 0.05, 'it plays to its end'); const b = path.join(short.folder, 'video.mp4'); const caption = await frame(b, 0.6); assert.ok(!near([...caption(0.5, 948 / 1080 - 0.032)], RED), 'a caption is on it'); same((await frame(b, 2.7))(0.5, 948 / 1080), BLUE, 'and gone again');
  const cut = await go('Look.', { videoLonger: 'voice' }); assert.ok(cut.details.seconds < 2.6); const file = await makeVideo({ ...base, db, scriptFile, media: { over: { id: m.id } } }); assert.equal(file.title, 'Two locks beat one');
  await assert.rejects(makeVideo({ ...base, db, topic: 'x', media: { over: { id: m.id } } }), /topic can't/); await assert.rejects(go('Hi.', { title: '' }), /Type a title/); await assert.rejects(makeVideo({ ...base, db, media: { over: { id: m.id } } }), /either a script file or a topic/); db.close();
});
test('a mostly quiet or partly black video of yours still passes the last check, and a silent one doesn\'t', async () => {
  const f = at('night.mp4'); const film_ = (sound) => ffmpeg(['-f', 'lavfi', '-i', 'color=black:s=320x180:r=30', '-f', 'lavfi', '-i', sound, '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]); const want = { width: 320, height: 180, seconds: 120 }; await film_('sine=f=300:d=1,volume=1.2,apad');
  await assert.rejects(verifyVideo(f, want), /silent.*black/); assert.ok(await verifyVideo(f, { ...want, voiced: 1, ownPicture: true })); await film_('anullsrc'); await assert.rejects(verifyVideo(f, { ...want, voiced: 1, ownPicture: true }), /silent/);
});

async function start(command) {
  const db = new Database(); const jobs = new Jobs(command); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs, token: 'k'.repeat(43), port }));
  const call = (method, url, { key = 'k'.repeat(43), body, headers = {}, raw } = {}) => new Promise((resolve, reject) => { const req = http.request({ port, host: '127.0.0.1', method, path: url, headers: { Host: `localhost:${port}`, ...(key ? { 'X-Agent-Key': key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'application/octet-stream', 'Content-Length': raw.length } : {}), ...headers } }, async (res) => { const parts = []; for await (const c of res) parts.push(c); const data = Buffer.concat(parts); let json; try { json = JSON.parse(data); } catch { /* a file */ } resolve({ status: res.statusCode, data, json, headers: res.headers }); }); req.on('error', reject); req.end(raw ?? (body ? JSON.stringify(body) : undefined)); });
  const settle = async () => { for (let i = 0; i < 100; i += 1) { const { json } = await call('GET', '/api/media'); if (!json.arriving.some((a) => !a.done && !a.error)) return json; await new Promise((r) => { setTimeout(r, 100); }); } throw new Error('still busy'); };
  return { db, jobs, call, settle, close: () => { holder.closeAllConnections(); holder.close(); db.close(); } };
}
test('the page adds, shows, frames and deletes files, only with its key', async () => {
  const scripts = paths.scripts; paths.scripts = fs.mkdtempSync(at('scripts-')); fs.writeFileSync(path.join(paths.scripts, 's.md'), SMALL); const d = await start(); try {
    for (const m of listMedia()) removeMedia(m.id); const jpg = fs.readFileSync(await photo('page.jpg', 1200, 700)); const name = '../<img src=x onerror=alert(1)>.jpg'; const up = (raw, n, more) => d.call('POST', `/api/media?name=${encodeURIComponent(n)}`, { raw, ...more });
    for (const [m, u] of [['GET', '/api/media'], ['POST', '/api/media'], ['POST', '/api/media/plan'], ['POST', '/api/media/x/delete']]) assert.equal((await d.call(m, u, { key: null })).status, 403, u); assert.equal((await d.call('GET', '/media/file/x/thumb', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await up(jpg, name)).status, 202); let { items, arriving } = await d.settle(); assert.equal(items.length, 1); assert.equal(items[0].name, '<img src=x onerror=alert(1)>.jpg'); assert.equal(items[0].file, undefined); assert.ok(arriving[0].done === items[0].id); assert.equal((await up(jpg, 'b.jpg')).json.same, true); const [{ id }] = items;
    const no = await up(Buffer.concat([Buffer.from('#EXTM3U\n'), Buffer.alloc(300000)]), 'x.mp4'); assert.equal(no.status, 400); assert.match(no.json.error, /points at other/); assert.equal((await d.call('POST', '/api/media?name=x', { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(3e9) } }).catch(() => ({ status: 400 }))).status, 400);
    assert.equal((await d.call('GET', `/media/file/${id}/thumb`)).headers['content-type'], 'image/jpeg'); for (const bad of [`/media/file/${id}/video`, `/media/file/${id}/about.json`, '/media/file/..%2f..%2fagent.db/thumb', '/media/file/plans/thumb', '/media/frame/none/ink/wide/0']) assert.equal((await d.call('GET', bad)).status, 404, bad);
    const plan = (media, more = { script: 's.md' }) => d.call('POST', '/api/media/plan', { body: { format: 'wide', media, ...more } }); const p = await plan({ items: [{ id, scene: null }] }); assert.deepEqual([p.json.scenes.length, p.json.placed, p.json.unused], [2, [{ scene: 1, n: 0 }], []]);
    const shot = async (key, scene, format = 'wide') => { const r = await d.call('GET', `/media/frame/${key}/ink/${format}/${scene}`); assert.equal(r.status, 200, String(r.data)); fs.writeFileSync(at('shot.jpg'), r.data); return pixel(at('shot.jpg')); }; same((await shot(p.json.key, 1))(0.6, 0.2), RED, 'the real picture in the frame'); assert.ok(!near([...(await shot(p.json.key, 0))(0.6, 0.1)], RED), 'the other scene is still drawn');
    const t = await plan({ items: [{ id, scene: null }] }, {}); same((await shot(t.json.key, 0, 'short'))(0.6, 0.4), RED, 'a topic shows it on a sample'); assert.equal((await plan({ items: [{ id, scene: null }] }, { script: '../.env' })).status, 404); assert.equal((await plan({ items: [{ id: '../x', scene: 0 }] })).status, 400); assert.equal((await d.call('GET', `/media/frame/${p.json.key}/nope/wide/0`)).status, 404);
    const mp4 = fs.readFileSync(await film('page.mp4', 4)); await up(mp4, 'page.mp4'); ({ items } = await d.settle()); const clip = items.find((m) => m.kind === 'video'); const o = await plan({ over: { id: clip.id, words: 'Hello there, this is me.', title: '' } }, {}); assert.ok(o.json.voice > 2 && Math.abs(o.json.video - 4) < 0.1 && o.json.total >= 4, JSON.stringify(o.json)); await shot(o.json.key, 7); await shot((await plan({ over: { id: clip.id } }, {})).json.key, 0);
    d.jobs.current = { kind: 'Making a video', media: [id] }; assert.equal((await d.call('POST', `/api/media/${id}/delete`, { body: {} })).status, 409); d.jobs.current = null; await d.call('GET', `/media/frame/${o.json.key}/ink/wide/3`); for (const m of items) assert.equal((await d.call('POST', `/api/media/${m.id}/delete`, { body: {} })).status, 200); assert.equal((await d.call('GET', '/api/media')).json.items.length, 0); assert.equal((await d.call('POST', `/api/media/${id}/delete`, { body: {} })).status, 404); assert.ok(!fs.existsSync(path.join(library(), id)));
    for (const f of ['media.js', 'media.css']) assert.equal((await d.call('GET', `/${f}`)).status, 200);
  } finally { paths.scripts = scripts; d.close(); }
});
test('Make sends the plan along, and refuses one that can\'t work', async () => {
  const child = at('echo.mjs'); fs.writeFileSync(child, `import fs from 'node:fs'; const a = process.argv.slice(2); fs.writeFileSync(${JSON.stringify(at('make-args.json'))}, JSON.stringify([a, JSON.parse(fs.readFileSync(a.find((x) => x.startsWith('--media=')).slice(8), 'utf8'))]));`); const d = await start([process.execPath, child]);
  const pic = await addMediaFile(await photo('make.jpg', 640, 360)); const clip = await traffic('make.mp4'); const make = (body) => d.call('POST', '/api/make', { body }); const wait = async () => { while (d.jobs.current) await new Promise((r) => { setTimeout(r, 50); }); return JSON.parse(fs.readFileSync(at('make-args.json'), 'utf8')); };
  assert.equal((await make({ script: 'quick-test.md', media: { items: [{ id: pic.id, scene: 0, evil: 'x' }] } })).status, 202); let [args, plan] = await wait(); assert.ok(args.some((a) => a.startsWith('--script='))); assert.deepEqual(plan, { items: [{ scene: 0, id: pic.id, sides: 'blur' }] }); assert.deepEqual(d.jobs.last.media, [pic.id]);
  const over = await make({ media: { over: { id: clip.id, words: 'Hi there.', title: 'Mine' } } }); assert.equal(over.status, 202); assert.deepEqual([over.json.title, over.json.writing], ['Mine', false]); [args, plan] = await wait(); assert.ok(!args.some((a) => /^--(?:script|topic)/.test(a))); assert.equal(plan.over.words, 'Hi there.');
  for (const [body, why] of [[{ media: { over: { id: clip.id } } }, /Type the words/], [{ media: { over: { id: pic.id, words: 'x', title: 't' } } }, /goes over a video/], [{ media: { over: { id: clip.id, words: 'x' } } }, /title/], [{ media: { items: [{ id: pic.id, scene: 0 }] } }, /Pick a script/], [{ script: 'quick-test.md', media: { items: [{ id: '../../x', scene: 0 }] } }, /isn't on this PC/]]) { const r = await make(body); assert.equal(r.status, 400); assert.match(r.json.error, why); } d.close();
});
test('the commands take files and a video to talk over', async () => {
  const plan = await planFromFlags({ media: [at('make.jpg'), `2:${at('make.mp4')}`], fit: 'whole', sound: 'low' }); assert.deepEqual(plan.media.items.map((p) => [p.scene, p.fit, p.sound]), [[null, 'whole', undefined], [1, 'whole', 'low']]); fs.writeFileSync(at('my-words.txt'), 'Hello.\n\nBye.'); const over = await planFromFlags({ over: at('make.mp4'), script: at('my-words.txt') }); assert.equal(over.media.over.title, 'my words'); assert.ok('scriptFile' in over);
  await assert.rejects(planFromFlags({ media: [at('nothing.jpg')] }), /no file at/); await assert.rejects(planFromFlags({ over: at('make.mp4') }), /words\.txt/); const run = spawnSync(process.execPath, [path.join(paths.root, 'cli.js'), 'make', '--over-video', at('make.jpg'), '--script', at('my-words.txt')], { encoding: 'utf8', env: process.env }); assert.equal(run.status, 1); assert.match(run.stdout, /goes over a video/);
});
test('nothing on the page puts a name in as HTML', () => { const js = fs.readFileSync(path.join(paths.root, 'dashboard', 'media.js'), 'utf8'); assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\b/); });
