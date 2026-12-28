import { temp, tone, pages, open } from './helpers.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo } from '../pipeline.js';
import { buildTimeline } from '../utils/timeline.js';
import { parseScript } from '../utils/script-file.js';
import { ffmpeg } from '../utils/ffmpeg.js';
import { checkVideo, clipCuts, findSpots, ignoreSpot, movement, newOnScreen, savedCheck } from '../utils/boring-check.js';
import { askWhereItDrags } from '../utils/second-opinion.js';
import { readFinished } from '../utils/finished.js';
import { paths } from '../utils/config.js';
import { LOOK_IDS, lookFor } from '../utils/looks.js';

const read = async (text) => { const script = parseScript(text); const timeline = await buildTimeline(script, tone); return { script, timeline, lines: timeline.scenes.flatMap((s, scene) => s.sentences.map((x) => ({ ...x, scene }))).map((l, n) => ({ n, ...l })) }; };
const every = (f, step = 3) => Array.from({ length: Math.ceil(f.timeline.seconds / step) }, (_, i) => i * step); // a picture that never stands still
const spots = async (text, more = {}) => { const f = await read(text); return findSpots(f, more.changes ?? every(f), more); };
const HEAD = 'title: Locks that hold\ndescription: d\ntags: locks\n'; const kinds = (r) => r.spots.map((s) => s.kind);

