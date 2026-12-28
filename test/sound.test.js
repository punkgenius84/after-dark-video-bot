import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo } from '../pipeline.js';
import { Captions, CAPTIONS, addWordTimes, captionArea } from '../utils/captions.js';
import { loadSettings, saveSettings } from '../utils/config.js';
import { moments } from '../utils/effects.js';
import { ffmpeg } from '../utils/ffmpeg.js';
import { LOOK_IDS, THEMES } from '../utils/looks.js';
import { loadKit, SONGS, writeSong } from '../utils/music.js';
import { addSong, mySongs, removeSong } from '../utils/my-music.js';
import { VideoPainter } from '../utils/scenes.js';
import { parseScript } from '../utils/script-file.js';
import { checkSound, soundArgs, soundFlags, soundFor } from '../utils/sound-choices.js';
import { creditLine, levelAt, makeSoundtrack, measure, pickMood, room, VOLUMES } from '../utils/soundtrack.js';
import { buildTimeline, captionPieces } from '../utils/timeline.js';
import { hasPack } from '../utils/packs.js';
import { guessWords, saidFor, spell, wordTimes } from '../utils/word-times.js';
import { readWav, writeWav } from '../utils/wav.js';

const FORMATS = [[1920, 1080, 'wide'], [1080, 1920, 'short']]; const script = parseScript(SMALL); const at = (n) => path.join(temp, n);
const audio = async (file) => { const mono = `${file}.mono.wav`; await ffmpeg(['-v', 'error', '-i', file, '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', mono]); return readWav(mono).samples; };
const loud = (s, a, z) => { let sum = 0; const from = Math.round(a * 24000); const to = Math.round(z * 24000); for (let i = from; i < to; i += 1) sum += (s[i] ?? 0) ** 2; return 20 * Math.log10(Math.sqrt(sum / (to - from)) / 32768 + 1e-6); };
async function mixed(name, more = {}, tail = 2.8) { const timeline = await buildTimeline(script, tone, undefined, { tail }); const folder = at(name); fs.mkdirSync(folder, { recursive: true }); const wav = path.join(folder, 'narration.wav'); writeWav(wav, timeline.audio, 24000); const about = await makeSoundtrack({ script, timeline, wav, folder, seed: 'x', ...more }); return { about, timeline, folder, wav, sound: await audio(wav) }; }

