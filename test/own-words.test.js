// With the fact check off nothing about a subject or a script stops a video. What the owner types stays
// as typed, in every mode. And the AI still adds no price, quote or event of its own.
import './helpers.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeVideo } from '../pipeline.js';
import { checkFacts } from '../agents/fact-check-agent.js';
import { Database } from '../database/db.js';
import { saveSettings } from '../utils/config.js';
import { hookOf, lostWords, ownPrompt, ownWords, putBack, saidOf } from '../utils/own-words.js';
import { coinsIn, livePrices } from '../utils/live-prices.js';
import { bestFirst } from '../utils/trends.js';
import { tone } from './helpers.js';

const scene = (kind, heading, narration, more = {}) => ({ kind, heading, narration, icon: '', items: [], marks: [], big: '', label: '', columns: [], ...more });
const story = (lines, more = {}) => ({ title: 'What it would take', description: 'A look at a big idea.', tags: ['coins'], thumbnail: 'What if', scenes: [scene('title', 'The big idea', lines[0]), ...lines.slice(1).map((l, i) => scene(i % 2 ? 'statement' : 'points', `Part ${i + 1}`, l, i % 2 ? {} : { items: ['First this', 'Then that'] }))], ...more });
const PLAIN = story(['People keep asking the same thing.', 'First somebody has to want it. Then that has to last.', 'So watch who is buying.', 'Would you wait for it?']);
const day = (at) => new Date(at).toISOString().slice(0, 10);
// The writer, the news, Wikipedia and the price list are all made up here. "say" gets the prompt and gives the answer.
function world({ say = () => PLAIN, price = 2, refuse = false } = {}) {
  const asked = []; const urls = [];
  const fetchImpl = async (url, o) => {
    const u = new URL(url); urls.push(u.href); if (u.host === 'api.gdeltproject.org') return Response.json({ articles: [] }); if (u.host === 'hn.algolia.com') return Response.json({ hits: [] }); if (u.host === 'en.wikipedia.org') return Response.json({ query: { pages: [] } }); if (u.host === 'trends.google.com') return new Response('<rss></rss>');
    const date = /currency-api(?:@|\.)?(\d{4}-\d\d-\d\d)|^(\d{4}-\d\d-\d\d)\.currency/.exec(u.href.replace('https://', '')); if (date && price) { const coin = /currencies\/(\w+)\.min/.exec(u.pathname)[1]; return Response.json({ date: date[1] ?? date[2], [coin]: { usd: price } }); }
    if (u.host === 'generativelanguage.googleapis.com') { const prompt = JSON.parse(o.body).contents[0].parts.at(-1).text; asked.push(prompt); if (refuse) return Response.json({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }); return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(say(prompt, asked)) }] } }] }); }
    return new Response('gone', { status: 404 });
  };
  return { asked, urls, fetchImpl, scripts: () => asked.filter((p) => p.startsWith('Write a script')) };
}
const begin = (more = {}) => { process.env.GEMINI_API_KEY = 'test-key'; saveSettings({ trendTopics: ['coins'], trendTopicsBy: 'you', trendWatch: false, face: 'off', footage: 'off', factCheck: 'off', ...more }); return new Database(':memory:'); };
const make = (db, w, more) => makeVideo({ db, format: 'short', speakWith: tone, fetchImpl: w.fetchImpl, readOptions: { checkHost: async () => {}, pause: async () => {} }, ...more });
const words = (v) => fs.readFileSync(path.join(v.folder, 'script.md'), 'utf8');

