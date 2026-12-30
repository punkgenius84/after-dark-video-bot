import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { speak, forSpeech, kokoroReady, chooseEngine, RATE } from '../utils/tts.js';
import { DEFAULT_SETTINGS, paths } from '../utils/config.js';
import { installPack } from '../utils/packs.js';
import { sayNumbers } from '../utils/say-numbers.js';
import { compare, pausesIn, speakAsMe, addMyVoice, evenLevel, forgetMyVoice, hearAll } from '../utils/my-voice.js';
import { writeWav } from '../utils/wav.js';
import { checkPitch, pitchOf, shiftPitch } from '../utils/pitch.js';

test('text is cleaned for reading aloud', () => { assert.equal(forSpeech('Go to https://www.ftc.gov — now & then'), 'Go to F T C dot gov, now and then'); });
// sherpa-onnx 2.x silently skips numbers and names like XRP. This catches it if
// someone upgrades the package.
test('the offline voice says numbers and names out loud', { skip: !kokoroReady() && 'the voice is not downloaded (node cli.js voice)' }, async () => {
  const long = async (t) => (await speak(t, { engine: 'kokoro', settings: DEFAULT_SETTINGS, cacheDir: path.join(temp, 'voices') })).length / RATE;
  const [plain, numbers, name] = [await long('The total was.'), await long('The total was 971 in 2025.'), await long('The total was XRP.')]; assert.ok(numbers > plain + 1.2, `${numbers} against ${plain}`); assert.ok(name > plain + 0.4, `${name} against ${plain}`);
});
test('a voice download that isn\'t the tested file is not opened', async () => {
  const old = paths.models; paths.models = path.join(temp, 'models'); try { await assert.rejects(installPack('copy', { fetchImpl: async () => new Response('something else'), print: () => {} }), /didn't open it/); assert.deepEqual(fs.readdirSync(paths.models), []); } finally { paths.models = old; }
});
test('figures are written out before a copied voice reads them', () => {
  assert.equal(sayNumbers('In 2025, 971 people lost $17.4 million, up 13%.'), 'In twenty twenty five, nine hundred seventy one people lost seventeen point four million dollars, up thirteen percent.');
  assert.equal(sayNumbers('XRP hit $0.96 at 5:05 pm on the 21st'), 'X R P hit ninety six cents at five oh five P M on the twenty first');
});
test('hearing the line back: a wrong figure fails, spelling doesn\'t', () => {
  assert.deepEqual(compare('XRP lost $17.4 million.', 'xrp lost 17.4 million dollars'), { wrong: 0, figuresMatch: true });
  // The line reaches this written out, and the listener answers in figures.
  for (const [meant, heard] of [['a five million dollar scam', 'a $5 million scam'], ['It costs five to ten dollars.', 'It costs $5 to $10.'], ['On December twenty eighth, twenty twenty six', 'On December 28th, 2026'], ['eighteen U S C thirteen forty three', '18 U.S.C. 1343'], ['at five oh five P M', 'at 5.05pm']]) assert.deepEqual(compare(meant, heard), { wrong: 0, figuresMatch: true }, heard);
  assert.equal(compare('On December twenty eighth', 'On December 27th').figuresMatch, false); assert.equal(compare('five to ten dollars', '$5 to $12').figuresMatch, false);
  assert.equal(compare('They lost $17.4 million.', 'They lost $17 million.').figuresMatch, false); assert.equal(compare('They lost $17.4 million.', 'They lost 774 million.').figuresMatch, false);
});
test('a unit that the listener adds is no fault, a wrong figure or another unit is', () => {
  for (const [meant, heard] of [['Right now they\'re at about 279 billion.', 'Right now they\'re at about $279 billion.'], ['An app pays you 3 or 4%.', 'An app pays you 3% or 4%.'], ['It went from 5 to 10 dollars.', 'It went from $5 to $10.']]) assert.deepEqual(compare(meant, heard), { wrong: 0, figuresMatch: true }, heard);
  for (const [meant, heard] of [['It is at 297 billion.', 'It is at $279 billion.'], ['It costs 4 dollars.', 'It costs 4 percent.'], ['It costs 4 dollars.', 'It costs 4 cents.'], ['Up 3 or 4%.', 'Up 3% or 5%.'], ['Pay 5 dollars for 10.', 'Pay 5 for 10 dollars.'], ['It fell 4%.', 'It fell four.4%']]) assert.equal(compare(meant, heard).figuresMatch, false, heard);
  assert.ok(compare('It costs 4 dollars.', 'It costs 4.').wrong > 0, 'a word that was left out still counts as a word');
});
test('a name counts as heard when it sounds the same, and nothing else does', () => {
  for (const [meant, heard] of [['Kim Raodu thinks hitting ten dollars by twenty thirty looks unlikely.', 'Kim Raudou thinks hitting $10 by 2030 looks unlikely.'], ['Then Lingqi Zhao wrote to MindPost.', 'Then Lingxi Zhao wrote to Mindpost.'], ['We asked Mr Okonkwo about it.', 'We asked Mr. O Konk wo about it.'], ['It was Leah and Thiago.', 'It was Lea and Tiago.']]) { const r = compare(meant, heard); assert.equal(r.wrong, 0, heard); assert.equal(r.named, true); assert.equal(r.figuresMatch, true); }
  for (const [meant, heard] of [['Kim Raodu thinks so.', 'Kim Patel thinks so.'], ['Most wallets are fine.', 'Must wallets are fine.'], ['The wallet is fine.', 'The wallets is fine.'], ['We asked Ripple.', 'We asked.'], ['The bank said no to Bill.', 'The bunk said no to Bill.']]) assert.ok(compare(meant, heard).wrong > 0.05, heard); assert.equal(compare('Ann Seven lost five dollars.', 'Ann Seven lost nine dollars.').figuresMatch, false);
  // The stop from a real video: hardly a pause after the warm-up, and a name the listener can't spell.
  const line = 'Kim Raodu thinks hitting ten dollars by twenty thirty looks unlikely.'; const runOn = new Int16Array(RATE * 5.4); runOn.fill(9000, 0, RATE * 0.8); runOn.fill(9000, RATE * 0.92); let tries = 0; const hear = (heard) => (x) => (x.length / RATE < 1.5 ? 'Let me tell you something.' : heard); const say = () => { tries += 1; return runOn; };
  const said = speakAsMe(line, { say, hear: hear('Kim Raudou thinks hitting $10 by 2030 looks unlikely.') }); assert.equal(tries, 1); assert.equal(said.named, true); assert.ok(said.samples.length / RATE < 4.6);
  // Another word heard wrong: all tries, then the best one, as with a clear pause. A wrong first word or figure still stops it.
  tries = 0; assert.equal(speakAsMe(line, { say, hear: hear('Kim Raodu thinks hitting $10 by 2030 seems unlikely.') }).heard, 'Kim Raodu thinks hitting $10 by 2030 seems unlikely.'); assert.equal(tries, 10); for (const bad of ['Kim Raodu thinks hitting $10 by 2030 looks likely.', 'Ham Raodu thinks hitting $10 by 2030 looks unlikely.', 'Kim Raodu thinks hitting $12 by 2030 looks unlikely.']) assert.throws(() => speakAsMe(line, { say, hear: hear(bad) }), /misread|right/, bad);
});
// One word can turn a line around, and then it doesn't matter that all the others are right.
test('a line that came out as its opposite never counts as said', () => {
  for (const [meant, heard] of [['Hitting ten by June looks unlikely.', 'Hitting ten by June looks likely.'], ['You can\'t get it back.', 'You can get it back.'], ['Prices rose in March.', 'Prices fell in March.'], ['It is not a bank.', 'It is a bank.'], ['Pay after you check it.', 'Pay before you check it.']]) assert.equal(compare(meant, heard).turned, true, heard);
  for (const [meant, heard] of [['You can\'t lose it.', 'You cannot lose it.'], ['It isn\'t legal.', 'It is not legal.'], ['There is no fee.', 'There is know fee.'], ['I know there is no way.', 'I no there is no way.'], ['He left without it.', 'He left with out it.'], ['It went into the bank.', 'It went in to the bank.']]) assert.equal(compare(meant, heard).turned, undefined, heard);
});
// A lead sentence, a pause, then the line, as the copier says it.
const withLead = (seconds, pause = 0.25) => { const a = RATE * 0.2; const b = Math.round(RATE * pause); const x = new Int16Array(a + b + RATE * seconds); x.fill(9000, 0, a); x.fill(9000, a + b); return x; };
test('the line starts after the pause where it is heard whole', () => {
  const [pause, ...others] = pausesIn(withLead(2)); assert.ok(pause.long); assert.equal(others.length, 0); assert.ok(Math.abs(pause.at / RATE - 0.39) < 0.02, `${pause.at}`); assert.deepEqual(pausesIn(withLead(2, 0.05)), []); assert.deepEqual(pausesIn(new Int16Array(RATE)), []);
  let tries = 0; speakAsMe('Not yet, friend.', { say: () => { tries += 1; return withLead(2, tries === 1 ? 0.05 : 0.25); }, hear: () => 'Not yet, friend.' }); assert.equal(tries, 2);
  const leftover = new Int16Array(RATE * 3.05); leftover.fill(9000, 0, RATE * 0.2); leftover.fill(9000, RATE * 0.3, RATE * 0.4); leftover.fill(9000, RATE * 0.65);
  const clean = speakAsMe('Not yet, friend.', { say: () => leftover, hear: () => 'Not yet, friend.' }); assert.ok(Math.abs(clean.samples.length / RATE - 2.44) < 0.03, `${clean.samples.length / RATE}`);
  const heard = ['Or put a PIN on the account today and keep it private so that nobody else can use it.', 'Put a PIN on the account today and keep it private so that nobody else can use it.'];
  const said = speakAsMe(heard[1], { say: () => withLead(6), hear: () => heard.shift() ?? '' }); assert.match(said.heard, /^Put/); assert.equal(said.wrong, 0);
});
test('a take that runs straight on is cut only at a gap with the whole warm-up before it', () => {
  // Lead, a short gap, the line's first word, a gap inside the line, the rest.
  const runOn = new Int16Array(RATE * 3); runOn.fill(9000, 0, RATE * 0.8); runOn.fill(9000, RATE * 0.92, RATE * 1.1); runOn.fill(9000, RATE * 1.22); const lead = 'Let me tell you something.'; const line = 'Most wallets are a list of words.';
  const listener = (atFirst, atSecond) => (samples) => { const s = samples.length / RATE; return s > 2.9 ? `${lead} ${line}` : s < 1 ? lead : s < 1.3 ? atSecond[0] : s > 2 ? atFirst : atSecond[1]; };
  const said = speakAsMe(line, { say: () => runOn, hear: listener(line, [`${lead} Most`, 'Wallets are a list of words.']) }); assert.ok(Math.abs(said.samples.length / RATE - 2.12) < 0.03, `${said.samples.length / RATE}`); assert.equal(said.heard, line);
  // Both gaps sound right to the listener, so nobody knows which is real. It must not guess.
  let tries = 0; assert.throws(() => speakAsMe(line, { say: () => { tries += 1; return runOn; }, hear: listener(line, [lead, line]) }), /ran its warm-up words into it 10 times.*Press Make this video again/); assert.equal(tries, 10);
  // Noise in the pauses of a noisy recording doesn't hide them.
  const noisy = withLead(2); for (let i = 0; i < noisy.length; i += 1) noisy[i] += i % 2 ? 700 : -700; assert.equal(pausesIn(noisy).filter((x) => x.long).length, 1);
});
test('a misread line is spoken again, and a line it can\'t say stops the job', () => {
  const second = withLead(2); const heard = ['They lost 774 million.', 'They lost $17.4 million.']; let tries = 0;
  speakAsMe('They lost $17.4 million.', { say: () => { tries += 1; return second; }, hear: () => heard.shift() }); assert.equal(tries, 2);
  assert.throws(() => speakAsMe('They lost $17.4 million.', { say: () => second, hear: () => 'They lost 774 million.' }), /didn't say this line right/);
  assert.throws(() => speakAsMe('No, not yet.', { say: () => withLead(19), hear: () => 'No, not yet.' }), /nothing usable/);
});
test('your voice needs its owner\'s OK and a usable recording, and never falls back to another', async () => {
  const file = path.join(temp, 'me.wav'); const talk = (seconds, noise, gain = 1) => Int16Array.from({ length: RATE * seconds }, (_, i) => { const t = i / RATE; const on = t % 2 < 1.6; return gain * ((on ? Math.sin(t * 900) * 9000 * Math.abs(Math.sin(t * 9)) : 0) + (Math.random() - 0.5) * noise); });
  writeWav(file, talk(20, 40), RATE); await assert.rejects(addMyVoice(file, {}), /--mine yes/);
  assert.throws(() => chooseEngine({ ...DEFAULT_SETTINGS, voiceEngine: 'mine' }), /isn't added yet/);
  for (const [bad, why] of [[talk(5, 40), /only \d+ seconds/], [talk(20, 9000), /background noise/], [talk(20, 1, 0.003), /too quiet/]]) { writeWav(file, bad, RATE); await assert.rejects(addMyVoice(file, { mine: true }), why); }
  writeWav(file, talk(20, 40), RATE); await assert.rejects(addMyVoice(file, { mine: true, from: 15, print: () => {} }), /start at 10 or earlier/); await assert.rejects(addMyVoice(file, { mine: true, from: NaN, print: () => {} }), /start at/); await addMyVoice(file, { mine: true, from: 4.5, print: () => {} }); assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'my-voice', 'about.json'))).seconds, 15.5); await addMyVoice(file, { mine: true, print: () => {} }); assert.ok(fs.existsSync(path.join(process.env.DATA_DIR, 'my-voice', 'voice.wav'))); forgetMyVoice(); assert.ok(!fs.existsSync(path.join(process.env.DATA_DIR, 'my-voice')));
});
test('the pitch moves up without changing the length, and only by a sensible amount', async () => {
  const hum = Int16Array.from({ length: RATE * 2 }, (_, i) => { let v = 0; for (let h = 1; h < 12; h += 1) v += Math.sin(i / RATE * 2 * Math.PI * 110 * h) / h; return v * 5000; });
  const up = await shiftPitch(hum, RATE, 3, path.join(temp, 'hum')); const [a, b] = [pitchOf(hum, RATE), pitchOf(up, RATE)]; assert.ok(Math.abs(a.hertz - 110) <= 2, `${a.hertz}`); assert.ok(Math.abs(12 * Math.log2(b.hertz / a.hertz) - 3) < 0.4, `${b.hertz}`);
  assert.ok(Math.abs(up.length - hum.length) < RATE * 0.02); assert.equal(await shiftPitch(hum, RATE, 0, 'x'), hum); assert.throws(() => checkPitch(12), /from -6 to 6/); assert.throws(() => checkPitch('high'), /from -6 to 6/); assert.equal(pitchOf(new Int16Array(RATE), RATE), null); assert.ok(a.range < 1);
});
test('the copier is set to hear the whole sample, and only the version this was made for is touched', () => {
  const head = Buffer.concat([Buffer.from('xx/Constant_1_output_0..B\n\x12\x14/Constant_2_output_0\x1a\x0b/Constant_2"\x08Constant*\x18\n\x05value*\x0c\x10\x07J\x08', 'latin1'), Buffer.from([0x80, 0x61, 0, 0, 0, 0, 0, 0]), Buffer.alloc(3000, 7)]);
  const file = path.join(temp, 'encoder.onnx'); fs.writeFileSync(file, head); const spot = head.indexOf(Buffer.from([0x80, 0x61, 0, 0]));
  assert.equal(hearAll(file, 480001), true); const now = fs.readFileSync(file); assert.equal(now.readBigInt64LE(spot), 481920n); now.writeBigInt64LE(24960n, spot); assert.deepEqual(now, head); assert.equal(hearAll(file, 480001), false);
  fs.writeFileSync(file, Buffer.alloc(3000, 7)); assert.throws(() => hearAll(file, 480000), /not the version/); assert.deepEqual(fs.readFileSync(file), Buffer.alloc(3000, 7));
});
test('a quiet recording is brought up to a normal level without crackling', () => {
  const quiet = Int16Array.from({ length: RATE * 3 }, (_, i) => Math.sin(i / 20) * (i % RATE < 200 ? 3000 : 300)); const even = evenLevel(quiet); let top = 0; for (const v of even) top = Math.max(top, Math.abs(v)); const rms = Math.sqrt(even.reduce((s, v) => s + v * v, 0) / even.length); assert.ok(top <= 32500 && top > 25000, `${top}`); assert.ok(rms > 2800 && rms < 4500, `${rms}`);
});

