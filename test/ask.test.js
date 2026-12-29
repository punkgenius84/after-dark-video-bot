// "Hey AI": finding what was asked for, understanding it, cutting it out, and the list. Nothing
// is heard for real here: the words are typed, with a time for each.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cutFor, keptPieces, cutSound, lengthOf, moved, original } from '../utils/ask/cut.js';
import { requestText, requestsIn } from '../utils/ask/find.js';
import { digits } from '../utils/ask/spoken.js';
import { sayAsk, understand } from '../utils/ask/understand.js';
import { scenesOf, sentencesOf, takeOut, talkScript, titleFrom } from '../utils/ask/talk.js';
import { add, anew, change, cutsOf, drop, heardList, layCards, linesOfTalk, needsYou, ready, typedList } from '../utils/ask/list.js';
import { knownLaws, partOf, readLaw, sameWords } from '../utils/ask/law.js';
import { fill, isCareful, pickLine, sceneOf } from '../utils/ask/fill.js';
import { addOwn, dayOf, forgetOwn } from '../utils/ask/old-prices.js';
import { priceChart } from '../utils/ask/prices.js';
import { plainer, withoutPeople } from '../utils/ask/pictures.js';
import { parseScript } from '../utils/script-file.js';
import { paths } from '../utils/config.js';
import { chartScene } from '../utils/charts/scene.js';

const RATE = 24000; const NOW = Date.UTC(2026, 11, 28, 9);
// Words 0.3 seconds each. "|" is a second of quiet.
const said = (text) => { let t = 0.5; const words = []; for (const w of text.split(/\s+/)) { if (w === '|') { t += 1; continue; } words.push({ text: w, start: t, end: t + 0.26 }); t += 0.3; } return { words, timed: words.map((w) => ({ ...w })), seconds: t + 0.5 }; };
const asksIn = (text) => { const s = said(text); return requestsIn(s).map((r) => requestText(s.words, r)); };

