import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo } from '../pipeline.js';
import { checkFacts } from '../agents/fact-check-agent.js';
import { PublishingSchedulingAgent } from '../agents/publishing-scheduling-agent.js';
import { THEMES } from '../utils/draw.js';
import { ICON_NAMES } from '../utils/icons.js';
import { addMediaFile, removeMedia } from '../utils/media.js';
import { wordsToScript } from '../utils/media-plan.js';
import { parseScript } from '../utils/script-file.js';
import { SHAPES, contrast, drawThumbnail, leastSize, makeThumbnails, readChoice } from '../utils/thumbnail-choices.js';
import { ALL, drawScene, leastScene, nameOf, scenesFor } from '../utils/thumbnail-scenes.js';
import { cleanWords, iconFor, notInVideo, wordsFor } from '../utils/thumbnail-words.js';

const read = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', 'my-scripts', name), 'utf8'); const YES = { madeForKids: false, paidPromotion: false, realisticAi: false };
const titled = (title, more = '') => parseScript(`title: ${title}\n${more}## Hello\nSome words here.`); const bytes = (folder, name) => fs.readFileSync(path.join(folder, name));
async function draft(text = SMALL, details = { format: 'wide', theme: 'ink' }) {
  const db = new Database(); const script = parseScript(text); const facts = checkFacts(script, []); const v = db.createVideo({ title: script.title, writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true }); fs.writeFileSync(path.join(v.folder, 'script.md'), text); for (const f of ['video.mp4', 'captions.srt']) fs.writeFileSync(path.join(v.folder, f), f); fs.writeFileSync(path.join(v.folder, 'youtube.json'), JSON.stringify({ title: script.title, description: '', tags: [], categoryId: '27', language: 'en' }));
  await makeThumbnails(script, v.folder, { theme: THEMES[details.theme], format: details.format, facts }); db.update(v.id, { status: 'draft', details, facts: { ...facts, needsReview: false } });
  const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs: new Jobs(), token: 'k'.repeat(43), port }));
  const call = (method, url, body, headers = { 'X-Agent-Key': 'k'.repeat(43) }) => new Promise((resolve, reject) => { const req = http.request({ port, host: '127.0.0.1', method, path: url, headers: { Host: `localhost:${port}`, 'Content-Type': 'application/json', ...headers } }, async (res) => { let t = ''; for await (const c of res) t += c; let json; try { json = JSON.parse(t); } catch { /* a file */ } resolve({ status: res.statusCode, json, headers: res.headers }); }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined); });
  return { db, id: v.id, folder: v.folder, call, choose: (body) => call('POST', `/api/videos/${v.id}/thumbnail`, body), close: () => { holder.closeAllConnections(); holder.close(); db.close(); } };
}

