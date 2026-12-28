import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { makeVideo, carryOn } from '../pipeline.js';
import { ffmpeg, probe } from '../utils/ffmpeg.js';
import { FaceMaker, chooseFace, faceScenes } from '../utils/faces.js';
import { HeyGen, pickEngine } from '../utils/heygen.js';
import { cardMismatch, checkCard, museTalkProblem, runMuseTalk } from '../utils/musetalk.js';
import { addMyFace, facePhoto, faceVideo, forgetMyFace } from '../utils/my-face.js';
import { ClipReader } from '../utils/clips.js';
import { parseScript, validateScript, formatScript } from '../utils/script-file.js';
import { PublishingSchedulingAgent } from '../agents/publishing-scheduling-agent.js';

const KEY = 'test-key-not-real'; const FACE = SMALL.replace('[steps]', '[steps]\n[face]');
const file = (name, text) => { const f = path.join(temp, name); fs.writeFileSync(f, text); return f; };
const film = async (name, seconds, source = 'testsrc=s=640x640:r=25') => { const f = path.join(temp, name); await ffmpeg(['-f', 'lavfi', '-i', source, '-t', String(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f]); return f; };
const photo = async () => { const c = createCanvas(700, 900); const g = c.getContext('2d'); g.fillStyle = '#c96'; g.fillRect(0, 0, 700, 900); const f = path.join(temp, 'me.png'); fs.writeFileSync(f, await c.encode('png')); return addMyFace(f, { mine: true }); };

// Answers like HeyGen's documentation says it does. No real call is ever made here.
function standIn({ failFirst = false, loseCreate = 0, neverDone = false, seconds } = {}) {
  const calls = []; const orders = new Map(); let lost = loseCreate; let n = 0; let slow = neverDone;
  const fetchImpl = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const at = new URL(url); calls.push({ method, path: at.pathname, host: at.host, headers, body }); const ok = (data) => Response.json({ data });
    if (at.host === 'files.example') return new Response(fs.readFileSync(await film('made.mp4', seconds ?? orders.get(at.pathname.slice(1)).seconds, 'color=red:s=640x640:r=25')));
    assert.equal(headers['x-api-key'], KEY);
    if (at.pathname === '/v3/assets') { const f = body.get('file'); n += 1; orders.set(`a${n}`, f.type === 'audio/wav' ? (f.size - 44) / 48000 : 0); return ok({ asset_id: `a${n}` }); }
    if (method === 'DELETE') return ok({});
    if (method === 'POST' && at.pathname === '/v3/videos') {
      const once = headers['Idempotency-Key']; const b = JSON.parse(body); if (![...orders.values()].some((o) => o.once === once)) { n += 1; orders.set(`v${n}`, { once, seconds: orders.get(b.audio_asset_id), body: b, bad: failFirst && orders.size < 5 }); }
      if (lost > 0) { lost -= 1; throw new TypeError('fetch failed'); }
      return ok({ video_id: [...orders].find(([, o]) => o.once === once)[0], status: 'waiting' });
    }
    const id = at.pathname.split('/').pop(); const o = orders.get(id); if (slow) return ok({ id, status: 'processing' });
    return ok(o.bad ? { id, status: 'failed', failure_message: 'no face found' } : { id, status: 'completed', video_url: `https://files.example/${id}` });
  };
  const heygen = new HeyGen({ key: KEY, fetchImpl, pause: async () => {}, patience: neverDone ? -1 : 60000 });
  return { calls, faceMaker: new FaceMaker({ heygen }), created: () => calls.filter((c) => c.method === 'POST' && c.path === '/v3/videos'), finish: () => { slow = false; } };
}
const base = { speakWith: tone, fetchImpl: pages({}), readOptions: open };
const clean = () => { forgetMyFace(); process.env.HEYGEN_API_KEY = KEY; process.env.HEYGEN_ENGINE = ''; process.env.HEYGEN_AVATAR_ID = ''; };

test('a script can mark faces and clips, and says when that can\'t work', () => {
  const s = parseScript(`title: T\n## One\n[face]\nHi there.\n## Two\n[points]\n[face]\n- a\nHello.\n## Three\n[clip] me.mp4\nBye.`);
  assert.deepEqual(s.scenes.map((x) => [x.kind, x.face]), [['face', true], ['points', true], ['clip', false]]); assert.deepEqual(faceScenes(s), [0, 1]);
  assert.deepEqual(parseScript(formatScript(s)).scenes, s.scenes); assert.deepEqual(faceScenes(parseScript(SMALL)), [0, 1], 'none marked: the first and the last');
  assert.throws(() => validateScript(parseScript('title: T\n## One\n[compare] a | b\n[face]\n- x | y\nHi.')), /no room for a \[face\]/); assert.throws(() => parseScript('title: T\n## One\n[clip]\nHi.'), /needs a file name/);
});