test('a strong, moving, varied video gets no complaints about its opening', async () => {
  const r = await spots(`${HEAD}## Would yours hold?\nWould your front door stop a thief tonight?\n## Two locks\n[points]\n- Fit a deadbolt\nFit a deadbolt first. It takes ten minutes.\n`); assert.deepEqual(r.spots, []); assert.match(r.good[0], /opens with a question/);
});
test('a greeting, a flat first line and a late start are slow openings, with a better line when there is one', async () => {
  const hello = await spots(`${HEAD}## Hi\nHey guys, welcome back to the channel. A thief needs nine seconds.\n`); assert.match(hello.spots[0].title, /opens with a greeting/); assert.match(hello.spots[0].fix, /nine seconds/); assert.equal(hello.spots[0].at, 0); assert.equal(hello.spots[0].first, true);
  const flat = await spots(`${HEAD}## Doors\nDoors come in many kinds and colors these days. They are made of wood or steel. Would your own door stop a thief with a crowbar tonight? Most of them would not hold. That is a problem for a lot of homes. There is something people can do about it.\n`); assert.match(flat.spots[0].fix, /Would your own door stop a thief/);
});
test('a picture that stands still is found, with its time and its scene', async () => {
  const text = `${HEAD}## Would yours hold?\nWould your front door stop a thief tonight?\n## Two locks\n[points]\n- Fit a deadbolt\n${'Fit a deadbolt on that door. '.repeat(12)}\n`; const f = await read(text); const r = findSpots(f, [0, 2, 4]); const s = r.spots.find((x) => x.kind === 'still'); assert.equal(s.at, 4); assert.equal(s.end, Math.round(f.timeline.seconds * 10) / 10); assert.match(s.title, /in "Two locks"/); assert.match(s.fix, /Add a line to the list/);
});
test('long lines, repeated words, the same layout and too much text each get a fix', async () => {
  const long = `${HEAD}## Would yours hold?\nWould your front door stop a thief tonight? You should think about the frame, the hinges, the screws, the glass beside it, the mail slot below it, the light above it and the neighbors who can or cannot see it from where they live.\n`; const drag = (await spots(long)).spots.find((s) => s.kind === 'drag'); assert.match(drag.title, /One sentence runs \d+ words/);
  const again = await spots(`${HEAD}## Would yours hold?\nWould your front door stop a thief tonight? The hinge matters. A weak hinge bends. A hinge with short screws pops. Buy a better hinge. The best hinge is steel.\n`); assert.match(again.spots.find((s) => s.kind === 'repeat').title, /"hinge" is in 5 lines/);
  const same = (h) => `## ${h}\n[points]\n- One thing\n- Other thing\nOne thing helps here. The other thing helps there too.\n`; assert.match((await spots(`${HEAD}${same('Would yours hold?')}${same('B')}${same('C')}`)).spots.find((s) => s.kind === 'layout').title, /3 scenes in a row look the same/);
  const full = `${HEAD}## Would yours hold?\n[points]\n${Array.from({ length: 6 }, (_, i) => `- Line ${i} with quite a lot of words on it`).join('\n')}\nWould your front door stop a thief tonight? Yes or no. Think.\n`; assert.match((await spots(full)).spots.find((s) => s.kind === 'text').title, /words on screen/);
});
test('it never says how many people will watch', () => { const code = fs.readFileSync(path.join(import.meta.dirname, '..', 'utils', 'boring-check.js'), 'utf8'); assert.ok(!/viral|retention|algorithm|% of viewers/i.test(code)); });
test('the file shows how much moves, whatever is under the captions', async () => {
  const f = path.join(temp, 'moves.mp4'); await ffmpeg(['-f', 'lavfi', '-i', 'color=0x10151d:s=640x360:r=30:d=10', '-vf', 'drawbox=x=40:y=40:w=300:h=60:color=white:t=fill:enable=\'gte(t,4)\',drawbox=x=100:y=310:w=400:h=20:color=white:t=fill:enable=\'lt(mod(t,1),0.5)\'', '-pix_fmt', 'yuv420p', f]); const m = await movement(f, { tall: false }); const at = m.map((x, i) => (x > 0.01 ? i / 2 : -1)).filter((x) => x >= 0); assert.equal(at.length, 1, `${at}`); assert.ok(Math.abs(at[0] - 4) <= 0.5); assert.ok(!fs.readdirSync(temp).some((x) => x.endsWith('.raw')));
});
test('a lively backdrop is nothing new, a new line in a list is, and moving footage is not standing still', async () => {
  const f = await read(`${HEAD}## Two locks\n[points]\n- Fit a deadbolt\n- Lock the back door\n${'Think about it for a while. '.repeat(6)}Fit a deadbolt. ${'Think about it for a while. '.repeat(6)}Lock the back door.\n`); const said = f.lines.filter((l) => /deadbolt|back door/.test(l.text)).map((l) => l.start);
  for (const id of LOOK_IDS) for (const format of ['wide', 'short']) { const t = await newOnScreen(f, lookFor({ theme: id }), format); for (const s of said) assert.ok(t.some((x) => Math.abs(x - s) < 0.3), `${id} ${format}`); assert.ok(!t.some((x) => x > 3 && said.every((s) => Math.abs(x - s) > 1)), `${id} ${format}: ${t}`); }
  const still = [0, 1]; assert.ok(findSpots(f, still, {}).spots.some((s) => s.kind === 'still')); assert.ok(!findSpots(f, still, { moves: new Array(200).fill(0.3) }).spots.some((s) => s.kind === 'still')); assert.ok(findSpots(f, still, { moves: new Array(200).fill(0.03) }).spots.some((s) => s.kind === 'still'));
});

/* a real video, and the page */
let db; let video; const text = `${HEAD}## Doors\n[title]\nHey guys, welcome back to the channel. Doors come in many kinds these days and most of them are fine.\n## What to do\n[steps]\n- Fit a deadbolt\n- Lock the back door\nFit a deadbolt first. Then lock the back door too, every night before bed.\n`; const file = path.join(temp, 'dull.md'); fs.writeFileSync(file, text);
before(async () => { process.env.SCRIPTS_DIR = ''; paths.scripts = path.join(temp, 'scripts'); db = new Database(); video = await makeVideo({ db, scriptFile: file, speakWith: tone, fetchImpl: pages({}), readOptions: open, format: 'wide' }); }); after(() => db.close());