test('every word gets a time, in order and inside its sentence', async () => {
  const timeline = addWordTimes(await buildTimeline(script, tone)); for (const s of timeline.scenes.flatMap((x) => x.sentences)) { assert.deepEqual(s.words.map((w) => w.word), s.text.split(' ')); assert.equal(s.words[0].start, s.start); assert.equal(s.words.at(-1).end, s.end); let last = s.start - 1e-6; for (const w of s.words) { assert.ok(w.start >= last - 1e-6 && w.end >= w.start && w.end <= s.end + 1e-6, JSON.stringify(w)); last = w.start; } }
  assert.equal(captionPieces(timeline, 20).flatMap((p) => p.words.map((w) => w.word)).join(' '), script.scenes.map((s) => s.narration).join(' ')); const quiet = addWordTimes(await buildTimeline(script, async () => new Int16Array(24000))); assert.equal(quiet.scenes[0].sentences[0].words, undefined, 'a silent stand-in gets no made-up times'); assert.equal(addWordTimes(await buildTimeline(script, tone), { language: 'de' }).scenes[0].sentences[0].words, undefined);
});
test('figures, names and signs are spelled the way they are said', () => {
  assert.deepEqual(saidFor(['over', '$5', 'million']), [['over'], ['five'], ['million', 'dollars']]); assert.deepEqual(saidFor(['80%', '—', 'ic3.gov']).map((x) => x.length), [2, 0, 5]); assert.ok(spell('zzyzx').length > 0); assert.deepEqual(spell('F'), ['ɛ', 'f']); const g = guessWords(['a', 'b'], 1, 2); assert.equal(g[0].start, 1); assert.ok(Math.abs(g[1].end - 2) < 1e-9);
});
test('the words are found in real speech, not spread evenly', { skip: !hasPack('kokoro') && 'the free voice is not downloaded' }, async () => {
  const { speak } = await import('../utils/tts.js'); const say = (t) => speak(t, { engine: 'kokoro', settings: { voice: 'am_michael', speed: 1 }, cacheDir: at('cache') }); const [a, b] = [await say('Hang up the phone right now.'), await say('Then call them back yourself.')];
  // Two real sentences with a second of quiet between them: the sixth word has to end before it, the seventh start after it.
  const joined = new Int16Array(a.length + 24000 + b.length); joined.set(a); joined.set(b, a.length + 24000); const [words] = wordTimes([{ text: 'Hang up the phone right now. Then call them back yourself.', samples: joined }]); assert.ok(Math.abs(words[5].end - a.length / 24000) < 0.15, `${words[5].end}`); assert.ok(Math.abs(words[6].start - a.length / 24000 - 1) < 0.15, `${words[6].start}`);
});
test('captions never leave their strip, in any style, look or shape, and the scenes leave it free', async () => {
  const timeline = addWordTimes(await buildTimeline(script, tone));
  for (const [W, H, format] of FORMATS) {
    const a = captionArea(W, H); const c = createCanvas(W, H); const g = c.getContext('2d');
    for (const id of LOOK_IDS) {
      const p = await new VideoPainter({ script, timeline, theme: THEMES[id], format, captions: 'pop' }).prepare(); for (const s of p.scenes) for (const part of s.parts) for (const l of part.texts ?? []) assert.ok(l.y + part.y - (part.pad ?? 0) + l.h <= a.y + 2, `${id} ${format}: "${l.words}" reaches into the captions`);
      for (const style of Object.keys(CAPTIONS)) { if (['off', 'look'].includes(style)) continue; const cap = new Captions({ W, H, theme: THEMES[id], style, timeline }); g.clearRect(0, 0, W, H); let seen = 0; for (const t of [1.1, 2.3, 4.2]) cap.draw(g, t); const above = g.getImageData(0, 0, W, a.y).data; const below = g.getImageData(0, a.y + a.h, W, H - a.y - a.h).data; const inside = g.getImageData(0, a.y, W, a.h).data; for (let i = 3; i < above.length; i += 4) if (above[i]) assert.fail(`${style} ${id} above`); for (let i = 3; i < below.length; i += 4) if (below[i]) assert.fail(`${style} ${id} below`); for (let i = 3; i < inside.length; i += 4) if (inside[i]) seen += 1; assert.ok(seen > 2000, `${style} ${id} drew nothing`); }
    }
  }
});
test('long words shrink to fit, and a caption is on screen for every word', async () => {
  const s = parseScript(SMALL.replace('A second lock slows a thief down.', 'Pneumonoultramicroscopicsilicovolcanoconiosis, incomprehensibilities, and counterrevolutionaries are long.')); const timeline = await buildTimeline(s, tone);
  for (const [W, H] of FORMATS) for (const style of ['pop', 'marker', 'big', 'sing', 'clean']) { const cap = new Captions({ W, H, theme: THEMES.ink, style, timeline }); const words = timeline.scenes.flatMap((x) => x.sentences).flatMap((x) => x.text.split(' ')); assert.equal(cap.pieces.reduce((n, p) => n + p.words.length, 0), words.length); for (let i = 1; i < cap.pieces.length; i += 1) assert.ok(cap.pieces[i - 1].until <= cap.pieces[i].start + 1e-6); }
});