test('the words come out of the script, five at most, and keep their meaning', () => {
  const sim = parseScript(read('sim-swap.md')); assert.equal(wordsFor(sim, checkFacts(sim, [])), 'They stole your number'); sim.thumbnail = ''; assert.equal(wordsFor(sim, null), 'Thieves steal your phone number'); assert.equal(wordsFor(parseScript(read('quick-test.md')), null), 'Quick test');
  for (const [title, words] of [['Seed Phrase Mistakes That Drain Crypto Wallets', 'Seed Phrase Mistakes'], ['Never share your seed phrase with anyone, even support', 'Never share your seed phrase'], ['How to Spot a Phishing Email in Ten Seconds', 'Spot a Phishing Email'], ['What is quantum computing?', 'What is quantum computing?'], ['Why your bank isn\'t safe from hackers any more', 'Your bank isn\'t safe']]) assert.equal(wordsFor(titled(title), null), words);
  for (const title of ['The myth that crypto is untraceable by the police', 'Is Bitcoin dead or just sleeping this winter?', 'Why FDIC insurance does not cover crypto hacks']) assert.match(wordsFor(titled(title), null), /\u2026$/, 'cut short, and it says so'); assert.doesNotMatch(wordsFor(titled('The myth that crypto is untraceable by the police'), null), /^crypto is/i);
  assert.equal(wordsFor(wordsToScript('We walk to the creek.', 'The creek behind my place'), null), 'The creek behind my place');
});
test('a figure goes on by itself only when the fact check found it', () => {
  const unbacked = titled('$40 million gone: the wallet bug nobody saw'); assert.doesNotMatch(wordsFor(unbacked, checkFacts(unbacked, [])), /40/); assert.doesNotMatch(wordsFor(unbacked, null), /40/); const noted = titled('$40 million gone: a bug', 'note: The report says $40 million was lost.\n'); assert.equal(wordsFor(noted, checkFacts(noted, [])), '$40 million gone');
  const claim = titled('A wallet bug', 'thumbnail: They lost $90 million\n'); assert.equal(wordsFor(claim, checkFacts(claim, [])), 'A wallet bug');
});
test('the icon fits the subject', () => {
  for (const [title, icon] of [['Seed Phrase Mistakes', 'key'], ['Your hardware wallet', 'key'], ['Stop a SIM swap', 'sim'], ['A better password', 'lock'], ['Phishing on Discord', 'warning'], ['Cyber security basics', 'shield'], ['Data brokers and you', 'search'], ['Online privacy', 'lock'], ['A Wyoming LLC', 'shield'], ['LLC or a living trust', 'shield'], ['Crypto taxes', 'money'], ['FDIC and your cash', 'money'], ['What is quantum computing?', 'bulb'], ['The science of light', 'bulb']]) { assert.equal(iconFor(titled(title)), icon, title); assert.ok(ICON_NAMES.includes(icon)); }
  assert.notEqual(iconFor(titled('Don\'t trust this')), 'shield');
});

// Measured on the picture itself: how tall the letters are, and how they stand out.
function measured(canvas, { block, ink, ground }) {
  const { width: W, height: H } = canvas; const { data } = canvas.getContext('2d').getImageData(0, 0, W, H); const want = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)); const rows = []; const beside = new Map();
  const is = (x, y) => { const p = (y * W + x) * 4; return want.every((v, i) => Math.abs(data[p + i] - v) < 8); };
  for (let y = 0; y < H; y += 1) { let n = 0; for (let x = 0; x < W; x += 1) if (is(x, y)) { n += 1; if (x + 8 < W && !is(x + 8, y)) { const p = (y * W + x + 8) * 4; const c = `${data[p]},${data[p + 1]},${data[p + 2]}`; beside.set(c, (beside.get(c) ?? 0) + 1); } } rows.push(n > 5); }
  let tallest = 0; let run = 0; for (const r of rows) { run = r ? run + 1 : 0; tallest = Math.max(tallest, run); } const [near] = [...beside].sort((a, b) => b[1] - a[1])[0]; return { tallest, least: contrast(want, near.split(',').map(Number)), said: contrast(ink, ground), block };
}
test('letters are at least 9% of the picture and 4.5 to 1, in every design, look and shape', () => {
  for (const [look, theme] of [...Object.entries(THEMES), ['gray', { ...THEMES.ink, accent: '#808080', onAccent: '#14181f' }]]) for (const format of ['wide', 'short']) for (const words of ['They stole your number', 'Hidden wallets']) for (const kind of [1, 2, 3]) {
    const made = drawThumbnail(kind, { words, icon: 'sim', second: 'key', tone: 'warning', theme, format, strict: true }); const name = `${look} ${format} ${kind} ${words}`; const { W, H } = SHAPES[format]; assert.deepEqual([made.canvas.width, made.canvas.height], [W, H]); const m = measured(made.canvas, made);
    assert.ok(made.block.size >= leastSize({ W, H }), name); assert.ok(m.tallest >= Math.min(W, H) * 0.088, `${name}: ${m.tallest}`); assert.ok(m.least >= 4.5 && m.said >= 4.5, `${name}: ${m.least} ${m.said}`);
  }
});
test('nothing is said or drawn in the bottom right corner, where YouTube puts the length', () => {
  for (const icon of ICON_NAMES) for (const kind of [1, 2]) { const { canvas } = drawThumbnail(kind, { words: 'They stole your number', icon, second: 'key', seed: true, tone: 'plain', theme: THEMES.ink }); const { data } = canvas.getContext('2d').getImageData(1120, 645, 160, 75); let lo = 255; let hi = 0; for (let i = 0; i < data.length; i += 4) { lo = Math.min(lo, data[i]); hi = Math.max(hi, data[i]); } assert.ok(hi - lo < 60, `${icon} ${kind}: ${lo} to ${hi}`); }
});
test('one very long word still makes a picture in a run, and is refused when you type it', () => {
  const long = 'Pneumonoultramicroscopicsilicovolcano'; for (const kind of [1, 2, 3]) { drawThumbnail(kind, { words: long, icon: 'bulb', tone: 'plain', theme: THEMES.ink }); assert.throws(() => drawThumbnail(kind, { words: long, icon: 'bulb', tone: 'plain', theme: THEMES.ink, strict: true }), /too long to read on a phone/); }
});