test('your face needs its owner\'s OK, loses its hidden details, and can be deleted', async () => {
  clean(); const c = createCanvas(700, 900); c.getContext('2d').fillRect(0, 0, 700, 900); const jpg = await c.encode('jpeg', 90);
  const hidden = Buffer.from('Exif\0\0SECRET-PLACE'); const seg = Buffer.concat([Buffer.from([0xff, 0xe1, 0, hidden.length + 2]), hidden]); const f = path.join(temp, 'gps.jpg'); fs.writeFileSync(f, Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2)]));
  await assert.rejects(addMyFace(f, {}), /--mine yes/); assert.equal(facePhoto(), null); await addMyFace(f, { mine: true }); assert.ok(!fs.readFileSync(facePhoto()).includes('SECRET-PLACE'));
  const small = path.join(temp, 'small.png'); fs.writeFileSync(small, await createCanvas(200, 900).encode('png')); await assert.rejects(addMyFace(small, { mine: true }), /at least 512/); assert.ok(facePhoto(), 'the good one stays');
  await assert.rejects(addMyFace(await film('blink.mp4', 1), { mine: true }), /at least 3 seconds/); await addMyFace(await film('talk.mov', 4), { mine: true }); assert.equal((await probe(faceVideo())).streams.length, 1);
  forgetMyFace(); assert.equal(facePhoto(), null); assert.equal(faceVideo(), null);
});

test('HeyGen: the price comes first, and nothing is sent or spent before a yes', async () => {
  clean(); await photo(); const h = standIn(); const db = new Database(); const scriptFile = file('face.md', FACE);
  let v = await makeVideo({ ...base, db, scriptFile, face: 'heygen', faceMaker: h.faceMaker }); assert.equal(v.status, 'waiting'); assert.equal(h.calls.length, 0); assert.ok(!fs.existsSync(path.join(v.folder, 'video.mp4')));
  const { dollars, seconds, scenes } = v.details.quote; assert.equal(scenes, 1); assert.equal(dollars, Math.ceil(seconds / 60 * 231) / 100);
  v = await carryOn({ db, id: v.id, dollars: dollars - 0.01, speakWith: tone, faceMaker: h.faceMaker }); assert.equal(v.status, 'waiting'); assert.equal(h.calls.length, 0, 'less than the price is not a yes');
  await assert.rejects(carryOn({ db, id: v.id, dollars: NaN, speakWith: tone, faceMaker: h.faceMaker }), /in dollars/);
  v = await carryOn({ db, id: v.id, dollars, speakWith: tone, faceMaker: h.faceMaker }); assert.equal(v.status, 'draft'); assert.equal(v.details.face, 'heygen'); assert.equal(v.details.plan, undefined);
  const [order] = h.created(); const body = JSON.parse(order.body); assert.equal(h.created().length, 1); assert.deepEqual(body.engine, { type: 'avatar_iv' }, 'always named, because the default gets dearer'); assert.equal(body.type, 'image'); assert.equal(body.aspect_ratio, '1:1');
  assert.equal(h.calls.filter((c) => c.method === 'DELETE').length, 2, 'the photo and the sound come off their servers'); assert.ok(h.calls.filter((c) => c.host === 'files.example').every((c) => !c.headers?.['x-api-key']));
  // The red stand-in clip has to fill the round window while that scene plays.
  const png = path.join(temp, 'shot.png'); await ffmpeg(['-ss', String(v.details.seconds - 1.2), '-i', path.join(v.folder, 'video.mp4'), '-frames:v', '1', png]); const g = createCanvas(1920, 1080).getContext('2d'); g.drawImage(await loadImage(png), 0, 0); const { data } = g.getImageData(0, 0, 1920, 1080); let red = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) red += 1; assert.ok(red > 90000, `${red} red pixels, and the round window has about 200,000`); // which side it is on differs from video to video
  assert.match(JSON.parse(fs.readFileSync(path.join(v.folder, 'youtube.json'), 'utf8')).description, /talking face is AI-made/);
  await assert.rejects(new PublishingSchedulingAgent({ db }).approve(v.id, { madeForKids: false, paidPromotion: false, factsReviewed: true }), /realistic AI-made/);
  const again = await makeVideo({ ...base, db, scriptFile, face: 'heygen', faceMaker: h.faceMaker }); assert.equal(again.status, 'draft', 'a face that was paid for is used again'); assert.equal(h.created().length, 1); db.close();
});