test('a song ends on the last word, stays in its key, and is the same every time for the same video', async () => {
  await loadKit(); const sections = [{ start: 0, feel: 'even', energy: 0.3 }, { start: 9, feel: 'dark', energy: 0.7 }, { start: 20, feel: 'bright', energy: 0.6 }];
  for (const mood of Object.keys(SONGS)) { const make = (seed) => writeSong(mood, { sections, finish: 31.4, seconds: 34, seed }); const s = make('a'); assert.ok(Math.abs(s.bar * s.bars - 31.4) < 1e-6); assert.ok(Math.abs(s.bpm / SONGS[mood].bpm - 1) < 0.07, `${s.bpm}`); assert.ok(s.voices.length > 40); assert.ok(s.voices.every((v) => v.start >= 0)); for (const v of s.voices) if (v.midi) assert.ok([0, 2, 3, 5, 7, 8, 10].includes((v.midi - s.key + 120) % 12), `${mood} plays ${v.midi} in key ${s.key}`); const plain = (x) => x.voices.map((v) => [v.start, v.end]); assert.deepEqual(plain(make('a')), plain(s)); assert.notDeepEqual(plain(make('b')), plain(s)); }
  const tiny = writeSong('tech', { sections: [{ start: 0, feel: 'even', energy: 0.4 }], finish: 1.2, seconds: 3, seed: 'a' }); assert.ok(tiny.bars >= 1);
});
test('the song fits the subject', () => {
  const of = (title, words) => pickMood({ title, description: '', tags: [], scenes: [{ heading: title, narration: words }] });
  assert.equal(of('How scammers steal your money', 'A fake call can drain your account. Victims lost millions to this fraud.'), 'tense'); assert.equal(of('What an XRP ledger token is', 'The ledger is software that keeps crypto data on a network of servers.'), 'tech'); assert.equal(of('A quiet walk', 'We went along the water and sat there for a while with a coffee.'), 'calm');
});
test('music steps back while somebody talks and never pumps in a short breath', async () => {
  const timeline = await buildTimeline(script, tone); const level = levelAt(room(timeline, timeline.seconds)); const said = timeline.scenes.flatMap((s) => s.sentences); for (let t = 0; t < timeline.seconds; t += 0.02) { const v = level(t); assert.ok(v >= 0 && v <= 1); if (said.some((s) => t > s.start + 0.02 && t < s.end - 0.02)) assert.ok(v < 0.02, `${t.toFixed(2)}: ${v}`); }
  const gap = room({ scenes: [{ sentences: [{ start: 0.4, end: 2 }, { start: 2.28, end: 4 }, { start: 9, end: 10 }] }] }, 12); const l = levelAt(gap); for (let t = 0.5; t < 3.9; t += 0.05) assert.ok(l(t) < 0.02); assert.ok(l(6.5) > 0.95, 'up when nobody talks for a while'); assert.ok(l(8.999) < 0.1);
});
test('the finished sound: YouTube level, no clipping, music under the voice, a clean start and end', async () => {
  const { about, timeline, folder, wav, sound } = await mixed('full', { music: 'calm' }); assert.ok(Math.abs(about.loudness + 14) <= 0.4, `${about.loudness}`); assert.ok(about.peak <= -1, `${about.peak}`); assert.equal(about.song.name, 'Night Shift'); assert.ok(about.effects >= 2);
  assert.ok(Math.abs(sound.length / 24000 - timeline.seconds) < 0.02); assert.ok(loud(sound, 0, 0.01) < -45); assert.ok(loud(sound, timeline.seconds - 0.03, timeline.seconds) < -45, `${loud(sound, timeline.seconds - 0.03, timeline.seconds)}`); const last = timeline.scenes.at(-1).sentences.at(-1); assert.ok(loud(sound, last.end + 0.2, last.end + 1.4) > -45, 'the last chord rings');
  const file = fs.readdirSync(folder); assert.deepEqual(file.filter((f) => /\.pcm|done|mix/.test(f)), []); assert.match(fs.readFileSync(path.join(folder, 'sound-credits.txt'), 'utf8'), /CC0 1\.0/); assert.equal(creditLine(about), ''); assert.equal((await measure(['-i', wav])).loud, about.loudness);
  const off = await mixed('off', { music: 'off', effects: false }, undefined); assert.equal(off.about.song, null); assert.ok(Math.abs(off.about.loudness + 14) <= 0.4); const s = off.timeline.scenes[0].sentences[0]; assert.ok(loud(off.sound, s.end + 0.1, s.end + 0.4) < -80, 'nothing under it when music is off'); assert.ok(VOLUMES.soft > VOLUMES.normal && VOLUMES.normal > VOLUMES.loud);
  const levels = []; for (const volume of ['soft', 'loud']) { const m = await mixed(`v-${volume}`, { music: 'tech', effects: false, volume }); const e = m.timeline.scenes.at(-1).sentences.at(-1).end; levels.push(loud(m.sound, e + 0.3, e + 1.3)); } assert.ok(levels[1] - levels[0] > 5, `${levels}`); await assert.rejects(mixed('silent', { music: 'calm', timeline: { ...(await buildTimeline(script, async () => new Int16Array(24000))) }, wav: await (async () => { const f = at('silent.wav'); writeWav(f, new Int16Array(240000), 24000); return f; })() }), /silent/);
});
test('effects follow what is on screen', async () => {
  const s = parseScript(SMALL.replace('[steps]', '[points]').replace('- Fit a deadbolt', '- (x) Fit a deadbolt').replace('- Lock the', '- (ok) Lock the')); const list = moments(s, await buildTimeline(s, tone)); assert.deepEqual(list.map((m) => m.kind).sort(), ['bad', 'last', 'ok']);
});

