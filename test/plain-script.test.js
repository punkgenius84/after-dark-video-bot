// Scripts from Notepad: they show up, their words stay the same, and nothing is left out in silence.
import { temp, tone } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { makeVideo } from '../pipeline.js';
import { paths } from '../utils/config.js';
import { decode, folderFiles, isMarked, plainScript, scriptFiles } from '../utils/plain-script.js';
import { formatScript, openScript, parseScript, readScript, validateScript } from '../utils/script-file.js';

const NOTE = `Why old locks beat new ones

[upbeat music]
NARRATOR: Old locks are simple. That is why they still work.
A thief looks for the easy door.
(pause)

Scene 2: The cheap mistake
Most people buy the shiny one, and it costs them $240. (beat) The old one "just works" for years.

Here is what to check:
- The bolt is one inch long
- The screws reach the frame
- The key turns without force

VISUAL: a hand turning a key
0:45 Don't throw the old one out. At 10:30 you can be done.
`;
// A folder of its own: without this it would be the real my-scripts.
paths.scripts = path.join(temp, 'scripts'); fs.mkdirSync(paths.scripts); const at = (n) => path.join(paths.scripts, n); const say = (s) => s.scenes.map((x) => x.narration).join(' ');
test('plain text becomes parts, with the same words, and says what it leaves out', () => {
  const { script, left } = plainScript(NOTE, 'locks.txt'); assert.equal(script.title, 'Why old locks beat new ones'); assert.deepEqual(script.scenes.map((s) => s.kind), ['title', 'number', 'points', 'statement']); assert.equal(script.scenes[1].heading, 'The cheap mistake'); assert.equal(script.scenes[1].big, '$240'); assert.equal(script.scenes[2].items.length, 3);
  assert.equal(say(script), 'Old locks are simple. That is why they still work. A thief looks for the easy door. Most people buy the shiny one, and it costs them $240. The old one "just works" for years. Here is what to check: The bolt is one inch long. The screws reach the frame. The key turns without force. Don\'t throw the old one out. At 10:30 you can be done.');
  assert.deepEqual(left.map((l) => l.text), ['Why old locks beat new ones', '[upbeat music]', 'NARRATOR:', '(pause)', 'Scene 2: The cheap mistake', '(beat)', 'VISUAL: a hand turning a key', '0:45']); assert.ok(left.every((l) => l.why && l.line > 0)); const again = parseScript(formatScript(validateScript(script))); assert.deepEqual(again.scenes.map((s) => s.narration), script.scenes.map((s) => s.narration));
});
test('no word is ever lost or changed, also in one long block, a wrapped mail or a subtitle file', () => {
  const block = 'The first night nobody slept. The rain came in under the door and we put towels down. By four the whole kitchen was wet. My brother said it would stop, and it did not. We laughed about it later. "Never again," he said. Then we bought the boat, for $900, from a man named Dr. Hill. '.repeat(6).trim();
  const long = plainScript(block, 'night.txt'); assert.ok(long.script.scenes.length > 4); assert.equal(say(long.script), block); assert.deepEqual(long.left, []); assert.equal(long.script.title, 'Night'); assert.ok(long.script.scenes.every((s) => s.heading && s.narration.split(' ').length < 80));
  const wrapped = plainScript('We drove north until the road\nended and then we walked. Nobody\nsaid a word (he never does).\n\nIt was cold', 'x.txt'); assert.equal(say(wrapped.script), 'We drove north until the road ended and then we walked. Nobody said a word (he never does). It was cold.');
  const srt = plainScript('1\n00:00:01,000 --> 00:00:03,000\nThe door was open.\n\n2\n00:00:03,500 --> 00:00:05,000\nNobody was home.', 'subs.txt'); assert.equal(say(srt.script), 'The door was open. Nobody was home.');
  const talk = plainScript('Intro: Part of me wanted to stay. Scene 1 was over by then.\nOutro\nThanks: to my mother, and to Ann.\nSource: https://example.com/a\n#boats #rain', 'New Text Document (2).txt'); assert.equal(say(talk.script), 'Part of me wanted to stay. Scene 1 was over by then. Thanks: to my mother, and to Ann.'); assert.equal(talk.script.sources[0].url, 'https://example.com/a'); assert.deepEqual(talk.script.tags, ['boats', 'rain']); assert.notEqual(talk.script.title, 'New Text Document (2)');
  const marks = plainScript('# Two boats\n\nIntro words here, before any part.\n\n## The first boat\nIt was **old** and it leaked.\n\n1. Buy a pump\n2. Sell the pump', 'b.md'); assert.equal(marks.script.title, 'Two boats'); assert.ok(marks.script.scenes.some((s) => s.heading === 'The first boat')); assert.match(say(marks.script), /It was old and it leaked\. Buy a pump\. Sell the pump\./); assert.equal(marks.script.scenes.at(-1).kind, 'steps');
  assert.throws(() => plainScript('[music]\nScene 1\n', 'x.txt'), /no words for the voice/); assert.throws(() => plainScript('a '.repeat(50000), 'x.txt'), /too long/);
});
test('whatever way Notepad saved it', () => {
  const t = 'Café talk\n\nIt’s “fine”, he said. We paid 5 €.\n'; const utf16 = Buffer.from(`\uFEFF${t}`, 'utf16le'); assert.equal(decode(utf16), t); assert.equal(decode(Buffer.from(utf16).swap16()), t); assert.equal(decode(Buffer.from(t, 'utf16le')), t); assert.equal(decode(Buffer.from(`\uFEFF${t.replaceAll('\n', '\r\n')}`)), t); assert.equal(decode(Buffer.from(t)), t);
  assert.equal(decode(Buffer.from([0x43, 0x61, 0x66, 0xE9, 0x20, 0x93, 0x68, 0x69, 0x94, 0x20, 0x49, 0x92, 0x6D])), 'Café “hi” I’m'); for (const [bytes, why] of [['PK\x03\x04abc', /Word file/], ['%PDF-1.7', /PDF/], ['{\\rtf1', /Word file/], ['some bytes of a program\0and more', /isn't plain text/]]) assert.throws(() => decode(Buffer.from(bytes, 'latin1')), why);
});
test('every file in the folder is on the list, and one that can\'t be used says why', () => {
  const put = (n, t, age) => { fs.writeFileSync(at(n), t); fs.utimesSync(at(n), Date.now() / 1000 - age, Date.now() / 1000 - age); }; put('quick-test.md', 'title: Q\n## Q\nHi there.', 0); put('Old.TXT', NOTE, 500); put('sim.md.txt', 'title: Sim\ndescription: d\n## One\nHello you.', 50); put('mine.docx', 'PK', 40); put('paper.pdf', '%PDF', 30); put('notes', 'Hi', 20); for (const n of ['photo.jpg', 'clip.mp4', 'desktop.ini', '.hidden', '~$mine.docx']) put(n, 'x', 1);
  assert.deepEqual(folderFiles().map((f) => f.name), ['notes', 'paper.pdf', 'mine.docx', 'sim.md.txt', 'Old.TXT', 'quick-test.md']); assert.deepEqual(scriptFiles(), ['sim.md.txt', 'Old.TXT', 'quick-test.md']); const why = Object.fromEntries(folderFiles().map((f) => [f.name, f.why])); assert.match(why['mine.docx'], /Plain Text/); assert.match(why['paper.pdf'], /PDF/); assert.match(why.notes, /\.txt and \.md/);
  assert.equal(openScript(at('sim.md.txt')).plain, false); assert.equal(readScript(at('sim.md.txt')).title, 'Sim'); assert.ok(isMarked('title: x\n\n## A\nb')); assert.ok(!isMarked('Hello.\n\n## A\nb'));
});
test('over the page: it is listed, shown in parts, changed, pasted, and the file stays as it is', async () => {
  const opened = []; const db = new Database(':memory:'); const jobs = new Jobs([process.execPath, '-e', '', '--']); const s = http.createServer(); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); const { port } = s.address(); const token = 'k'.repeat(43); s.on('request', createApp({ db, jobs, token, port, openFolder: async (f) => { opened.push(f); } }));
  const api = async (p, body) => { const r = await fetch(`http://localhost:${port}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ...await r.json() }; };
  try {
    const list = (await api('/state')).about; const old = list.find((a) => a.file === 'Old.TXT'); assert.equal(old.title, 'Why old locks beat new ones'); assert.equal(old.scenes, 4); assert.equal(old.plain, true); assert.equal(old.problem, null); assert.match(list.find((a) => a.file === 'mine.docx').problem, /Word file/);
    const v = await api('/scripts/Old.TXT'); assert.equal(v.parts.length, 4); assert.equal(v.left.length, 8); const parts = v.parts.map((p, was) => ({ ...p, was })); parts[0].heading = 'Simple wins'; parts[1].text = 'Most people buy the shiny one, and it costs them $240.\n\nThe old one "just works" for years.'; parts.splice(3, 1);
    const w = await api('/scripts/Old.TXT/parts', { title: 'Old locks', parts }); assert.equal(w.status, 200, w.error); assert.deepEqual(w.parts.map((p) => p.text), [v.parts[0].text, 'Most people buy the shiny one, and it costs them $240.', 'The old one "just works" for years.', v.parts[2].text]); assert.equal(w.parts[0].heading, 'Simple wins'); assert.equal(w.changed, true); assert.equal(fs.readFileSync(at('Old.TXT'), 'utf8'), NOTE); const after = (await api('/state')).about.find((a) => a.file === 'Old.TXT'); assert.equal(after.title, 'Old locks'); assert.notEqual(after.version, old.version); assert.equal(readScript(at('Old.TXT')).scenes[2 + 1].items.length, 3);
    assert.equal((await api('/scripts/Old.TXT/parts', { parts: [{ heading: 'x', text: ' ' }] })).status, 400); assert.equal((await api('/scripts/Old.TXT/parts', { again: true })).parts.length, 4); assert.equal((await api('/scripts/quick-test.md/parts', { parts })).status, 409); for (const bad of ['..%2Fx.md', 'mine.docx', 'gone.txt']) assert.equal((await api(`/scripts/${bad}`)).status, 404, bad);
    const p = await api('/scripts/paste', { text: 'One line here.\n\nAnd another one there.', name: 'My Boat: "Trip"' }); assert.equal(p.file, 'my-boat-trip.txt'); assert.equal(fs.readFileSync(at(p.file), 'utf8'), 'One line here.\n\nAnd another one there.'); assert.equal((await api(`/scripts/${p.file}`)).title, 'My Boat: "Trip"'); assert.equal((await api('/scripts/paste', { text: 'One line here.', name: 'My Boat: "Trip"' })).file, 'my-boat-trip-2.txt'); assert.equal((await api('/scripts/paste', { text: '[music]' })).status, 400); assert.ok(!fs.existsSync(at('music.txt'))); assert.equal((await api('/scripts/paste', { text: '  ' })).status, 400);
    await api('/scripts/folder', {}); assert.deepEqual(opened, [paths.scripts]); assert.equal((await api('/make', { script: 'Old.TXT' })).status, 202); assert.ok(jobs.args.some((a) => a === `--script=${at('Old.TXT')}`)); assert.equal((await api('/make', { script: 'mine.docx' })).status, 400);
  } finally { s.closeAllConnections(); s.close(); }
});
test('a .txt file becomes a real video, and its script can be changed later', async () => {
  const db = new Database(':memory:'); fs.writeFileSync(at('short.txt'), Buffer.from('\uFEFFTwo locks\n\nScene 1\nA second lock slows a thief down.\n\nLock the back door too, every night.', 'utf16le')); const v = await makeVideo({ db, scriptFile: at('short.txt'), theme: 'circuit', format: 'short', speakWith: tone }); const folder = db.video(v.id).folder; assert.ok(fs.existsSync(path.join(folder, 'video.mp4'))); const kept = parseScript(fs.readFileSync(path.join(folder, 'script.md'), 'utf8')); assert.equal(kept.title, 'Two locks'); assert.equal(say(kept), 'A second lock slows a thief down. Lock the back door too, every night.');
});

test('short lines under each other are said one by one, and a broken off line stays whole', () => {
  const said = (t) => plainScript(`A title\n\n${t}`, 'a.txt').script.scenes.map((s) => s.narration).join(' ');
  assert.equal(said('Locate the hole\nPress for five seconds\nRe-pair if needed'), 'Locate the hole. Press for five seconds. Re-pair if needed.');
  assert.equal(said('This line was broken by a mail program right before the word that is a name,\nBoston, and it goes on about the bridge that stood there for all those years\nEighty was made.'), 'This line was broken by a mail program right before the word that is a name, Boston, and it goes on about the bridge that stood there for all those years Eighty was made.');
  assert.equal(said('We went to see the\nBronx today\nand came home.'), 'We went to see the Bronx today and came home.'); assert.equal(said('First:\nOpen it\nClose it!\nWait'), 'First: Open it. Close it! Wait.');
});

test('a script pasted in any of the usual ways gets a title, sentences and nothing that isn\'t meant for the voice', () => {
  const of = (t) => { const { script } = plainScript(t, 'my script.txt'); return [script.title, script.scenes.map((s) => s.narration).join(' ')]; }; const SINK = 'Turn the water off. Put a bucket under it. Loosen the big nut.';
  for (const t of ['Fix a sink\n\nTurn the water off\nPut a bucket under it\nLoosen the big nut', 'Fix a sink\r\n\r\nTurn the water off\r\nPut a bucket under it\r\nLoosen the big nut', 'Fix a sink\n\n1) Turn the water off\n2) Put a bucket under it\n3) Loosen the big nut', 'Fix a sink\n\n\u2022 Turn the water off\n\u2022 Put a bucket under it\n\u2022 Loosen the big nut', 'Fix a sink\n\n\u2705 Turn the water off\n\u2705 Put a bucket under it\n\ud83d\udd27 Loosen the big nut', 'Fix a sink\n\n\tTurn the water off  \n\t Put a bucket under it\n\n\n\nLoosen the big nut']) assert.deepEqual(of(t), ['Fix a sink', SINK], t);
  assert.deepEqual(of('Pair the earbuds\nOpen the case\nHold the button'), ['Pair the earbuds', 'Pair the earbuds. Open the case. Hold the button.']); assert.deepEqual(of('Is your sink slow?\nHere is why\nHair\nGrease'), ['Is your sink slow', 'Is your sink slow? Here is why. Hair. Grease.']);
  assert.equal(of('so today we fix a sink\nfirst turn the water off\nthen put a bucket under it\nand loosen the nut')[1], 'so today we fix a sink. first turn the water off. then put a bucket under it and loosen the nut.');
  assert.deepEqual(of('Sure! Here\'s a script for your video:\n\n**Title: Fix a sink**\n\n**[Intro]**\nYour sink is slow.\n\n**Outro**\nThanks for watching.'), ['Fix a sink', 'Your sink is slow. Thanks for watching.']);
});