test('words that sound the same count as heard and are listed, and a different word still fails', () => {
  for (const [meant, heard] of [['Locate the hole Press for five seconds Re-pair if needed.', 'Locate the whole press for 5 seconds, repair if needed.'], ['Locate the hole.', 'Locate the whole.'], ['They like their new house.', 'They like there knew house.'], ['Buy the holes in pairs.', 'By the wholes in pears.'], ['Pay for it.', 'Pay 4 it.']]) { const r = compare(meant, heard); assert.equal(r.wrong, 0, heard); assert.equal(r.named, true, heard); assert.equal(r.figuresMatch, true, heard); assert.equal(r.turned, undefined, heard); }
  for (const [meant, heard] of [['The price went up.', 'The prize went up.'], ['Check the seal.', 'Check the wheel.'], ['Buy the hole.', 'Buy the.'], ['Buy the hole.', 'Buy the whole hole.']]) assert.ok(compare(meant, heard).wrong > 0.05, heard);
  for (const [meant, heard] of [['Buy the dip.', 'Sell the dip.'], ['Turn the water on first.', 'Turn the water off first.'], ['Turn it to the right.', 'Turn it to the left.'], ['There are three ways to stop them.', 'There are three ways to start them.'], ['Do not sell.', 'Do cell.'], ['I know you do not.', 'I no you do.']]) assert.equal(compare(meant, heard).turned, true, heard); assert.equal(compare('It has five holes.', 'It has nine wholes.').figuresMatch, false);
});
test('a line heard the same way in most tries goes on and is listed, but never a figure or an opposite', () => {
  let n = 0; const say = () => { n += 1; return withLead(2); }; const go = (line, hear) => { n = 0; return speakAsMe(line, { say, hear }); };
  const r = go('Clean the lens.', () => 'Clean the lands.'); assert.equal(n, 10); assert.equal(r.heard, 'Clean the lands.'); assert.equal(r.named, true);
  const answers = ['Clean the lands.', 'Clean a fence.', 'Lean the lens on.', 'Green thee.', 'Clean.']; assert.throws(() => go('Clean the lens.', () => answers[n % 5]), /right/, 'heard another way each time');
  for (const [line, heard] of [['Pay five now.', 'Pay nine now.'], ['You can sell.', 'You can\'t sell.'], ['Check the seal.', 'Check the wheel.'], ['Clean the lens.', 'Clean lens.'], ['Sell it.', 'Tell it.']]) assert.throws(() => go(line, () => heard), /right/, heard);
});