test('the check runs with the video, is kept, and starts over when the file changes', async () => {
  const check = savedCheck(video); assert.ok(check, 'made in the run'); assert.ok(kinds(check).includes('opening')); const { key } = check.spots[0]; assert.deepEqual(ignoreSpot(video, key, true).ignored, [key]); assert.equal(ignoreSpot(video, 'nope', true), null); assert.deepEqual((await checkVideo(video)).ignored, [key], 'what you ignored stays ignored'); assert.deepEqual(ignoreSpot(video, key, false).ignored, []);
  const f = path.join(video.folder, 'video.mp4'); const { mtime } = fs.statSync(f); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000)); assert.equal(savedCheck(video), null); fs.utimesSync(f, mtime, mtime);
});
test('the AI\'s notes are checked too', async () => {
  process.env.GEMINI_MODEL = 'test'; process.env.GEMINI_API_KEY = 'k'; const finished = readFinished(video); const good = { line: 2, problem: 'This says nothing new.', fix: 'Go straight to the deadbolt.', instead: 'Start with a deadbolt.' }; const say = (answers) => async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answers }) }] } }] });
  const { spots: s, by } = await askWhereItDrags(finished, [], { fetchImpl: say([good, { ...good, line: 99 }, { ...good, line: 1, problem: 'You lose 40% of viewers here.' }, { ...good, line: 3, fix: 'Read www.evil.example first.' }, { ...good, line: 4, instead: 'Burglars rob 900 homes a day.' }]) }); assert.match(by, /Gemini/); assert.deepEqual(s.map((x) => [x.line, x.instead]), [[1, 'Start with a deadbolt.'], [3, '']]); process.env.GEMINI_API_KEY = '';
});
test('the page gets the check, can ignore a spot, and puts the script where you can change it', async () => {
  const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs: new Jobs(), token: 'k'.repeat(43), port, shorts: { fetchImpl: async () => { throw new Error('offline'); } } }));
  const call = async (method, url, body, key = 'k'.repeat(43)) => new Promise((resolve, reject) => { const req = http.request({ port, host: '127.0.0.1', method, path: `/api/videos/${video.id}/${url}`, headers: { Host: `localhost:${port}`, ...(key ? { 'X-Agent-Key': key } : {}), 'Content-Type': 'application/json' } }, async (res) => { let t = ''; for await (const c of res) t += c; resolve({ status: res.statusCode, json: JSON.parse(t) }); }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined); });
  assert.equal((await call('GET', 'check', undefined, null)).status, 403); const { json } = await call('GET', 'check'); assert.ok(json.spots.length); assert.equal(json.helper, null); assert.deepEqual((await call('POST', 'check/ignore', { key: json.spots[0].key })).json.ignored, [json.spots[0].key]); assert.equal((await call('POST', 'check/ignore', { key: 'x' })).status, 409); assert.equal((await call('POST', 'check/ask', {})).status, 400);
  const a = await call('POST', 'script-copy', {}); assert.equal(fs.readFileSync(path.join(paths.scripts, a.json.file), 'utf8'), text); assert.equal((await call('POST', 'script-copy', {})).json.file, a.json.file, 'the same one, not a second copy'); fs.appendFileSync(path.join(paths.scripts, a.json.file), '\nmine now'); const b = await call('POST', 'script-copy', {}); assert.notEqual(b.json.file, a.json.file); assert.match(fs.readFileSync(path.join(paths.scripts, a.json.file), 'utf8'), /mine now/, 'yours is never written over');
  holder.closeAllConnections(); holder.close();
});
test('a cut to another clip counts as something new, and the same clip running on doesn\'t', () => {
  const dir = path.join(temp, 'clip-cuts'); fs.mkdirSync(dir, { recursive: true }); assert.deepEqual(clipCuts(dir), []);
  fs.writeFileSync(path.join(dir, 'footage.json'), JSON.stringify({ shots: [{ from: 0, to: 5, key: 'a' }, { from: 5, to: 9, key: 'a' }, { from: 9, to: 14, key: 'b' }, { from: 20, to: 26, key: 'b' }] })); assert.deepEqual(clipCuts(dir), [0, 9, 20]);
});
