import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo } from '../pipeline.js';
import { ffmpeg, probe } from '../utils/ffmpeg.js';
import { loadSettings } from '../utils/config.js';
import { THEMES as OLD, themeFor } from '../utils/draw.js';
import { LOOK_FONTS, contrast, face, rgb, textWidth } from '../utils/looks/kit.js';
import { aboutLooks, asMade, AUTO, colorsFrom, colorsOf, LOOK_IDS, LOOKS, lookFor, lookForStyle, pickLook, recentLooks, THEMES, withColors } from '../utils/looks.js';
import { VideoPainter } from '../utils/scenes.js';
import { parseScript } from '../utils/script-file.js';
import { buildTimeline } from '../utils/timeline.js';

const ALL = `title: All kinds
## Why the back door matters more than you think
[title]
[icon] lock
A short line to start with. And one more.
## What people get wrong about locks
[points]
[icon] key
- (!) A spare key under the mat
- (x) A door that is never locked
- (ok) A second lock
- Ask a neighbor to look
A spare key under the mat. A door that is never locked. A second lock. Ask a neighbor.
## Three things to do
[steps]
- Fit a deadbolt on the back door
- Lock it every night
- Check the windows too
Fit a deadbolt. Lock it every night. Check the windows.
## Seen in one year
[number] 1,250 | doors looked at in a made-up town
[icon] chart
They looked at 1,250 doors.
## Old lock or new lock?
[compare] The old one | The new one
- Easy to open | Hard to open
- Costs nothing now | Pays for itself
The old one is easy to open. The new one is hard to open.
## The best lock is the one you use every day
[quote] Somebody wise
There is a saying about that.
## One small change makes a difference
[statement]
One small change makes a difference.
## Lock the back door tonight
[end]
[icon] shield
Lock the back door tonight.
`;
const SCRIPT = parseScript(ALL); const TIME = await buildTimeline(SCRIPT, tone); const FORMATS = ['wide', 'short']; const rest = () => new Promise((r) => { setImmediate(r); }); // lets the memory of old pictures go
const painter = (theme, format, more = {}) => new VideoPainter({ script: SCRIPT, timeline: TIME, theme, format, endLine: 'Join us for more', ...more }).prepare();
const late = (s) => Math.max(s.start, s.sentences.at(-1).end - 0.1);

// Draws everything but the words, and measures what is left behind each line of them.
async function hardToRead(theme, format, { captions = true, scenes = null, more = {} } = {}) {
  const p = await painter(theme, format, { captions, textless: true, ...more }); const bad = [];
  for (const s of p.scenes) {
    if (scenes && !scenes.includes(s.kind)) continue; const t = late(s); await p.seek(t); p.draw(t); const { data } = p.ctx.getImageData(0, 0, p.W, p.H); await rest();
    const lines = s.parts.filter((q) => q.make && t >= q.at + q.pace && !(q.until < t)).flatMap((q) => q.texts.map((l) => ({ ...l, x: l.x + q.x - q.pad, y: l.y + q.y - q.pad }))); if (captions) lines.push({ ...p.spoken, words: 'the caption' }); assert.ok(lines.length > (captions ? 1 : 0), `${s.kind} has words`);
    for (const l of lines) {
      const name = `${theme.id} ${format} ${s.kind} "${l.words}"`; if (l.x < 10 || l.y < 0 || l.x + l.w > p.W - 10 || l.y + l.h > p.H) bad.push(`${name} is off the screen`); assert.ok(l.size >= 20, `${name}: ${l.size}`); if (captions && l.words !== 'the caption' && l.y + l.h > (p.tall ? 1430 : 897)) bad.push(`${name} runs into the caption`);
      const seen = []; const ink = rgb(l.color); for (let y = Math.max(0, Math.floor(l.y)); y < Math.min(p.H, l.y + l.h); y += 6) for (let x = Math.max(0, Math.floor(l.x)); x < Math.min(p.W, l.x + l.w); x += 6) { const i = (y * p.W + x) * 4; seen.push(contrast(ink, [data[i], data[i + 1], data[i + 2]])); }
      seen.sort((a, b) => a - b); const least = seen[Math.floor(seen.length * 0.02)]; if (!(least >= 4.5)) bad.push(`${name}: ${least?.toFixed(2)} to 1`); // a hairline or a star may pass behind a letter
    }
  } p.close(); return bad;
}