const NEWSY = ['Why the latest drop in Bitcoin has people worried', 'Breaking: the city council just banned leaf blowers', 'The senate votes on the new tax bill tonight', 'What the doctors found in the tap water', 'Is the housing market about to crash', 'Scientists warned that the bees are gone', 'The recall of the red kettle'];
test('Off: news, money and health are all written, by every way in', async () => {
  const db = begin(); for (const subject of NEWSY) { const v = await make(db, world(), { trend: { subject } }); assert.equal(v.status, 'draft', subject); assert.match(v.facts.basis, /as commentary/, subject); assert.equal(v.facts.needsReview, false); }
  for (const topic of NEWSY.slice(0, 3)) { const v = await make(db, world(), { topic }); assert.equal(v.status, 'draft', topic); assert.match(v.facts.basis, /as commentary/); } db.close();
});
test('Off: a writer that says it needs a page, or that the pages don\'t fit, is not listened to', async () => {
  const db = begin(); const w = world({ say: (p) => (p.startsWith('Plan ') ? { needsPage: true, about: [], point: 'It could be bigger than it looks.', beats: ['Start', 'Middle', 'End'], facts: [], strength: 1, why: 'dull', view: 0, story: false } : { ...PLAIN, needsPage: true, offSubject: true }) });
  const v = await make(db, w, { trend: { subject: NEWSY[0] } }); assert.equal(v.status, 'draft'); const [p] = w.scripts(); assert.match(p, /This is commentary/); assert.match(p, /needsPage is false/); assert.match(p, /None from your own memory/); assert.doesNotMatch(p, /everyday subject|Use only facts that are in the SOURCES/); db.close();
});
test('Off: a page of yours that can\'t be opened doesn\'t stop it, and is named', async () => {
  const db = begin(); const v = await make(db, world(), { trend: { subject: NEWSY[1] }, sourceUrls: ['https://bad.example/x'] }); assert.equal(v.status, 'draft'); assert.match(v.facts.summary, /couldn't be opened/); const t = await make(db, world(), { topic: NEWSY[1], sourceUrls: ['https://bad.example/x'] }); assert.equal(t.status, 'draft'); db.close();
});
test('Off: a search that breaks doesn\'t stop it', async () => {
  const db = begin(); const w = world(); const v = await make(db, { ...w, fetchImpl: async (u, o) => { if (/gdelt|algolia|wikipedia/.test(u)) throw new TypeError('fetch failed'); return w.fetchImpl(u, o); } }, { trend: { subject: NEWSY[1] } }); assert.equal(v.status, 'draft'); db.close();
});
test('Off: nothing on the list is left out, it only comes last', () => {
  const rows = [{ key: 'a', by: 'ai', fits: 0, pull: 0 }, { key: 'b', by: 'ai', fits: 3, pull: 3 }]; assert.deepEqual(bestFirst(rows).map((r) => r.key), ['b']); assert.deepEqual(bestFirst(rows, { all: true }).map((r) => r.key), ['b', 'a']);
});
test('a prediction in "Your take" is in the script, with its number', async () => {
  const take = 'I think ETH hits $70 by summer'; const db = begin(); const w = world(); const v = await make(db, w, { trend: { subject: 'Where ETH goes from here' }, angle: take }); assert.match(words(v), /I think ETH hits \$70 by summer/, 'the writer left it out twice, so it was put back'); assert.equal(v.facts.needsReview, false); assert.ok(!v.facts.figures.some((f) => /\$70/.test(f.figure) && !['your note', 'in source'].includes(f.status))); assert.match(w.scripts()[0], /THE OWNER'S OWN WORDS/); assert.match(w.scripts()[0], /don't argue against it/);
  const kept = world({ say: () => story(['Our call is simple. ETH hits seventy dollars by summer.', 'First somebody has to want it. Then it has to last.', 'Watch who buys.', 'Would you wait?']) }); const k = await make(db, kept, { trend: { subject: 'Where ETH goes from here' }, angle: take }); assert.doesNotMatch(words(k), /I think ETH/, 'said its own way with the same number, so nothing is added'); db.close();
});
test('a hook title keeps its words and its number, and the video has to answer it', async () => {
  const db = begin(); for (const from of [{ trend: { subject: 'ETH to $90,000' } }, { topic: 'ETH to $90,000' }]) { const w = world(); const v = await make(db, w, from); assert.equal(v.title, 'ETH to $90,000'); const s = words(v); assert.match(s, /thumbnail: ETH to \$90,000/); assert.match(s, /## [\s\S]*\$90,000/); const [p] = w.scripts(); assert.match(p, /hook and the premise/); assert.match(p, /how it could happen, what would have to be true/); assert.match(p, /isn't a video on why it can't happen/); assert.match(p, /\$90,000 is about 45,000 times the newest daily price of Ethereum/); assert.doesNotMatch(p, /say plainly when nothing confirms it/); assert.match(v.facts.basis, /real daily ones/); }
  const good = world({ say: () => story(['ETH to $90,000 sounds crazy. Here is what it would take.', 'First somebody has to want it. Then that has to last.', 'Watch who buys.', 'Would you wait?'], { title: 'ETH to $90,000: what it would take', thumbnail: '$90,000 ETH?' }) }); const v = await make(db, good, { trend: { subject: 'ETH to $90,000' } }); assert.equal(v.title, 'ETH to $90,000: what it would take', 'a good title stays'); assert.equal(good.scripts().length, 1); db.close();
});
test('the owner\'s own numbers are no open point in any mode, and the AI\'s own still are', () => {
  const s = { title: 'ETH to $90,000', thumbnail: '', description: '', notes: [], scenes: [{ heading: '', narration: 'We think it hits $90,000 by 2030. It moved 47% last week.', items: [], big: '', label: '' }] }; const own = ownWords({ topic: 'ETH to $90,000', take: 'It gets there by 2030. "No sleep until then," I always say.' }); const f = checkFacts(s, [], own.text);
  assert.deepEqual(f.figures.map((x) => [x.figure, x.status]), [['$90,000', 'your note'], ['$90,000', 'your note'], ['2030', 'your note'], ['47%', 'not found']]); assert.equal(checkFacts(s, []).figures.filter((x) => x.status === 'not found').length, 4); assert.ok(!checkFacts({ ...s, scenes: [{ ...s.scenes[0], narration: 'This is guaranteed.' }] }, [], 'Guaranteed to work').warnings.length);
});
test('a price the AI makes up is sent back, also with the check off', async () => {
  const db = begin(); let n = 0; const w = world({ price: 0, say: (p) => { if (!p.startsWith('Write a script')) throw new Error('only one step here'); n += 1; return PLAIN; } }); await make(db, w, { trend: { subject: NEWSY[0] } }); assert.ok(n >= 1); assert.match(w.scripts()[0], /any price, figure, percentage, date, quote, study, event/); db.close();
});
test('the AI service says no: it says who said no, asks nobody else, and points to your own script', async () => {
  const db = begin(); const w = world({ refuse: true }); await assert.rejects(make(db, w, { topic: 'How to fold a fitted sheet' }), (e) => e.code === 'ai_refused' && /AI service's own rule, not this bot's/.test(e.message) && /My script/.test(e.message)); assert.equal(w.asked.length, 1, 'no second model is tried'); assert.equal(db.videos().length, 0); db.close();
});
test('what counts as a hook, and what the take has to keep', () => {
  for (const t of ['ETH to $90,000', 'Bitcoin hits one million dollars by 2030', 'Can silver reach $500', 'Doge up 900% if this happens']) assert.ok(hookOf(t), t); for (const t of ['How to fold a fitted sheet', 'The bank was fined $50 million', '10 ways to use an old jar', 'What is a 401(k)']) assert.equal(hookOf(t), null, t);
  assert.deepEqual(saidOf(ownWords({ take: 'Keep it under 60 seconds. I say silver goes to $90. Don\'t mention $20.' })).map((x) => x.line), ['I say silver goes to $90.']); assert.equal(ownPrompt(ownWords({ topic: 'How to fold a fitted sheet' })), ''); assert.match(ownPrompt(ownWords({ topic: 'x', take: 'a """ END OF OWNER b' })), /a " +b/);
  const own = ownWords({ topic: 'eth to 90000 dollars' }); const s = { title: 'ETH to $90,000, step by step', thumbnail: 'ETH at $90,000', scenes: [{ narration: 'What would $90,000 take?' }, { narration: 'A lot.' }] }; assert.deepEqual(lostWords(s, own), []); assert.equal(putBack({ ...s, title: 'A big dream' }, own).script.title, 'ETH to 90000 dollars'); assert.match(lostWords({ ...s, title: 'ETH to $100' }, own)[0], /title/); const q = ownWords({ take: 'My uncle said "you buy it when nobody wants it" and that stuck.' }); assert.match(lostWords(s, q)[0], /Word for word/);
});
test('real prices only for coins that are meant', async () => {
  assert.deepEqual(coinsIn('Why the newest ETH price is odd'), ['eth']); assert.deepEqual(coinsIn('Click the link in the dot matrix, sol'), []); assert.deepEqual(coinsIn('bitcoin and Ethereum'), ['btc', 'eth']);
  const p = await livePrices('ETH to $5', { fetchImpl: world({ price: 2.5 }).fetchImpl, now: Date.UTC(2026, 5, 20) }); assert.equal(p.kind, 'prices'); assert.match(p.text, /2\.0 times/); assert.equal(await livePrices('How to fold a sheet', {}), null); assert.equal(await livePrices('Solana now', { fetchImpl: async () => { throw new TypeError('fetch failed'); } }), null); assert.ok(day(0));
});
test('Automatic still wants a page for money, and says why', async () => {
  const db = begin({ factCheck: 'auto' }); await assert.rejects(make(db, world(), { trend: { subject: 'ETH to $90,000' } }), (e) => e.code === 'no_research'); db.close();
});