test('it finds each request and where it ends, and leaves talk about AI alone', () => {
  assert.deepEqual(asksIn('They call you at night. | Hey AI, show an old phone ringing. | It sounds real.').map((t) => t.replace(/[.,]+$/, '')), ['show an old phone ringing']); assert.equal(asksIn('It is done. | Hey, AI. Put up 18 USC 1343. | That is the law. | Hey AI show the number 5 million. | Wow.').length, 2);
  for (const t of ['People say hey to AI all day long.', 'AI is taking over and they said so.', 'Hey, I think the AI is wrong about that.', 'Hey guys, AI voices are everywhere now.', 'I asked an AI, hey, what is this?']) assert.deepEqual(asksIn(t).filter((_, i) => requestsIn(said(t))[i].sure), [], t);
});
test('it knows what kind of thing is asked for', () => {
  const kinds = { 'show an old phone ringing on a desk': 'clip', 'put a picture of a hardware wallet here': 'picture', 'put up 18 USC 1343': 'law', 'find the law on that and statue and post it here': 'law', 'give me a chart for btc on 2023 in dec 15th daily chart': 'chart', 'show the number 5 million dollars big on the screen': 'number', 'pull up the FTC page on recovery scams and quote it': 'page', 'put the words never share your seed phrase on the left': 'words', 'use my own video of the safe here for five seconds': 'own', 'scratch that': 'scratch' };
  for (const [t, kind] of Object.entries(kinds)) { const u = understand(t, { now: NOW }); assert.equal(u.kind, kind, `${t}: ${sayAsk(u)}`); }
  assert.equal(understand('show XRP over the last year', { now: NOW }).when.days, 365); assert.equal(understand('a chart of XRP last year', { now: NOW }).when.from, Date.UTC(2025, 0, 1));
  for (const t of ['give me Ethereum from January to March 2024', 'show XRP over the last year on the left', 'show Dogecoin on May 8th 2021', 'show how Bitcoin did in 2022']) assert.equal(understand(t, { now: NOW }).kind, 'chart', t); for (const t of ['show Bitcoin', 'show a Bitcoin miner in 2022', 'show XRP on a phone this year']) assert.equal(understand(t, { now: NOW }).kind, 'clip', t); const says = understand('show me what Florida says about identity theft', { now: NOW }); assert.deepEqual([says.kind, says.state, says.about], ['law', 'florida', 'identity theft']);
  assert.equal(understand('do this', { now: NOW }).kind, null); const c = understand('give me a chart for btc on 2023 in dec 15th daily chart', { now: NOW }); assert.deepEqual(c.coins, ['btc']); assert.equal(c.when.day, Date.UTC(2023, 11, 15)); const l = understand('put up eighteen U S C thirteen forty three', { now: NOW }).law; assert.deepEqual([l.place, l.title, l.section], ['us', 18, '1343']); const f = understand('put up Florida statute eight seventeen point five six eight', { now: NOW }).law; assert.deepEqual([f.place, f.section], ['fl', '817.568']);
  const o = understand('show me a bank vault door for 6 seconds on the right', { now: NOW }); assert.deepEqual([o.seconds, o.side, Boolean(o.full)], [6, 'right', false]); assert.equal(understand('show a guy on his phone at night full screen', { now: NOW }).full, true); assert.match(digits('twelve point five billion'), /12\.5 billion/);
});
test('the words are cut out with the pause around them, and every time moves along', () => {
  const s = said('They call at night. | Hey AI, show a phone. | It sounds real to you.'); const n = Math.round(s.seconds * RATE); const samples = new Int16Array(n); for (const w of s.words) for (let i = Math.round(w.start * RATE); i < w.end * RATE; i += 1) samples[i] = 6000 * Math.sin(i / 9);
  const [r] = requestsIn(s); const cut = cutFor(samples, s.words, r, s.seconds); assert.ok(cut.start >= s.words[r.from - 1].end - 0.01 && cut.start <= s.words[r.from].start + 0.01, JSON.stringify([cut, s.words[r.from - 1], s.words[r.from]])); assert.ok(cut.end >= s.words[r.to].end - 0.01 && cut.end <= s.words[r.to + 1].start + 0.01);
  for (const fps of [null, 30]) { const pieces = keptPieces([cut], s.seconds, { fps }); const out = cutSound(samples, pieces); assert.ok(Math.abs(out.length / RATE - lengthOf(pieces)) < 0.02); if (fps) for (const p of pieces) assert.ok(Math.abs(p.from * 30 - Math.round(p.from * 30)) < 1e-6, 'whole frames'); const w = s.words[r.to + 1]; const at = moved(w.start, pieces); assert.ok(at < w.start - 1); assert.ok(Math.abs(original(at, pieces) - w.start) < 0.001); }
  const t = takeOut({ samples, words: s.words, requests: [r] }); assert.equal(t.words.map((w) => w.text).join(' '), 'They call at night. It sounds real to you.'); assert.equal(t.spots.length, 1); for (let i = 1; i < t.words.length; i += 1) assert.ok(t.words[i].start >= t.words[i - 1].end - 0.01);
  const { script, timeline } = talkScript(t, { title: 'Night calls' }); assert.equal(script.title, 'Night calls'); assert.equal(timeline.scenes.flatMap((x) => x.sentences).length, 2); assert.ok(timeline.audio.length); assert.ok(timeline.scenes.at(-1).end <= timeline.seconds + 0.001);
});
test('a long talk becomes scenes, each with words that were really said on it', () => {
  const text = 'If you lost money to a scam, listen up. The second scam is already coming. Somebody calls and says they found your money. They ask for a fee up front. Now they want your seed phrase. Never share it with anybody. Report it to the FBI today. Tell your family about this one.'; const words = said(text).words; const lines = sentencesOf(words); assert.equal(lines.length, 8); const { scenes, times } = scenesOf(lines, words.at(-1).end + 0.5, { title: 'The second scam' }); assert.equal(scenes.length, times.length); const flat = text.toLowerCase().replace(/[^a-z ]/g, ''); for (const s of scenes) for (const h of [s.heading, ...(s.items ?? [])].filter(Boolean).slice(0, 1)) if (h !== 'The second scam') assert.ok(flat.includes(h.toLowerCase().replace(/[^a-z ]/g, '').trim()), h); assert.ok(titleFrom(words).length > 5);
});
test('the list: scratch that, maybe, and what still needs you', () => {
  const s = said('They call at night. | Hey AI, show the number 5 million big. | Wow. | Hey AI, scratch that. | They lie. | Hey AI, put up 18 USC 1343. | That is the law.'); const asks = heardList(s, { now: NOW }); assert.deepEqual(asks.map((a) => a.state), ['off', 'cut', 'on']); assert.equal(cutsOf(asks).length, 3, 'all of it is cut from the sound'); const list = { asks };
  assert.deepEqual(needsYou(list).map((n) => n.id), [asks[2].id]); asks[2].got = { law: {}, scene: {} }; assert.match(needsYou(list)[0].why, /right law/); assert.equal(ready(list).length, 0, 'a law never goes in without your yes'); change(list, asks[2].id, { ok: true }); assert.equal(needsYou(list).length, 0); assert.equal(ready(list).length, 1);
  change(list, asks[2].id, { text: 'put up 18 USC 1344' }); assert.equal(asks[2].ok, undefined, 'a changed law asks again'); assert.equal(asks[2].got, null); const lines = linesOfTalk(s.words, asks); assert.ok(!lines.some((l) => /\bhey\b/i.test(l.text))); change(list, asks[2].id, { keep: true }); assert.equal(cutsOf(asks).length, 2);
  for (const bad of [{ mode: 'x' }, { seconds: 90 }, { text: 'a' }, { after: 999 }, { end: 0 }, { want: { law: { place: 'us', title: 18, section: '../../x' } } }, { nothing: 1 }]) assert.throws(() => change(list, asks[0].id, bad, { words: s.words }), undefined, JSON.stringify(bad)); assert.throws(() => change(list, 'a99', { on: true }));
  const a = add(list, { text: 'hey AI, a photo of a coffee cup', after: 3 }, { words: s.words }); assert.equal(a.want.kind, 'picture'); assert.throws(() => add(list, { text: 'x', after: 3 }, { words: s.words })); assert.throws(() => add(list, { text: 'a phone', after: 1e9 }, { words: s.words })); drop(list, a.id); assert.ok(!list.asks.includes(a));
});
test('typed in a script, the request leaves the words and keeps its place', () => {
  const script = parseScript('title: Calls\n## One\nThey call at night. Hey AI, show an old phone. It sounds real.\n## Two\nHang up first.\n'); const { asks, script: out } = typedList(script, { now: NOW }); assert.equal(out.scenes[0].narration, 'They call at night. It sounds real.'); assert.deepEqual(asks.map((a) => [a.want.kind, a.spot.scene, a.spot.word]), [['clip', 0, 4]]); assert.equal(typedList(parseScript('title: A\n## One\nAI is here to stay. They say hey a lot.\n')).asks.length, 0); assert.throws(() => typedList(parseScript('title: A\n## One\nHey AI, show an old phone.\n')), /no words for the voice/);
});
test('cards get their seconds one after the other and end with a sentence', () => {
  const ask = (kind, seconds) => ({ want: { kind }, seconds }); const cards = layCards([{ ask: ask('clip'), at: 2 }, { ask: ask('law'), at: 4 }, { ask: ask('number', 3), at: 28 }], { ends: [7.4, 14, 30], seconds: 30 }); assert.equal(cards.length, 3); for (let i = 1; i < 3; i += 1) assert.ok(cards[i].from >= cards[i - 1].to); assert.ok(cards.every((c) => c.to <= 30 && c.to - c.from >= 1)); assert.ok(cards[2].to - cards[2].from >= 2.5, 'something at the very end still gets its time');
});

