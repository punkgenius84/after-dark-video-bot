// Pages have to be about the subject, and every question to Gemini has to go out also when nobody
// hands over a way to send it. The tests used to bring their own, which hid that one never did.
import './helpers.js';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { onlyAbout, sharesCore } from '../utils/on-subject.js';
import { aiWords, cutShots } from '../utils/footage-words.js';
import { findFootage } from '../utils/footage.js';
import { aiLaws } from '../utils/ask/law.js';
import { geminiWriter } from '../utils/writers.js';
import { parseScript } from '../utils/script-file.js';

const real = globalThis.fetch; afterEach(() => { globalThis.fetch = real; process.env.GEMINI_API_KEY = ''; });
const BRAIN = 'Comparing artificial intelligence learning speeds directly against human brain cells';
const page = (name, text, more = {}) => ({ name, url: 'https://example.com/a', text: `${text} `.repeat(4), kind: 'news', ...more });
const TIRES = page('Chemical from car tires might disrupt human brain cells and promote dementia (example.com, December 28, 2026)', 'A compound that wears off car tires may harm human brain cells, a lab study says. The team put the chemical on cells grown in a dish and saw changes that are linked to dementia.');
const FITS = [
  [BRAIN, page('Living neurons learn a game faster than AI, study finds', 'Human brain cells grown on a chip learned a simple game in fewer tries than an AI program. The team measured how quickly each one learned.')],
  ['How SIM swap scams steal your phone number', page('FBI warns of rising SIM swapping', 'Thieves who take over a phone number with a SIM swap can get into bank accounts, the FBI says. The scam starts with a call to the carrier.')],
  ['Fake wallet apps in the app stores', page('Fake crypto wallet found in app store', 'A fake wallet app was in the store for weeks. Users who typed their seed phrase in the app lost their coins.')],
  ['Bitcoin price falls below its yearly low', page('Bitcoin drops to its lowest price this year', 'Bitcoin fell again on Monday. The price went below the low from January, and traders look at the next level.')],
];
const WRONG = [[BRAIN, TIRES], ['How SIM swap scams steal your phone number', page('New phone comes with a bigger screen', 'The phone has a bigger screen and a better camera. Its number one feature is the battery.')], ['Bitcoin price falls below its yearly low', page('Egg prices fall for a third month', 'The price of eggs fell again. A carton costs less than a year ago.')]];

test('without Gemini, the words that name the subject decide', () => { for (const [s, p] of FITS) assert.ok(sharesCore(s, p.name, p.text), `${s}: ${p.name}`); for (const [s, p] of WRONG) assert.ok(!sharesCore(s, p.name, p.text), `${s}: ${p.name}`); });
const google = (answer) => { const calls = []; globalThis.fetch = async (url, o) => { const u = new URL(url); if (u.hostname !== 'generativelanguage.googleapis.com') throw new TypeError('fetch failed'); const body = JSON.parse(o.body); calls.push({ url: u.href, prompt: body.contents[0].parts.at(-1).text }); const said = answer(calls.at(-1).prompt); return typeof said === 'number' ? Response.json({ error: { message: 'busy' } }, { status: said }) : Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(said) }] } }] }); }; process.env.GEMINI_API_KEY = 'test-key'; return calls; };
test('Gemini reads the headline and the first lines, and a small model does it', async () => {
  const calls = google(() => ({ pages: [{ n: 1, about: false }, { n: 2, about: true }] })); const good = FITS[0][1]; assert.deepEqual(await onlyAbout(BRAIN, [TIRES, good]), [good]); assert.equal(calls.length, 1); assert.match(calls[0].url, /flash-lite/); assert.match(calls[0].prompt, /car tires/);
  google(() => 503); assert.deepEqual(await onlyAbout(BRAIN, [TIRES, good]), [good], 'no answer: the words decide'); google(() => ({ pages: [{ n: 9, about: true }] })); assert.deepEqual(await onlyAbout(BRAIN, [TIRES, good]), [good], 'nor does a useless one'); assert.deepEqual(await onlyAbout(BRAIN, []), []);
});

const SCRIPT = parseScript('title: Two locks\ndescription: x\ntags: locks\n## Two locks beat one\n[title]\nA second lock on the front door slows a thief down.\n');
test('every question to Gemini goes out by itself, with nothing handed over', async () => {
  const shots = cutShots(SCRIPT); let calls = google(() => ({ shots: [{ n: 1, search: ['door lock close up'] }] })); const got = await aiWords(shots, SCRIPT, [false]); assert.deepEqual(got.words, [['door lock close up']]); assert.equal(calls.length, 1);
  calls = google(() => ({ shots: [{ n: 1, search: ['brass key in lock'] }] })); const plan = await findFootage({ script: SCRIPT, format: 'wide', ai: true }); assert.equal(calls.filter((c) => c.prompt.includes('stock footage')).length, 1, 'the real way, as in a video'); assert.deepEqual(plan.shots[0].words, ['brass key in lock']);
  calls = google(() => ({ laws: [] })); await aiLaws('wire fraud', 'they used the phone'); assert.equal(calls.length, 1); calls = google(() => ({ ok: true })); await geminiWriter()('hi', {}); assert.equal(calls.length, 1);
});
test('a mistake in the bot is never called a lost connection', async () => {
  process.env.GEMINI_API_KEY = 'test-key'; globalThis.fetch = async () => { undefined.nothing(); }; await assert.rejects(geminiWriter()('hi', {}), (e) => e.why === 'odd' && !/internet|reached/.test(e.message)); globalThis.fetch = async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); }; await assert.rejects(geminiWriter()('hi', {}), (e) => e.why === 'offline');
});