const THUMBS = path.join(import.meta.dirname, '..', 'assets', 'thumbs');
test('every scene has its picture, sharp enough for a Short and small enough to download', async () => {
  assert.deepEqual(fs.readdirSync(THUMBS).filter((f) => f !== 'LICENSE.txt').sort(), ALL.map((id) => `${id}.webp`).sort()); let all = 0; for (const id of ALL) { const file = path.join(THUMBS, `${id}.webp`); all += fs.statSync(file).size; const im = await loadImage(file); assert.deepEqual([im.width, im.height], [1600, 900], id); assert.ok(nameOf(id)); } assert.ok(all < 6e6, `${all}`);
});
test('the scene fits the subject and the mood, and the three are never the same thing', () => {
  for (const [title, first] of [['It\'s over XRP army', 'coin-break-XRP'], ['XRP to $1,000', 'coin-rise-XRP'], ['Bitcoin just hit an all-time high', 'coin-rise-BTC'], ['Ethereum is crashing', 'coin-break-ETH'], ['The stock market is falling', 'chart-crash'], ['The judge said no', 'gavel'], ['Thieves cloned your voice for a scam call', 'phone'], ['Seed phrase mistakes', 'key'], ['Your password is not enough', 'padlock'], ['Quantum computers explained', 'chip'], ['How to fix your car engine', 'tools'], ['Hackers got into your email', 'laptop'], ['New IRS tax rules', 'paper'], ['War in the Middle East and the world', 'globe'], ['Only 24 hours left', 'clock'], ['Is your bank vault safe?', 'vault']]) { const three = scenesFor(titled(title), title); assert.equal(three[0], first, `${title}: ${three}`); assert.equal(new Set(three.map((x) => x.split('-')[0])).size, 3, `${three}`); assert.ok(three.every((x) => ALL.includes(x))); }
  assert.equal(scenesFor(titled('Bread for beginners'), 'Bread for beginners').length, 3);
});
test('a scene\'s words are big, stay out of the bottom right corner, and too many are refused when typed', async () => {
  for (const format of ['wide', 'short']) for (const words of ['They stole your number', 'Hidden wallets', 'What is quantum computing really about?', 'Never share your seed phrase']) { const { canvas, block } = await drawScene({ scene: 'phone', words, format, strict: true }); const { W, H } = SHAPES[format]; assert.deepEqual([canvas.width, canvas.height], [W, H]); assert.ok(block.size >= leastScene({ W, H }), `${format} ${words}: ${block.size}`); assert.equal(block.lines.join(' '), words.toUpperCase()); }
  const long = 'Pneumonoultramicroscopicsilicovolcano'; await drawScene({ scene: 'chip', words: long }); await assert.rejects(drawScene({ scene: 'chip', words: long, strict: true }), /too long to read on a phone/); const mine = createCanvas(600, 900); assert.ok(await drawScene({ picture: mine, words: 'My own', strict: true })); assert.ok(await drawScene({ picture: mine, words: 'My own', format: 'short', strict: true }));
});
test('typed words are compared with the video, figures too', () => {
  const sim = parseScript(read('sim-swap.md')); for (const good of ['They stole your number', '$17.4 million lost', '3 ways to stop them', 'Watch this now', 'Call your carrier!']) assert.deepEqual(notInVideo(good, sim), [], good); for (const [bad, what] of [['$50 million lost', ['$50 million']], ['Coinbase hacked', ['Coinbase', 'hacked']], ['9 ways to stop them', ['9']]]) assert.deepEqual(notInVideo(bad, sim), what);
  assert.throws(() => cleanWords(' '), /Type the words/); assert.throws(() => cleanWords('x'.repeat(41)), /over 40/); assert.throws(() => cleanWords('Fire \u{1F525}'), /Emoji/); assert.equal(cleanWords('a\u202Eb\n c'), 'a b c');
});
test('a run draws three different pictures under 2 MB and uses one, wide and tall', async () => {
  const file = path.join(temp, 'thumb.md'); fs.writeFileSync(file, SMALL); const db = new Database(); const v = await makeVideo({ db, scriptFile: file, speakWith: tone, fetchImpl: pages({}), readOptions: open, format: 'short' }); db.close();
  const three = [1, 2, 3].map((n) => bytes(v.folder, `thumbnail-${n}.jpg`)); assert.ok(three.every((b) => b.length < 2e6 && b[0] === 0xff)); assert.ok(!three[0].equals(three[1]) && !three[1].equals(three[2])); assert.ok(bytes(v.folder, 'thumbnail.jpg').equals(three[0])); const im = await loadImage(three[0]); assert.deepEqual([im.width, im.height], [1080, 1920]); assert.equal(readChoice(v.folder).words, 'Two locks beat one');
});
test('choosing and new words change thumbnail.jpg, the approval covers it, and then it is locked', async () => {
  const d = await draft(); const first = bytes(d.folder, 'thumbnail.jpg'); assert.ok(first.equals(bytes(d.folder, 'thumbnail-1.jpg'))); let r = await d.choose({ choice: '3' }); assert.equal(r.status, 200); assert.equal(r.json.choice, '3'); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(bytes(d.folder, 'thumbnail-3.jpg')));
  r = await d.choose({ words: 'Lock the back door' }); assert.deepEqual([r.json.words, r.json.choice, r.json.pending, r.json.doubts], ['Lock the back door', '3', false, []]); const picked = bytes(d.folder, 'thumbnail.jpg'); assert.ok(picked.equals(bytes(d.folder, 'thumbnail-3.jpg')) && !picked.equals(first));
  // A run that carries on later keeps the choice.
  await makeThumbnails(parseScript(SMALL), d.folder, { theme: THEMES.ink, format: 'wide', facts: null }); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(picked)); assert.equal(readChoice(d.folder).words, 'Lock the back door');
  assert.equal((await d.call('POST', `/api/videos/${d.id}/approve`, { ...YES, privacy: 'private' })).status, 200); r = await d.choose({ choice: '1' }); assert.equal(r.status, 409); assert.match(r.json.error, /approved/); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(picked)); assert.match((await d.call('GET', `/api/videos/${d.id}/thumbnail`)).json.locked, /approved/);
  let sent = 0; const agent = new PublishingSchedulingAgent({ db: d.db, auth: { getAccessToken: async () => ({ token: 'T' }) }, fetchImpl: async () => { sent += 1; return new Response('{}', { status: 400 }); } }); await assert.rejects(agent.upload(d.id), (e) => !/changed after/.test(e.message)); assert.equal(sent, 1, 'the approval still matches the files');
  d.db.update(d.id, { status: 'uploaded', youtube_id: 'abc' }); assert.equal((await d.choose({ choice: '2' })).status, 200, 'on YouTube its thumbnail can still change'); d.close();
});
test('words the video doesn\'t say are not used until you tick the box', async () => {
  const d = await draft(); const was = bytes(d.folder, 'thumbnail.jpg'); let r = await d.choose({ words: '$9 million stolen' }); assert.ok(r.json.pending); assert.ok(r.json.doubts.includes('$9 million')); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(was)); r = await d.choose({ choice: '2' }); assert.ok(r.json.pending); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(was));
  r = await d.choose({ checked: true }); assert.equal(r.json.pending, false); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(bytes(d.folder, 'thumbnail-2.jpg'))); r = await d.choose({ words: '$8 million stolen' }); assert.ok(r.json.pending, 'a tick is for the words it was given for'); d.close();
});
test('your own picture, with the words over it or without', async () => {
  const c = createCanvas(1600, 900); const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1600, 900); const file = path.join(temp, 'mine.png'); fs.writeFileSync(file, await c.encode('png')); const m = await addMediaFile(file); const d = await draft(); let r = await d.choose({ picture: m.id, choice: 'own' }); assert.equal(r.status, 200); assert.deepEqual(r.json.picture, { id: m.id, name: 'mine.png' }); const over = bytes(d.folder, 'thumbnail.jpg');
  removeMedia(m.id); r = await d.choose({ over: false }); assert.equal(r.status, 200, 'the video keeps its own copy'); const plain = bytes(d.folder, 'thumbnail.jpg'); assert.ok(!plain.equals(over)); const im = await loadImage(plain); assert.deepEqual([im.width, im.height], [1280, 720]); assert.ok(plain.length < over.length);
  assert.equal((await d.choose({ picture: 'f'.repeat(16) })).status, 400); assert.equal((await d.choose({ picture: '../../x' })).status, 400); d.close();
  const e = await draft(); assert.match((await e.choose({ choice: 'own' })).json.error, /Pick a picture first/); e.close();
});
test('an older video gets its three on request and keeps the one it has', async () => {
  const d = await draft(); for (const f of fs.readdirSync(d.folder)) if (/^thumbnail-/.test(f)) fs.rmSync(path.join(d.folder, f)); fs.writeFileSync(path.join(d.folder, 'thumbnail.jpg'), 'old'); const { json } = await d.call('GET', `/api/videos/${d.id}/thumbnail`); assert.equal(json.choice, null); assert.equal(json.words, 'Two locks beat one'); assert.equal(String(bytes(d.folder, 'thumbnail.jpg')), 'old'); assert.equal((await d.call('GET', `/files/${d.id}/thumbnail-2.jpg?v=1`)).headers['content-type'], 'image/jpeg');
  assert.equal((await d.choose({ choice: '2' })).json.choice, '2'); assert.ok(bytes(d.folder, 'thumbnail.jpg').equals(bytes(d.folder, 'thumbnail-2.jpg'))); d.close();
});
test('the routes need the key, take only what they know, and words stay words', async () => {
  const d = await draft(); const url = `/api/videos/${d.id}/thumbnail`; for (const m of ['GET', 'POST']) assert.equal((await d.call(m, url, m === 'POST' ? { choice: '2' } : null, {})).status, 403); assert.equal((await d.call('GET', '/api/videos/nope/thumbnail')).status, 404); for (const bad of [{ choice: '4' }, { choice: '../x' }, { choice: 'constructor' }, { words: ['a'] }, { words: { a: 1 } }, { words: 'x'.repeat(200) }, { picture: 5 }]) assert.equal((await d.choose(bad)).status, 400, JSON.stringify(bad));
  for (const f of ['thumbnail-4.jpg', 'thumbnail-choice.json', 'thumbnail-picture.jpg']) assert.equal((await d.call('GET', `/files/${d.id}/${f}`)).status, 404, f); const nasty = '<img src=x onerror=alert(1)>'; const r = await d.choose({ words: nasty }); if (r.status === 200) assert.equal(r.json.words, nasty); else assert.match(r.json.error, /too long/);
  for (const f of ['thumbnail.js', 'thumbnail.css']) assert.equal((await d.call('GET', `/${f}`)).status, 200); assert.doesNotMatch(fs.readFileSync(path.join(import.meta.dirname, '..', 'dashboard', 'thumbnail.js'), 'utf8'), /innerHTML|insertAdjacent|outerHTML|document\.write/); d.close();
});