test('a song of yours: only real music, only with your yes, and its credit goes in the description', async () => {
  const wav = at('mine.wav'); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=330:d=9', '-ac', '2', wav]); await assert.rejects(addSong(wav, { name: 'x' }), /Tick the box/); const list = at('list.mp3'); fs.writeFileSync(list, '#EXTM3U\nhttp://127.0.0.1/x.mp3\n'); await assert.rejects(addSong(list, { mine: true }), /isn't a music file/); const bad = at('bad.wav'); fs.writeFileSync(bad, 'RIFF0000WAVEnothing here at all'); await assert.rejects(addSong(bad, { mine: true }), /no music I can read/);
  const short = at('short.wav'); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=330:d=2', short]); await assert.rejects(addSong(short, { mine: true }), /only 2 seconds/);
  const s = await addSong(wav, { name: '<b>Trail</b>\u202e song', credit: 'Trail by Someone, CC BY 4.0', mine: true }); assert.ok(!/[<>\u202e]/.test(s.name)); assert.equal(mySongs().length, 1); assert.equal(checkSound({ music: `own:${s.id}` }).music, `own:${s.id}`);
  const { about, timeline, sound } = await mixed('own', { music: `own:${s.id}`, effects: false }); assert.equal(creditLine(about), 'Music: Trail by Someone, CC BY 4.0'); assert.ok(timeline.seconds > 5); assert.ok(loud(sound, timeline.seconds - 2, timeline.seconds - 1.2) > -50);
  const long = await makeLoop(s.id); assert.ok(Math.min(...long) > -50, `quiet spot where the song starts over: ${long}`); removeSong(s.id); assert.throws(() => checkSound({ music: `own:${s.id}` }), /isn't on this PC/); assert.throws(() => checkSound({ music: 'own:../../etc' }), /must be one of/);
});
async function makeLoop(id) { const s = parseScript(SMALL.replace('A second lock slows a thief down.', 'A second lock slows a thief down. '.repeat(12).trim())); const timeline = await buildTimeline(s, async (t) => (await tone(t)).map((v) => v / 40)); const folder = at('loop'); fs.mkdirSync(folder, { recursive: true }); const wav = path.join(folder, 'n.wav'); writeWav(wav, timeline.audio, 24000); await makeSoundtrack({ script: s, timeline, wav, folder, music: `own:${id}`, volume: 'loud', effects: false }); const a = await audio(wav); const out = []; for (const x of timeline.scenes[0].sentences) out.push(Math.round(loud(a, x.end + 0.05, x.end + 0.25))); return out; }

test('odd choices are refused and good ones reach the command', () => {
  assert.deepEqual(soundArgs({ music: 'calm', volume: 'soft', effects: false, captions: 'big' }), ['--music=calm', '--volume=soft', '--effects=off', '--captions=big']); assert.deepEqual(soundArgs(undefined), []); for (const bad of [{ music: 'x' }, { volume: 11 }, { effects: 'yes' }, { captions: 'constructor' }, { music: '--script' }]) assert.throws(() => soundArgs(bad), { name: 'UserError' }); assert.deepEqual(soundFlags({ effects: 'off', captions: 'sing' }), { effects: false, captions: 'sing' }); assert.throws(() => soundFlags({ effects: 'maybe' }), /on or off/);
  assert.deepEqual(soundFor({ ...loadSettings(), burnCaptions: false }), { music: 'auto', volume: 'normal', effects: true, captions: 'off' }); assert.equal(soundFor({ ...loadSettings(), burnCaptions: false }, { captions: 'pop' }).captions, 'pop');
});
test('the page gets the choices, plays a song, keeps your defaults and takes a file of yours', async () => {
  const db = new Database(); const child = at('echo.mjs'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(at('args.json'))}, JSON.stringify(process.argv.slice(2)));`); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); const token = 'k'.repeat(43); const jobs = new Jobs([process.execPath, child]); holder.on('request', createApp({ db, jobs, token, port, sound: { sample: async (id) => { const f = at(`${id}.wav`); fs.writeFileSync(f, 'RIFF'); return f; } } }));
  const call = async (url, { body, type = 'application/json', key = token } = {}) => { const r = await fetch(`http://localhost:${port}${url}`, { method: body ? 'POST' : 'GET', headers: { ...(key ? { 'X-Agent-Key': key } : {}), ...(body ? { 'Content-Type': type } : {}) }, body: body && type === 'application/json' ? JSON.stringify(body) : body }); const buf = Buffer.from(await r.arrayBuffer()); let json; try { json = JSON.parse(buf); } catch { /* a file */ } return { status: r.status, json, type: r.headers.get('content-type') }; };
  try {
    assert.equal((await call('/api/sound', { key: null })).status, 403); const { json } = await call('/api/sound'); assert.deepEqual(json.now, { music: 'auto', volume: 'normal', effects: true, captions: 'pop' }); assert.equal(json.songs.length, 8); assert.equal((await call('/api/sound/play/calm')).type, 'audio/wav'); for (const bad of ['constructor', '..%2f..%2f.env', 'own']) assert.equal((await call(`/api/sound/play/${bad}`)).status, 400, bad);
    await call('/api/sound/defaults', { body: { music: 'upbeat', volume: 'loud', effects: false, captions: 'marker' } }); assert.equal(loadSettings().music, 'upbeat'); assert.equal(loadSettings().soundEffects, false); assert.equal((await call('/api/sound/defaults', { body: { captions: 'x' } })).status, 400); saveSettings({ music: 'auto', musicVolume: 'normal', soundEffects: true, captions: 'pop' });
    const wav = at('send.wav'); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=9', wav]); const raw = 'application/octet-stream'; const body = fs.readFileSync(wav); assert.equal((await call('/api/sound/songs?name=a.wav', { body, type: raw })).status, 400); const got = await call('/api/sound/songs?name=My%20tune.wav&credit=Me&mine=yes', { body, type: raw }); assert.equal(got.json.name, 'My tune'); assert.equal((await call('/api/sound')).json.own.length, 1); assert.equal((await call(`/api/sound/play/${got.json.id}`)).type, 'audio/ogg');
    assert.equal((await call('/api/make', { body: { topic: 'locks', sound: { music: `own:${got.json.id}`, captions: 'sing' } } })).status, 202); assert.equal((await call(`/api/sound/songs/${got.json.id}/delete`, { body: {} })).status, 409); await new Promise((r) => { setTimeout(r, 900); }); const args = JSON.parse(fs.readFileSync(at('args.json'))); assert.ok(args.includes(`--music=own:${got.json.id}`) && args.includes('--captions=sing')); assert.equal((await call(`/api/sound/songs/${got.json.id}/delete`, { body: {} })).status, 200); assert.equal((await call('/api/make', { body: { topic: 'x', sound: { music: 'nope' } } })).status, 400);
    assert.equal((await call('/preview/ink/wide/0/sample?captions=big')).type, 'image/jpeg'); assert.equal((await call('/preview/ink/wide/0/sample?captions=nope')).status, 400); assert.equal((await call('/captions/pop.webp')).status, 200); assert.equal((await call('/captions/..%2fapp.js')).status, 404); assert.equal((await call('/sound.js')).status, 200); assert.deepEqual(fs.readdirSync(path.join(process.env.DATA_DIR, 'my-music')), []);
  } finally { holder.closeAllConnections(); holder.close(); db.close(); }
});
test('a whole video keeps its sound choices, its credits and its captions', async () => {
  const file = at('small.md'); fs.writeFileSync(file, SMALL); const db = new Database(); const v = await makeVideo({ db, scriptFile: file, speakWith: tone, fetchImpl: pages({}), readOptions: open, sound: { music: 'curious', captions: 'marker' } }); db.close(); assert.equal(v.status, 'draft'); assert.equal(v.details.sound.song, 'Paper Trail'); assert.equal(v.details.sound.captions, 'marker'); assert.ok(Math.abs(v.details.sound.loudness + 14) <= 0.4);
  const m = await measure(['-i', path.join(v.folder, 'video.mp4')]); assert.ok(Math.abs(m.loud + 14) < 0.7, `${m.loud}`); for (const f of ['captions.srt', 'sound-credits.txt', 'sound.json']) assert.ok(fs.existsSync(path.join(v.folder, f))); assert.deepEqual(fs.readdirSync(v.folder).filter((f) => /pcm|narration/.test(f)), []);
});

test('the word being said stands out in every look', async () => {
  const { colors } = await import('../utils/captions.js'); const { THEMES } = await import('../utils/looks.js'); const { contrast } = await import('../utils/looks/kit.js');
  for (const [name, theme] of Object.entries(THEMES)) {
    const c = colors(theme); const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.hot.slice(i, i + 2), 16));
    assert.ok(contrast(c.hot, c.back) >= 4.5, `${name}: too faint`); assert.ok(Math.max(r, g, b) - Math.min(r, g, b) > 60, `${name}: gray`);
    assert.ok(contrast(c.block, c.back) >= 1.8, `${name}: the marker can't be seen`); assert.ok(contrast(c.onBlock, c.block) >= 4.4, `${name}: the word on the marker`);
  }
});