const PAGE = `18 U.S.C. 1030: Fraud and related activity in connection with computers
Text contains those laws in effect through Public Law 119-162 (December 17, 2026), except for Public Law 119-155.
From Title 18-CRIMES AND CRIMINAL PROCEDURE
§1030. Fraud and related activity in connection with computers
(a) Whoever\u2060—
(2) intentionally accesses a computer without authorization or exceeds authorized access, and thereby obtains\u2060—
(A) information contained in a file of a consumer reporting agency on a consumer, as defined in section 1602(n) 1 of title 15;
(B) information from any department or agency of the United States; or
(4) knowingly and with intent to defraud, accesses a protected computer without authorization and obtains anything of value;
(5) (A) knowingly causes the transmission of a program, and as a result of such conduct, causes damage to a protected computer;
(C) causes damage and loss to a protected computer in a way that counts here. 2
(b) Whoever conspires to commit or attempts to commit an offense under subsection (a) of this section shall be punished as provided in subsection (c) of this section.
(c) The punishment for an offense under subsection (a) or (b) of this section is\u2060—
(2) (B) a fine under this title or imprisonment for not more than 5 years, or both, if\u2060—
(i) the offense was committed for purposes of commercial advantage or private financial gain;
(h) The Attorney General shall report to the Congress annually on these investigations.
(i) (1) The court shall order that such person forfeit to the United States any property used in it.
(Added Pub. L. 98-473, title II, Oct. 12, 1984, 98 Stat. 2190.)
Editorial Notes
Whoever reads this note must not see it on the screen as if it were the law.`;
test('a law is copied letter for letter from its page, or refused', async () => {
  const get = (part, o = {}) => readLaw({ place: 'us', title: 18, section: '1030', ...(part ? { part } : {}), ...o }, { read: async () => PAGE }); const all = await get(''); assert.equal(all.heading, 'Fraud and related activity in connection with computers'); assert.equal(all.current, 'Current through December 17, 2026'); const flat = PAGE.replace(/\u2060/g, ''); for (const l of all.lines) assert.ok(flat.includes(l), l); assert.ok(!all.text.includes('must not see it')); assert.ok(!all.lines.some((l) => /\b1 of title|here\. 2/.test(l)), 'no footnote numbers');
  assert.match((await get('(a)(4)')).lines[0], /^knowingly and with intent/); assert.match((await get('(a)(5)(a)')).lines[0], /^knowingly causes/); assert.match((await get('(c)(2)(B)(i)')).lines[0], /^the offense was committed/); assert.match((await get('(i)')).lines[0], /^The court shall/, 'the letter i is not the number i'); await assert.rejects(get('(a)(9)'), /has no \(a\)\(9\)/); assert.equal(partOf(['(1) one', '(2) two'], '(3)', 'fl'), null);
  await assert.rejects(get('', { section: '9999' }), /isn't on the official site/); await assert.rejects(readLaw({ place: 'us', title: 18, section: '14' }, { read: async () => PAGE.replace('§1030. Fraud', '[§14. Repealed. Fraud').replace('18 U.S.C. 1030', '18 U.S.C. 14') }), /repealed/); await assert.rejects(readLaw({ place: 'us', title: 18, section: '1030' }, { read: async () => { throw new Error('timeout'); } }), /didn't open/);
  assert.equal(sameWords(all.text, 'whoever conspires to commit'), 'whoever conspires to commit'); assert.throws(() => sameWords(all.text, 'whoever conspires to steal'), /aren't in the law/); assert.ok(knownLaws('that', 'It is called wire fraud.').some((l) => l.section === '1343'));
});
const ctx = (more = {}) => ({ folder: fs.mkdtempSync(path.join(temp, 'fill-')), format: 'wide', title: 'Locks', settings: {}, careful: false, ...more }); const ask = (text, more = {}) => ({ id: 'a1', text, line: '', want: understand(text, { now: NOW }), seconds: null, ...more });
test('getting a thing never throws: what is missing says so in plain words', async () => {
  const down = { fetchImpl: async () => { throw new Error('offline'); }, checkHost: async () => {}, read: async () => { throw new Error('offline'); } };
  for (const t of ['show an old phone ringing', 'put a picture of a safe here', 'put up 18 USC 1343', 'put up the Texas law on fraud', 'give me a chart of bitcoin on December 15, 2023', 'pull up the FTC page on recovery scams', 'use my own video of the safe', 'do this']) { const got = await fill(ask(t), ctx(down)); assert.ok(got.problem?.length > 10, `${t}: ${JSON.stringify(got).slice(0, 200)}`); assert.equal(got.scene, undefined); }
  const n = await fill(ask('show the number 5 million dollars'), ctx()); assert.equal(n.scene.kind, 'number'); const c = ctx({ read: async () => PAGE, capture: async () => { throw new Error('no browser'); } }); const a = ask('put up 18 USC 1030'); a.got = await fill(a, c); assert.equal(a.got.scene.kind, 'source'); assert.equal(a.got.scene.page.shot, null); assert.match(a.got.source.name, /18 U\.S\.C\. 1030/); await assert.rejects(pickLine(a, 'these words are not in any law', c), /aren't in the law/); a.got = await pickLine(a, 'The Attorney General shall report to the Congress annually on these investigations.', c); assert.match(a.got.words, /^The Attorney General/); assert.equal(sceneOf(a, c.folder).kind, 'source');
  assert.equal(isCareful(ask('show a man'), { title: 'The kidnapping scam' }), true); assert.doesNotMatch(withoutPeople('a scared old man on his phone at night'), /man|his/);
});
test('old prices: every day is a real trade, a file of your own comes first, and nothing is filled in', async () => {
  const T0 = 1620160000; const N0 = 12370000; const timeOf = (n) => T0 + Math.floor((n - N0) * 12.4 + (n % 7)); const last = N0 + Math.floor((Date.now() / 1000 - T0) / 12.4); const priceAt = (t) => 20000 * 1.001 ** ((t - T0) / 86400); const sq = (p) => BigInt(Math.round(Math.sqrt(p / 100) * 2 ** 48)) * (1n << 48n);
  const fetchImpl = async (u, o) => Response.json(JSON.parse(o.body).reverse().map(({ id, method, params }) => ({ jsonrpc: '2.0', id, result: method === 'eth_blockNumber' ? `0x${last.toString(16)}` : method === 'eth_getBlockByNumber' ? { timestamp: `0x${timeOf(Number(params[0])).toString(16)}` } : [Number(params[0].toBlock) - 3].map((b) => ({ address: params[0].address, topics: params[0].topics, blockNumber: `0x${b.toString(16)}`, logIndex: '0x1', data: `0x${'0'.repeat(128)}${sq(priceAt(timeOf(b))).toString(16).padStart(64, '0')}${'0'.repeat(128)}` })) })));
  const day = Date.UTC(2023, 11, 15); const c = await priceChart({ coins: ['btc'], when: { day } }, { fetchImpl }); assert.ok(Math.abs(c.data.mark.value - priceAt((day + 864e5) / 1000)) < 30, `${c.data.mark.value}`); assert.match(c.data.credit, /Uniswap/); assert.equal(c.data.mark.at, day); await assert.rejects(priceChart({ coins: ['xrp'], when: { day: Date.UTC(2023, 6, 13) } }, { fetchImpl }), (e) => e.code === 'need_file');
  let csv = 'Date,Open,Close\n'; for (let i = 0; i < 400; i += 1) csv += `${new Date(Date.UTC(2023, 0, 1) + i * 864e5).toISOString().slice(0, 10)},1,"${0.4 + i / 1000}"\n`; addOwn({ coin: 'xrp', text: csv, from: 'My export' }); const x = await priceChart({ coins: ['xrp'], when: { day: Date.UTC(2023, 6, 13) } }); assert.ok(Math.abs(x.data.mark.value - 0.593) < 1e-9); assert.match(x.data.credit, /My export/); forgetOwn('xrp'); assert.throws(() => addOwn({ coin: 'xrp', text: 'a,b\n1,2', from: 'x' })); assert.equal(dayOf('2023-13-45'), null); assert.equal(dayOf('12/15/2023'), day);
  const { createCanvas } = await import('@napi-rs/canvas'); const { THEMES } = await import('../utils/looks.js'); const theme = Object.values(THEMES)[0]; const shot = (data) => { const canvas = createCanvas(1200, 700); chartScene({ scene: { kind: 'chart', heading: '', chart: { type: 'price' }, data, narration: '' }, time: { start: 0, end: 8, sentences: [{ text: 'x', start: 0, end: 8, words: [] }] }, theme, box: { x: 0, y: 0, w: 1200, h: 700 }, tall: false, fonts: null }).draw(canvas.getContext('2d'), 7.5); return canvas.data(); }; assert.ok(!shot(c.data).equals(shot({ ...c.data, mark: undefined })), 'the day you asked for is marked');
});

// A chart of the last year has no single day in it. Its source was read all the same, and one that wasn't still says so.
test('a chart counts as read, with or without one day in it, and a page that is gone does not', async () => {
  const { checkAsked, sourcesOf } = await import('../agents/talk-agent.js'); const today = Date.UTC(2023, 11, 31); let csv = 'Date,Close\n'; for (let i = 0; i < 400; i += 1) csv += `${new Date(today - (399 - i) * 864e5).toISOString().slice(0, 10)},${(0.4 + i / 1000).toFixed(3)}\n`; addOwn({ coin: 'xrp', text: csv, from: 'My export' });
  const span = await priceChart({ coins: ['xrp'], when: { days: 90 } }, { now: today }); const day = await priceChart({ coins: ['xrp'], when: { day: Date.UTC(2023, 9, 1) } }, { now: today }); forgetOwn('xrp'); assert.equal(span.data.mark, undefined); assert.match(span.facts.text, /^XRP, October 2, 2023 to December 31, 2023: \$0\.709 on October 2, 2023\. \$0\.799 on December 31, 2023\. Up 12\.7%\. Highest daily price \$0\.799/); assert.match(day.facts.text, /^XRP on October 1, 2023: \$0\.708\.\n/);
  const video = { folder: fs.mkdtempSync(path.join(os.tmpdir(), 'read-')) }; const ask = (id, kind, got) => ({ id, by: 'said', state: 'on', ok: true, want: { kind }, got }); const of = (c) => ({ scene: { kind: 'chart', data: c.data }, says: c.says, source: { name: c.facts.name, url: c.facts.url || 'https://prices.example' } }); const page = { scene: { kind: 'source' }, source: { name: 'A page', url: 'https://page.example' } };
  const both = { ...span, data: { ...span.data, growth: true, series: ['XRP', 'Bitcoin'].map((name) => ({ name, kind: 'percent', points: [{ at: today - 864e5, value: 0 }, { at: today, value: -4.26 }] })) } }; const list = { kind: 'voice', asks: [ask('a', 'chart', of(span)), ask('b', 'chart', of(day)), ask('c', 'chart', of(both)), ask('d', 'page', page)] }; const read = sourcesOf(video, list);
  assert.deepEqual(read.map((s) => s.error), [undefined, undefined, undefined, 'nothing was read']); assert.match(read[2].text, /Bitcoin, .*: down 4\.3%\./); const script = (narration) => ({ title: 'XRP chart', thumbnail: '', description: '', notes: [], sources: [], scenes: [{ heading: '', items: [], narration }] }); const facts = checkAsked(script('XRP went up 12.7% since October.'), read.slice(0, 2), list); assert.deepEqual(facts.unreadSources, []); assert.equal(facts.figures[0].status, 'in source'); assert.equal(facts.needsReview, false);
  assert.equal(checkAsked(script('XRP went up 55% since October.'), read.slice(0, 2), list).figures[0].status, 'not found'); assert.deepEqual(checkAsked(script('Hello.'), read, list).unreadSources.map((s) => s.name), ['A page']);
});
test('Claude can read the list, but the yes to a law and the recordings stay with the owner', () => {
  const guard = path.join(import.meta.dirname, '..', '.claude', 'hooks', 'guard.mjs'); const blocked = (input) => spawnSync(process.execPath, [guard], { input: JSON.stringify({ tool_input: input }) }).status === 2;
  for (const ok of [{ command: 'cat data/videos/x/asks.json' }, { file_path: 'data/videos/x/asks.json' }, { command: 'node cli.js talk "C:\\Users\\me\\recording\\one.m4a"' }, { command: 'node cli.js asked 2026-x --look paper' }, { file_path: 'utils/ask/record.js', new_string: 'x' }]) assert.equal(blocked(ok), false, JSON.stringify(ok));
  for (const no of [{ command: 'sed -i s/a/b/ data/videos/x/asks.json' }, { command: 'cat x > data/videos/x/asks.json' }, { command: 'curl -X POST http://localhost:3456/api/videos/x/asks/a1' }, { file_path: 'C:\\bot\\data\\videos\\x\\asks.json', content: '{}' }, { file_path: 'C:\\bot\\data\\videos\\x\\recording\\words.json' }, { command: 'ls data/videos/x/recording' }, { command: 'ls data/talk' }, { command: 'cat D:\\bot\\data\\my-voice\\me.wav' }, { command: 'cat .env' }]) assert.equal(blocked(no), true, JSON.stringify(no));
});

test('a figure you only asked to see is checked too, and a real person may speak from experience', async () => {
  const { checkAsked } = await import('../agents/talk-agent.js'); const script = { title: 'Scams', thumbnail: '', description: '', notes: [], scenes: [{ heading: '', items: [], narration: 'I have worked in security for years. Be careful.' }] };
  const list = (kind) => ({ kind, asks: [{ id: 'a1', state: 'on', ok: true, want: { kind: 'number', big: '$16.6 billion' }, got: { scene: { kind: 'number', heading: '', big: '$16.6 billion', label: 'lost' } } }] });
  const facts = checkAsked(script, [], list('voice')); assert.equal(facts.figures.length, 1); assert.equal(facts.figures[0].status, 'not found'); assert.equal(facts.figures[0].where, 'what you asked for on screen'); assert.equal(facts.warnings.length, 0); assert.ok(facts.needsReview);
  assert.equal(checkAsked(script, [{ name: 'FBI', url: 'https://www.ic3.gov', text: 'Losses reached $16.6 billion.' }], list('voice')).needsReview, false); assert.equal(checkAsked(script, [], list('typed')).warnings.length, 1);
});
test('typed words are enough on the list, and never in a recording', () => {
  for (const [t, about] of [['rotary phone', 'rotary phone'], ['The ocean at night', 'ocean at night'], ['old phone, full screen', 'old phone']]) { assert.equal(understand(t).kind, null, t); const w = understand(t, { typed: true }); assert.equal(w.kind, 'clip'); assert.equal(w.about, about); } for (const t of ['it', 'yes', 'nothing', 'I was thinking about how my uncle once lost all of his money']) assert.equal(understand(t, { typed: true }).kind, null, t);
  assert.equal(understand('18 USC 1343', { typed: true }).kind, 'law'); const list = { asks: [], scenes: [{ words: 9 }] }; const a = add(list, { text: 'rotary phone', after: { scene: 0, word: 2 } }); assert.equal(a.want.kind, 'clip'); a.want = { kind: null, open: '?' }; assert.equal(anew(a).want.kind, 'clip'); change(list, a.id, { text: 'a red barn' }); assert.deepEqual([a.want.about, a.got], ['red barn', null]);
});
test('words for a clip get plainer, and never empty', () => { assert.deepEqual(plainer('old phone ringing'), ['old phone', 'phone']); assert.deepEqual(plainer('a wedding ring'), ['wedding ring']); assert.deepEqual(plainer('phone'), []); assert.deepEqual(plainer('running'), []); });
test('the page never reads a part of something that may not be there yet', () => { for (const f of fs.readdirSync(path.join(paths.root, 'dashboard')).filter((x) => x.endsWith('.js'))) { const t = fs.readFileSync(path.join(paths.root, 'dashboard', f), 'utf8'); for (const [all, , name] of t.matchAll(/((\b\w+)\?\.[\w?.]+ ?(?:[<>]=?|[!=]==) ?\(?)(?:\2)\.\w+/g)) if (!/&&/.test(all)) assert.fail(`${f}: ${all} breaks while ${name} is empty`); } });