test('there is a look for every kind of channel, and each one is complete', () => {
  assert.ok(LOOK_IDS.length >= 14); for (const id of ['ink', 'paper', 'terminal']) assert.ok(LOOK_IDS.includes(id)); assert.deepEqual(Object.keys(OLD), LOOK_IDS); assert.equal(themeFor({ theme: 'ink' }).bg, '#10151d'); assert.equal(themeFor({ theme: 'ink', accent: '#ff0000' }).accent, '#ff0000');
  for (const l of aboutLooks({ lookColors: { ink: { main: '#ff0000' } } })) { assert.ok(l.name && l.group && l.blurb.length < 60, l.id); assert.doesNotMatch(l.blurb, /[\u2013\u2014]/); assert.deepEqual(Object.keys(l.colors), ['back', 'main', 'second']); assert.deepEqual(l.mine, l.id === 'ink' ? { main: '#ff0000' } : null); for (const s of FORMATS) for (const e of ['mp4', 'jpg']) { const f = path.join(import.meta.dirname, '..', 'dashboard', 'looks', `${l.id}-${s}.${e}`); assert.ok(fs.existsSync(f), f); assert.ok(fs.statSync(f).size < 155000, f); } }
  for (const part of ['scenery', 'progress', 'icon', 'badge', 'card']) assert.equal(new Set(LOOK_IDS.map((id) => LOOKS[id][part])).size, LOOK_IDS.length, `every look draws its own ${part}`);
});
test('the look that suits a kind of video is always a real one', () => {
  for (const kind of ['news', 'explainer', 'mistakes', 'howto', 'story', 'reaction', 'compare', 'constructor', undefined]) for (const energy of ['calm', 'steady', 'high', '__proto__', undefined]) assert.ok(LOOK_IDS.includes(lookForStyle({ kind, energy })), `${kind} ${energy}`); assert.ok(LOOK_IDS.includes(lookForStyle())); assert.notEqual(lookForStyle({ kind: 'news', energy: 'high' }), lookForStyle({ kind: 'story', energy: 'calm' }));
});
test('every font draws with its own letters, and the letters it lacks come from Inter', () => {
  const plain = '"Agent Text"'; for (const f of LOOK_FONTS) { assert.ok(['Hamburg 123', 'Will it fit?'].some((t) => Math.abs(textWidth(t, `60px ${face(f)}`) - textWidth(t, `60px ${plain}`)) > 3), `${f} looks like the fallback`); assert.ok(textWidth('Ελλάδα Привет Łódź', `60px ${face(f)}`) > 200, f); assert.ok(fs.existsSync(path.join(import.meta.dirname, '..', 'assets', 'fonts', `LICENSE-${f.split('-')[0]}.txt`)), `${f} has its license`); }
});
for (const format of FORMATS) test(`words stand out 4.5 to 1 and stay on the screen in every look, ${format}`, async () => {
  const bad = []; for (const id of LOOK_IDS) { bad.push(...await hardToRead(THEMES[id], format)); bad.push(...await hardToRead(THEMES[id], format, { captions: false, scenes: ['title', 'points', 'end'] })); } assert.deepEqual(bad, []);
});
test('nobody can pick colors that make a video hard to read', async () => {
  const bad = []; for (const [i, id] of LOOK_IDS.entries()) for (const [back, main, second] of [['#808080', '#808080', '#808080'], ['#ffffff', '#fde047', '#e5e7eb'], ['#101010', '#1e3a8a', '#7f1d1d'], ['#ff00ff', '#00ff00', '#ffff00']]) bad.push(...await hardToRead(lookFor({ theme: id, lookColors: { [id]: { back, main, second } } }), i % 2 ? 'wide' : 'short', { scenes: ['title', 'points', 'number', 'quote', 'compare'] })); assert.deepEqual(bad, []);
});
test('nothing is cut off at the edge of its own piece, and the marks keep their colors', async () => {
  for (const id of LOOK_IDS) for (const format of FORMATS) {
    const p = await painter(THEMES[id], format); const has = { bad: false, risk: false, ok: false };
    for (const s of p.scenes) { p.draw(late(s)); await rest(); for (const q of s.parts) { if (!q.make || q.bleed) continue; const { width: w, height: h } = q.image; const g = q.image.getContext('2d'); for (const box of [[0, 0, w, 1], [0, h - 1, w, 1], [0, 0, 1, h], [w - 1, 0, 1, h]]) { const { data } = g.getImageData(...box); let most = 0; for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]); assert.ok(most < 60, `${id} ${format} ${s.kind}: a piece at ${Math.round(q.x)}, ${Math.round(q.y)} is cut off (${most})`); } }
      if (s.kind === 'points') { const { data } = p.ctx.getImageData(0, 0, p.W, p.H); const near = (i, c) => c.every((v, k) => Math.abs(data[i + k] - v) < 12); const n = { bad: 0, risk: 0, ok: 0 }; for (let i = 0; i < data.length; i += 4) for (const [k, c] of [['bad', [229, 72, 77]], ['risk', [246, 183, 60]], ['ok', [31, 157, 87]]]) if (near(i, c)) n[k] += 1; for (const k of Object.keys(has)) has[k] = n[k] > 400; } }
    assert.deepEqual(has, { bad: true, risk: true, ok: true }, `${id} ${format}`);
  }
});
test('the same moment is always the same picture', async () => {
  const print = (p, t) => { p.draw(t); return crypto.createHash('sha1').update(p.canvas.data()).digest('hex'); }; const cut = TIME.scenes[2].start;
  for (const id of LOOK_IDS) { const a = await painter(THEMES[id], 'wide'); const b = await painter(THEMES[id], 'wide'); const times = [0.7, cut - 0.1, cut + 0.1, TIME.scenes[1].end - 1]; const first = times.map((t) => print(a, t)); await rest(); assert.deepEqual(times.toReversed().map((t) => print(b, t)).toReversed(), first, id); assert.equal(print(a, times[0]), first[0], id); assert.equal(new Set(first).size, 4, `${id} moves`); await rest(); }
});
test('no flashing: the whole picture never jumps in brightness more than three times in a second', async () => {
  const small = createCanvas(16, 9).getContext('2d'); const from = TIME.scenes[1].end - 1.2; for (const id of LOOK_IDS) { const p = await painter(THEMES[id], 'wide'); const level = []; for (let i = 0; i < 72; i += 1) { p.draw(from + i / 30); small.drawImage(p.canvas, 0, 0, 16, 9); const { data } = small.getImageData(0, 0, 16, 9); let n = 0; for (let k = 0; k < data.length; k += 4) n += 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]; level.push(n / 144); if (i % 8 === 0) await rest(); }
    let turns = 0; let low = level[0]; let high = level[0]; let way = 0; for (const v of level) { low = Math.min(low, v); high = Math.max(high, v); if (way <= 0 && v - low > 25) { turns += 1; way = 1; high = v; } else if (way >= 0 && high - v > 25) { turns += 1; way = -1; low = v; } } assert.ok(turns <= 4, `${id}: ${turns} turns in 2.4 seconds`); }
});
test('long words, six long lines and other alphabets still fit, and too much is refused', async () => {
  const line = 'Check every account that still sends a code by text, and move the important ones to an app before the summer ok'; const script = parseScript(`title: x\n## Pneumonoultramicroscopicsilicovolcanoconiosis Ελλάδα Привет Łódź\n[title]\n[icon] lock\nHello there.\n## The twelve things that nobody ever tells you about looking after your internationalization keys\n[points]\n[icon] lock\n${['(ok) ', '(x) ', '(!) ', '', '', ''].map((m) => `- ${m}${line}`).join('\n')}\nOne two. Three four.\n## Which one of these two should you pick when money is tight and time is short as well?\n[compare] The very long name of option one | The other\n${`- ${line.slice(0, 58)} | ${line.slice(0, 58)}\n`.repeat(4)}One two.\n`); const timeline = await buildTimeline(script, tone);
  for (const id of LOOK_IDS) for (const format of FORMATS) { const p = await new VideoPainter({ script, timeline, theme: THEMES[id], format }).prepare(); for (const s of p.scenes) { p.draw(late(s)); await rest(); for (const q of s.parts) for (const l of q.texts) assert.ok(l.x + q.x - q.pad > 10 && l.x + q.x - q.pad + l.w < p.W - 10, `${id} ${format}: ${l.words}`); } }
  const much = parseScript(SMALL.replace('- Fit a deadbolt', `- ${'W'.repeat(109)}`)); const time = await buildTimeline(much, tone); for (const id of LOOK_IDS) await assert.rejects(new VideoPainter({ script: much, timeline: time, theme: THEMES[id], format: 'short' }).prepare(), /doesn't fit on screen/, id);
});
test('a talking face gets a window in every look, also before its video is there', async () => {
  for (const id of LOOK_IDS) for (const format of FORMATS) { const p = await painter(THEMES[id], format, { faces: { 0: { file: '', from: 0 }, 1: { file: '', from: 0 } } }); for (const s of p.scenes.slice(0, 2)) { p.draw(late(s)); await rest(); const w = s.parts.find((q) => q.move === 'round'); assert.ok(w && w.x >= 0 && w.y >= 0 && w.x + w.size <= p.W && w.y + w.size <= p.H, id); for (const q of s.parts) for (const l of q.texts) { const [x, y] = [l.x + q.x - q.pad, l.y + q.y - q.pad]; assert.ok(x > w.x + w.size || x + l.w < w.x || y > w.y + w.size - 1 || y + l.h < w.y + 1, `${id} ${format}: "${l.words}" is over the face`); } } }
});

test('colors: bad ones are refused, good ones are kept with their look', () => {
  for (const bad of ['red', '#fff', '#12345g', 5, {}, '#000000;']) assert.throws(() => withColors({}, 'ink', { main: bad }), /must look like/); assert.throws(() => withColors({}, 'ink', { text: '#ffffff' }), /three colors/); assert.throws(() => withColors({}, 'nope', {}), /isn't one of/); assert.throws(() => withColors({}, 'constructor', {}), /isn't one of/); assert.throws(() => withColors({}, 'ink', ['#ffffff']), /must look like/);
  for (const bad of ['', 'x-x', 'x-x-x-x', '10151-x-x', '../..-x-x', undefined]) assert.throws(() => colorsFrom(bad), /can't be read/); assert.deepEqual(colorsFrom('10151D-x-ffffff'), { back: '#10151d', second: '#ffffff' });
  const settings = { theme: 'ink', accent: '', lookColors: withColors({}, 'ink', { main: '#FF0000', back: '' }) }; assert.deepEqual(settings.lookColors, { ink: { main: '#ff0000' } }); assert.equal(lookFor(settings).accent, '#ff0000'); assert.equal(lookFor({ ...settings, theme: 'paper' }), THEMES.paper); assert.deepEqual(withColors(settings, 'ink', null), {}); assert.equal(lookFor({ theme: 'ink' }), THEMES.ink, 'settings from before still work');
  // A video keeps the colors it was made in.
  assert.deepEqual(colorsOf(settings), { main: '#ff0000' }); assert.equal(colorsOf({ theme: 'ink' }), null); assert.equal(lookFor(asMade({ theme: 'paper', lookColors: { ink: { main: '#00ff00' } } }, { theme: 'ink', colors: { main: '#ff0000' } })).accent, '#ff0000'); assert.equal(lookFor(asMade(settings, { theme: 'ink', colors: null })), THEMES.ink); assert.equal(lookFor(asMade({ ...settings, accent: '#0000ff', lookColors: {} }, { theme: 'ink' })).accent, '#0000ff', 'an older video goes by the settings');
});

async function start() {
  const db = new Database(); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs: new Jobs(), token: 'k'.repeat(43), port }));
  const call = (method, url, body, headers = { 'X-Agent-Key': 'k'.repeat(43) }) => new Promise((resolve, reject) => { const req = http.request({ port, host: '127.0.0.1', method, path: url, headers: { Host: `localhost:${port}`, 'Content-Type': 'application/json', ...headers } }, async (res) => { const all = []; for await (const c of res) all.push(c); const bytes = Buffer.concat(all); let json; try { json = JSON.parse(bytes); } catch { /* a file */ } resolve({ status: res.statusCode, json, bytes, headers: res.headers }); }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined); });
  return { call, close: () => { holder.closeAllConnections(); holder.close(); db.close(); } };
}
test('the page gets the looks, their samples, and keeps your colors', async () => {
  const d = await start(); const state = async () => (await d.call('GET', '/api/state')).json; const s = await state(); assert.deepEqual(s.themes, LOOK_IDS); assert.deepEqual(s.looks.map((l) => l.id), LOOK_IDS); assert.equal(s.looks[0].mine, null);
  for (const [name, type] of [['ink-wide.mp4', 'video/mp4'], ['space-short.jpg', 'image/jpeg']]) { const r = await d.call('GET', `/looks/${name}`); assert.equal(r.status, 200); assert.equal(r.headers['content-type'], type); } for (const bad of ['nope-wide.mp4', '..%2fapp.js', 'ink-wide.txt', 'constructor']) assert.equal((await d.call('GET', `/looks/${bad}`)).status, 404, bad);
  const colors = { back: '#201020', main: '#ff8800', second: null }; assert.equal((await d.call('POST', '/api/looks/colors', { look: 'ink', colors }, {})).status, 403); const saved = await d.call('POST', '/api/looks/colors', { look: 'ink', colors }); assert.equal(saved.status, 200); assert.deepEqual([saved.json.id, saved.json.mine], ['ink', { back: '#201020', main: '#ff8800' }]); assert.deepEqual((await state()).looks.find((l) => l.id === 'ink').mine, saved.json.mine);
  for (const bad of [{ look: 'nope', colors }, { look: '__proto__', colors }, { look: 'ink', colors: { main: 'red' } }, { look: 'ink', colors: 'red' }, {}]) { const r = await d.call('POST', '/api/looks/colors', bad); assert.equal(r.status, 400, JSON.stringify(bad)); assert.match(r.json.error, /\./); } assert.deepEqual(loadSettings().lookColors, { ink: saved.json.mine }, 'a bad one changes nothing');
  const frame = async (q = '') => (await d.call('GET', `/preview/ink/wide/0/sample${q}`)); const mine = await frame(); const own = await frame('?c=x-x-x'); const other = await frame('?c=x-00ff00-x'); assert.deepEqual([mine.status, own.status, other.status], [200, 200, 200]); assert.ok(!mine.bytes.equals(own.bytes) && !own.bytes.equals(other.bytes)); assert.equal((await frame('?c=red')).status, 400);
  assert.equal((await d.call('POST', '/api/looks/colors', { look: 'ink', colors: null })).json.mine, null); assert.ok((await frame()).bytes.equals(own.bytes)); d.close();
});
test('a sample in your colors is drawn once, one at a time, and bad addresses are refused', async () => {
  const d = await start(); const url = '/looks/try/paper/short/x-112233-x.mp4'; const [a, b] = await Promise.all([d.call('GET', url), d.call('GET', url)]); assert.equal(a.status, 200); assert.equal(a.headers['content-type'], 'video/mp4'); assert.ok(a.bytes.equals(b.bytes)); const f = path.join(temp, 'try.mp4'); fs.writeFileSync(f, a.bytes); const { streams, format } = await probe(f); assert.deepEqual([streams.length, streams[0].width, streams[0].height, streams[0].pix_fmt], [1, 270, 480, 'yuv420p']); assert.ok(Number(format.duration) > 4.5); const kept = fs.readdirSync(path.join(process.env.DATA_DIR, 'look-samples')); assert.equal(kept.length, 1);
  for (const bad of ['nope/wide/x-x-x.mp4', 'ink/square/x-x-x.mp4', 'ink/wide/red-x-x.mp4', 'ink/wide/x-x-x.exe', 'ink/wide/x-x.mp4']) { const r = await d.call('GET', `/looks/try/${bad}`); assert.equal(r.status, 400, bad); assert.ok(r.json.error); } d.close();
});
test('a video keeps its look and colors for later', async () => {
  const file = path.join(temp, 'colors.md'); fs.writeFileSync(file, SMALL); const db = new Database(); const v = await makeVideo({ db, scriptFile: file, theme: 'chalkboard', colors: { main: '#ff8800' }, speakWith: tone, fetchImpl: pages({}), readOptions: open }); assert.equal(v.status, 'draft'); assert.deepEqual([v.details.theme, v.details.colors], ['chalkboard', { main: '#ff8800' }]); const plain = await makeVideo({ db, scriptFile: file, theme: 'meadow', speakWith: tone, fetchImpl: pages({}), readOptions: open }); assert.equal(plain.details.colors, null); await assert.rejects(makeVideo({ db, scriptFile: file, theme: 'nope', speakWith: tone, fetchImpl: pages({}), readOptions: open }), /isn't one of/); db.close();
});

/* the bot's own pick */
test('the bot picks a look that suits the subject, says why, and avoids the last four', () => {
  const about = (title, more = {}) => pickLook({ title, ...more }); assert.ok(LOOKS[about('Stop SIM swap thieves before they empty your bank').id].tags.includes('security')); for (const [title, tag] of [['How to bake bread at home', 'food'], ['Bitcoin wallet mistakes', 'crypto'], ['Black holes and the edge of the galaxy', 'space'], ['What the Bible says about prayer', 'faith']]) assert.ok(LOOKS[about(title).id].tags.includes(tag), `${title}: ${about(title).id}`);
  for (const title of ['Bitcoin wallet mistakes', 'Hello there', '']) { let recent = []; for (let i = 0; i < 12; i += 1) { const p = about(title, { recent }); assert.ok(LOOK_IDS.includes(p.id)); assert.ok(!recent.slice(0, 4).includes(p.id), `${p.id} again after ${recent}`); assert.deepEqual(about(title, { recent }), p, 'the same every time'); if (recent.length) assert.ok(p.why.includes(`your last video used ${LOOKS[recent[0]].name}`)); assert.doesNotMatch(p.why, /[\u2013\u2014]|undefined/); recent = [p.id, ...recent]; } }
  assert.equal(about('Rates cut today', { style: { kind: 'news', energy: 'high' } }).id, 'newsroom'); assert.match(pickLook({ script: SCRIPT }).why, /, because /); assert.equal(about('x', { recent: ['vault'], only: ['vault'] }).id, 'vault', 'one look is still a look'); assert.ok(about('constructor __proto__', { style: { kind: 'constructor' }, recent: ['nope', '__proto__'] }).id);
  assert.deepEqual(recentLooks([{ id: 'a', details: { theme: 'ink' } }, { id: 'b', details: null }, { id: 'c', details: { plan: { theme: 'paper' } } }, { id: 'd', details: { theme: 'gone' } }]), ['ink', 'paper']); assert.equal(lookFor({ theme: AUTO }), THEMES.ink); assert.equal(asMade({ theme: AUTO }).theme, 'ink'); assert.equal(colorsOf({ theme: AUTO }), null); for (const id of LOOK_IDS) assert.ok(LOOKS[id].tags?.length && LOOKS[id].suits?.kinds.length && LOOKS[id].suits.energy.length, `${id} says what it suits`);
});
test('auto: two videos in a row get two looks, each keeps its own, and the page says which', async () => {
  const file = path.join(temp, 'auto.md'); fs.writeFileSync(file, SMALL); const db = new Database(); const make = (theme) => makeVideo({ db, scriptFile: file, theme, speakWith: tone, fetchImpl: pages({}), readOptions: open }); const a = await make(AUTO); const b = await make(); assert.ok(LOOK_IDS.includes(a.details.theme) && LOOK_IDS.includes(b.details.theme)); assert.notEqual(a.details.theme, b.details.theme); assert.ok(b.details.lookWhy.endsWith(LOOKS[a.details.theme].name)); assert.equal(a.details.variant, b.details.variant, 'the same words on the same day'); db.close();
  const d = await start(); const { json: s } = await d.call('GET', '/api/state'); assert.equal(s.settings.theme, AUTO); assert.ok(LOOK_IDS.includes(s.autoLook.id)); for (const x of s.about) assert.ok(LOOK_IDS.includes(x.look.id)); assert.equal((await d.call('GET', '/preview/auto/wide/0/sample')).status, 200); d.close();
});

/* variety inside a look */
const print = (p, t) => { p.draw(t); return crypto.createHash('sha1').update(p.canvas.data()).digest('hex'); };
test('another seed is another video, and the same seed is the same one', async () => {
  for (const id of LOOK_IDS) { const at = [1.4, late(TIME.scenes[1]), late(TIME.scenes[3])]; const run = async (variant) => { const p = await painter(THEMES[id], 'wide', { variant }); const out = at.map((t) => print(p, t)); await rest(); return { out, layouts: p.scenes.map((s) => s.layout).join() }; }; const [a, b, c, again] = [await run(11), await run(12), await run(13), await run(11)]; assert.deepEqual(a, again, id); assert.ok(new Set([a, b, c].map((x) => x.out.join())).size === 3, `${id}: seeds look the same`); assert.ok(new Set([a, b, c].map((x) => x.layouts)).size > 1, `${id}: ${a.layouts}`); }
});
test('neighbors of the same kind never get the same layout', async () => {
  const list = (k) => `## List number ${k}\n[points]\n[icon] key\n- The first thing\n- The second thing\n- The third thing\n- The fourth thing\nThe first thing is here. The second thing is here. The third thing is here. The fourth thing is here.\n## A heading of five words ${k}\n[statement]\nA few words.\n## How many ${k}\n[number] 1,2${k}0 | in all\nThere were 1,2${k}0 of them.\n`; const script = parseScript(`title: x\n${[1, 2, 3, 4].map(list).join('')}`); const timeline = await buildTimeline(script, tone);
  for (const id of LOOK_IDS) for (const format of FORMATS) for (const variant of [1, 2, 3]) { const p = await new VideoPainter({ script, timeline, theme: THEMES[id], format, variant }).prepare(); for (const kind of ['points', 'statement', 'number']) { const got = p.scenes.filter((s) => s.kind === kind).map((s) => s.layout); got.forEach((l, i) => assert.ok(!i || l !== got[i - 1], `${id} ${format} ${variant}: ${got}`)); } }
});
for (const format of FORMATS) test(`every layout keeps its words on the screen and readable, ${format}`, async () => { const bad = []; for (const [i, id] of LOOK_IDS.entries()) for (const variant of [i + 1, i + 40, i + 90]) bad.push(...(await hardToRead(THEMES[id], format, { more: { variant } })).map((b) => `${variant}: ${b}`)); assert.deepEqual(bad, []); });
test('long words and long lines fit in every layout too', async () => {
  const line = 'Check every account that still sends a code by text, and move the important ones'; const script = parseScript(`title: x\n## Pneumonoultramicroscopicsilicovolcanoconiosis Ελλάδα Привет Łódź\n[title]\n[icon] lock\nHello there.\n## The twelve things that nobody ever tells you about looking after your internationalization keys\n[points]\n[icon] lock\n${['(ok) ', '(x) ', '(!) ', '', ''].map((m) => `- ${m}${line}`).join('\n')}\nOne two. Three four. Five six and seven. Eight and nine.\n## Internationalization costs an incomprehensible amount\n[number] 1,250,000,000 | and the label is long as well, with uncharacteristically long words\n[icon] chart\nIt was 1,250,000,000.\n`); const timeline = await buildTimeline(script, tone);
  for (const id of LOOK_IDS) for (const format of FORMATS) for (const variant of [3, 4, 5, 6]) { const p = await new VideoPainter({ script, timeline, theme: THEMES[id], format, variant }).prepare(); for (const s of p.scenes) { p.show(s); await rest(); for (const q of s.parts) for (const l of q.texts) { const [x, y] = [l.x + q.x - q.pad, l.y + q.y - q.pad]; assert.ok(x > 8 && x + l.w < p.W - 8 && y > 0 && y + l.h < (p.tall ? 1430 : 900), `${id} ${format} ${variant} ${s.layout}: ${l.words}`); } } }
});
test('a long scene does something new every few seconds, without flashing', async () => {
  const script = parseScript(`title: x\n## One heading for a long time\n[title]\n[icon] lock\n${'These are eight words that take some time. '.repeat(14)}\n## Three things\n[points]\n[icon] key\n- Apples and pears\n- A second lock\n- Ask a neighbor\nApples and pears are first. ${'Nothing about the list here at all today. '.repeat(5)}A second lock is next. Ask a neighbor to look. And think of apples again.\n`); const timeline = await buildTimeline(script, tone); const small = createCanvas(16, 9).getContext('2d');
  for (const id of LOOK_IDS) { const p = await new VideoPainter({ script, timeline, theme: THEMES[id], format: 'wide', variant: 5 }).prepare(); for (const s of p.scenes) { const news = [...s.parts.filter((q) => q.move !== 'live').map((q) => q.at), ...s.beats, ...(s.stage.focus ?? []).map((f) => f.at), s.end].sort((a, b) => a - b); let from = s.start; for (const n of news) { assert.ok(n - from < 5.7, `${id} ${s.layout}: nothing for ${(n - from).toFixed(1)} s`); from = Math.max(from, n); } } assert.equal(p.scenes[1].stage.focus.at(-1).row, 0, 'back to the line it talks about');
    const level = []; const mid = p.scenes[0].stage.second ? p.scenes[0].parts.find((q) => q.until)?.until ?? 5 : 5; for (let t = mid - 0.8; t < mid + 1.2; t += 1 / 30) { p.draw(t); small.drawImage(p.canvas, 0, 0, 16, 9); const { data } = small.getImageData(0, 0, 16, 9); let n = 0; for (let k = 0; k < data.length; k += 4) n += 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]; level.push(n / 144); if (level.length % 8 === 0) await rest(); } let turns = 0; let base = level[0]; for (const v of level) if (Math.abs(v - base) > 25) { turns += 1; base = v; } assert.ok(turns <= 3, `${id}: ${turns} jumps`); }
});
test('pictures and videos behind the words: always readable, on bright, dark and busy ones', async () => {
  const save = (name, paint) => { const c = createCanvas(640, 360); paint(c.getContext('2d')); const f = path.join(temp, name); fs.writeFileSync(f, c.toBuffer('image/png')); return f; }; const fill = (color) => (g) => { g.fillStyle = color; g.fillRect(0, 0, 640, 360); }; const images = [save('bright.png', fill('#ffffff')), save('dark.png', fill('#000000')), save('busy.png', (g) => { for (let y = 0; y < 360; y += 8) for (let x = 0; x < 640; x += 8) { g.fillStyle = ['#ffffff', '#000000', '#ff3300', '#00ddff', '#ffee00'][(x * 7 + y * 3) / 8 % 5]; g.fillRect(x, y, 8, 8); } })];
  const bad = []; for (const [i, id] of LOOK_IDS.entries()) for (const [k, image] of images.entries()) { if (k === i % 2) continue; const format = FORMATS[(i + k) % 2]; const place = k === 2 && i % 3 === 0 ? 'beside' : 'behind'; const script = { ...SCRIPT, scenes: SCRIPT.scenes.map((s) => ({ ...s, backdrop: { image, place } })) }; bad.push(...(await hardToRead(THEMES[id], format, { scenes: ['title', 'points', 'number', 'compare', 'quote'], more: { script, variant: i + k + 1 } })).map((b) => `${path.basename(image)} ${place}: ${b}`)); } assert.deepEqual(bad, []);
  const clip = path.join(temp, 'white.mp4'); await ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=white:s=320x180:r=30:d=1', '-pix_fmt', 'yuv420p', clip]); const script = { ...SCRIPT, scenes: SCRIPT.scenes.map((s, i) => (i === 1 ? { ...s, backdrop: { clip } } : s)) }; assert.deepEqual(await hardToRead(THEMES.ink, 'wide', { scenes: ['points'], more: { script } }), []); const p = await painter(THEMES.ink, 'wide', { script }); const t = late(p.scenes[1]); await p.seek(t); p.draw(t); const at = p.ctx.getImageData(1900, 20, 1, 1).data; assert.ok(at[0] > 120, `the video shows at the edge: ${at}`); p.close(); assert.ok(await loadImage(images[0]));
});
test('captions can be drawn by somebody else', async () => {
  const seen = []; const p = await painter(THEMES.ink, 'wide', { captionStyle: (g, o) => { seen.push(o); g.fillStyle = '#ff00ff'; g.fillRect(o.W / 2 - 20, o.y - 20, 40, 40); return { x: 1, y: 2, w: 3, h: 4, size: 5, color: '#ffffff' }; } }); p.draw(late(p.scenes[0])); const { data } = p.ctx.getImageData(960, 948, 1, 1); assert.deepEqual([...data.slice(0, 3)], [255, 0, 255]); assert.ok(seen[0].piece.words.length && seen[0].theme && seen[0].scene); assert.equal(p.spoken.w, 3);
});