test('HeyGen: a lost answer, a failed face and a slow one never lead to paying twice', async () => {
  const { buildTimeline } = await import('../utils/timeline.js'); const script = parseScript(FACE); const timeline = await buildTimeline(script, tone); const keys = (h) => new Set(h.created().map((c) => c.headers['Idempotency-Key'])).size;
  const start = async (options) => { clean(); await photo(); const h = standIn(options); return { h, go: (allowed = 5) => h.faceMaker.make({ kind: 'heygen', script, timeline, format: 'wide', allowed }) }; };
  let { h, go } = await start({ loseCreate: 2 }); await go(); assert.equal(h.created().length, 3); assert.equal(keys(h), 1, 'the same order each time');
  ({ h, go } = await start({ failFirst: true })); await assert.rejects(go(), /no face found/); await go(); assert.equal(keys(h), 2, 'a failed one is ordered anew'); assert.equal(h.calls.filter((c) => c.method === 'DELETE').length, 4);
  ({ h, go } = await start({ neverDone: true })); await assert.rejects(go(), /still working/); h.finish(); await go(0); assert.equal(h.created().length, 1, 'the same order is picked up, with nothing new to approve');
  ({ h, go } = await start({ seconds: 1 })); await assert.rejects(go(), /didn't use it/);
});

test('HeyGen: text that doesn\'t fit stops the job before a price is even asked', async () => {
  clean(); await photo(); const h = standIn(); const db = new Database(); await assert.rejects(makeVideo({ ...base, db, scriptFile: file('long-face.md', FACE.replace('- Fit a deadbolt', `- ${'W'.repeat(100)}`)), face: 'heygen', faceMaker: h.faceMaker }), /doesn't fit on screen/); assert.equal(h.calls.length, 0); db.close();
  assert.equal(pickEngine('digital_twin', ['avatar_iv', 'avatar_iii', 'avatar_v']), 'avatar_iii'); assert.equal(pickEngine('photo', null), 'avatar_iv'); assert.throws(() => pickEngine('photo', null, 'avatar_iii'), /can't be used/);
});

test('without a face set up, the job stops and says what is missing', () => {
  forgetMyFace(); process.env.HEYGEN_API_KEY = ''; process.env.MUSETALK_DIR = '';
  assert.throws(() => chooseFace('heygen'), /HEYGEN_API_KEY/); assert.throws(() => chooseFace('local'), /MUSETALK_DIR/); assert.throws(() => chooseFace('other'), /must be one of/); assert.equal(chooseFace('off'), 'off');
});

test('the free face says early when PyTorch can\'t use the card', async () => {
  const old = { torch: '2.0.1+cu118', found: true, built: ['sm_37', 'sm_50', 'sm_60', 'sm_61', 'sm_70', 'sm_75', 'sm_80', 'sm_86', 'sm_90'] };
  assert.equal(cardMismatch({ ...old, name: 'RTX 4060', card: [8, 9] }), null); assert.equal(cardMismatch({ ...old, name: 'RTX 3060', card: [8, 6] }), null); assert.equal(cardMismatch({ ...old, name: 'RTX 2060', card: [7, 5] }), null);
  assert.match(cardMismatch({ ...old, name: 'RTX 5070', card: [12, 0] }), /RTX 5070 is too new/); assert.match(cardMismatch({ ...old, built: ['sm_80'], name: 'GTX 780', card: [3, 5] }), /too old/); assert.match(cardMismatch({ torch: '2.0.1', found: false }), /doesn't see/);
  process.env.MUSETALK_DIR = temp; process.env.MUSETALK_PYTHON = path.join(temp, 'no-python'); await assert.rejects(checkCard(), /wasn't found/);
});

const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info[0] != 3)']).status === 0);
test('the free face: MuseTalk is started safely and only a real clip counts', { skip: !python && 'there is no Python here' }, async () => {
  forgetMyFace(); const dir = path.join(temp, 'MuseTalk'); for (const d of ['scripts', 'models/musetalkV15', 'models/whisper', 'results']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  process.env.MUSETALK_DIR = dir; process.env.MUSETALK_PYTHON = python; const card = (gb) => ({ gpu: () => (gb ? { name: 'Test card', gb } : null) });
  assert.match(museTalkProblem(card(8)), /inference\.py is missing/);
  // Stands in for MuseTalk: same options, same files, and like it, no error code when a clip fails.
  fs.writeFileSync(path.join(dir, 'scripts', 'inference.py'), `import argparse, json, os
p = argparse.ArgumentParser()
for a in ['inference_config', 'result_dir', 'unet_model_path', 'unet_config', 'version', 'fps']: p.add_argument('--' + a)
p.add_argument('--use_float16', action='store_true')
a = p.parse_args()
for t in json.load(open(a.inference_config)).values():
    for f in (t['video_path'], t['audio_path']): assert os.path.exists(f) and ' ' not in f and '\\\\' not in f, f
    out = os.path.join(a.result_dir, a.version); os.makedirs(out, exist_ok=True)
    if os.path.getsize(t['audio_path']) < 60000: print('Error occurred during processing: no face'); continue
    os.system('ffmpeg -v error -y -loop 1 -r 25 -i ' + t['video_path'] + ' -i ' + t['audio_path'] + ' -shortest -pix_fmt yuv420p ' + out + '/' + t['result_name'])
`);
  for (const f of ['musetalkV15/unet.pth', 'musetalkV15/musetalk.json', 'whisper/config.json']) fs.writeFileSync(path.join(dir, 'models', f), 'x');
  assert.equal(museTalkProblem(card(8)), null); assert.match(museTalkProblem(card(2)), /about 4 GB/); assert.match(museTalkProblem(card(0)), /NVIDIA/);
  await photo(); const script = parseScript(FACE); const { buildTimeline } = await import('../utils/timeline.js'); const timeline = await buildTimeline(script, tone); let starts = 0; const maker = new FaceMaker({ runLocal: (x) => { starts += 1; return runMuseTalk(x); } });
  const made = await maker.make({ kind: 'local', script, timeline, format: 'wide' }); assert.deepEqual(Object.keys(made), ['1']); const info = await probe(made[1].file); const spoken = timeline.scenes[1].sentences; assert.ok(Math.abs(Number(info.format.duration) - (spoken.at(-1).end - spoken[0].start)) < 0.5);
  await maker.make({ kind: 'local', script, timeline, format: 'wide' }); assert.equal(starts, 1, 'kept, not made again'); assert.deepEqual(fs.readdirSync(path.join(dir, 'results')), [], 'nothing of yours stays in its folder');
  const wav = path.join(temp, 'short.wav'); const { writeWav } = await import('../utils/wav.js'); writeWav(wav, new Int16Array(2400), 24000); await assert.rejects(runMuseTalk({ face: facePhoto(), jobs: [{ wav, target: path.join(temp, 'x.mp4') }] }), /made no clip: no face/);
});

test('your own clip plays in its scene, loops when it is short, and a broken one stops the job early', async () => {
  const reader = new ClipReader(await film('two.mp4', 2), 320, 180, { loop: true }); const see = async (t) => Buffer.from((await reader.frameAt(t)).getContext('2d').getImageData(0, 0, 320, 180).data); const same = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 1) d += Math.abs(a[i] - b[i]); return d / a.length < 4; };
  const [a, b] = [await see(0.5), await see(1.5)]; assert.ok(!same(a, b)); assert.ok(same(await see(2.5), a), 'starts over'); assert.ok(same(await see(0.5), a), 'can go back'); reader.close();
  const once = new ClipReader(path.join(temp, 'two.mp4'), 320, 180); await once.frameAt(0); await once.frameAt(2.5); await once.frameAt(9); once.close();
  const db = new Database(); const text = SMALL.replace('[title]\n[icon] lock', '[clip] two.mp4'); const v = await makeVideo({ ...base, db, scriptFile: file('clip.md', text), format: 'short' }); assert.equal(v.status, 'draft'); assert.equal(v.details.face, null); assert.ok(fs.existsSync(path.join(v.folder, 'contact-sheet.jpg')));
  file('bad.mp4', 'not a video'); await assert.rejects(makeVideo({ ...base, db, scriptFile: file('bad.md', text.replace('two.mp4', 'bad.mp4')) }), /can't be opened/); await assert.rejects(makeVideo({ ...base, db, scriptFile: file('gone.md', text.replace('two.mp4', 'gone.mp4')) }), /isn't beside the script/); db.close();
});
