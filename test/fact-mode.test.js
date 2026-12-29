// The fact check: automatic, on or off. What may be written without a page, and what never is.
import './helpers.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeVideo } from '../pipeline.js';
import { ScriptWriterAgent, buildPrompt } from '../agents/script-writer-agent.js';
import { Database } from '../database/db.js';
import { DEFAULT_SETTINGS, saveSettings } from '../utils/config.js';
import { applyMode, basisOf, factMode, levelOf, mayKnow, needsPage, noPage } from '../utils/fact-mode.js';
import { backgroundSources, thingWords } from '../utils/news.js';
import { checkFacts } from '../agents/fact-check-agent.js';
import { tone } from './helpers.js';

const SINK = 'Changing the stopper can upgrade your sink'; const CRIME = 'Dana Reyes was arrested on Sunday'; const CASH = 'How to pick a wallet for your bitcoin';
const scene = (kind, heading, narration, more = {}) => ({ kind, heading, narration, icon: '', items: [], marks: [], big: '', label: '', columns: [], ...more });
const story = (line, more = {}) => ({ needsPage: false, title: 'A new stopper makes an old sink feel new', description: 'A small swap.', tags: ['sink'], thumbnail: 'Swap this', scenes: [scene('title', 'One small part', line), scene('points', 'What you need', 'Take the old one along to the store.', { items: ['The old stopper', 'A dry cloth'] })], ...more });
const GOOD = story('A worn stopper lets the water run out while you wash up.');
// Everything outside is made up here: the news index, Wikipedia and the writer.
function world({ answers = [GOOD], wiki = [] } = {}) {
  const asked = []; const urls = []; const left = [...answers];
  const fetchImpl = async (url, o) => {
    const u = new URL(url); urls.push(u.href); if (u.host === 'api.gdeltproject.org') return Response.json({ articles: [] }); if (u.host === 'hn.algolia.com') return Response.json({ hits: [] });
    if (u.host === 'en.wikipedia.org') return Response.json(u.searchParams.get('generator') === 'search' || u.searchParams.has('gsrsearch') ? { query: { pages: wiki.map(([title, extract], i) => ({ pageid: i + 1, index: i + 1, title, extract, fullurl: `https://en.wikipedia.org/wiki/${title}` })) } } : { query: { pages: [] } });
    if (u.host === 'generativelanguage.googleapis.com') { const prompt = JSON.parse(o.body).contents[0].parts.at(-1).text; if (prompt.includes('PAGES (data)')) return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ pages: prompt.split('PAGES (data)\n')[1].split('\n').map((l) => ({ n: JSON.parse(l).n, about: true })) }) }] } }] }); asked.push({ prompt, body: o.body }); return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(left.length > 1 ? left.shift() : left[0]) }] } }] }); }
    if (u.host === 'trends.google.com') return new Response('<rss></rss>'); return new Response('gone', { status: 404 });
  };
  return { asked, urls, fetchImpl, searched: () => urls.filter((x) => /gdelt|algolia|wikipedia/.test(x)).length };
}
const begin = (more = {}) => { process.env.GEMINI_API_KEY = 'test-key'; saveSettings({ trendTopics: ['sinks'], trendTopicsBy: 'you', trendWatch: false, face: 'off', footage: 'off', factCheck: 'auto', ...more }); return new Database(':memory:'); };
const make = (db, w, more) => makeVideo({ db, format: 'short', speakWith: tone, fetchImpl: w.fetchImpl, readOptions: { checkHost: async () => {}, pause: async () => {} }, ...more });

test('it sorts subjects: everyday, careful, or news', () => {
  for (const t of [SINK, 'How to fold a fitted sheet', 'Why octopuses have three hearts', 'The right way to clean a cast iron pan', 'Teaching a puppy to sit', 'What a quantum computer can and can\'t break today']) assert.equal(levelOf(t), 'everyday', t);
  for (const t of [CASH, 'Does fasting cure a cold', 'How to replace an electrical outlet', 'Mixing bleach and vinegar', 'Can your landlord evict you']) assert.equal(levelOf(t), 'care', t);
  for (const t of [CRIME, 'What Mara Vell says about the sky', 'The latest on the sink recall']) assert.equal(levelOf(t), 'news', t);
  for (const t of ['How to wire a three way switch', 'Is creatine bad for your kidneys', 'How to use a ladder safely', 'What is a 401(k)', 'How to lose 20 pounds', 'Tariffs explained']) assert.notEqual(levelOf(t), 'everyday', t); for (const t of ['How to use Microsoft Excel for beginners', 'How to plan a trip in 2026', 'Meal prep for this week']) assert.equal(levelOf(t), 'real', t); assert.ok(needsPage('auto', 'real')); assert.equal(needsPage('off', 'real'), false); assert.match(noPage('real', 'auto'), /real person, company or product/); assert.equal(levelOf(SINK, { kind: 'news' }), 'news'); assert.equal(levelOf(SINK, { claim: true }), 'news');
  assert.deepEqual(['auto', 'on', 'off'].map((m) => ['everyday', 'care', 'news'].map((l) => needsPage(m, l))), [[false, true, true], [true, true, true], [false, false, false]]);
  assert.equal(mayKnow('auto', 'everyday', false), true); assert.equal(mayKnow('auto', 'everyday', true), false, 'real pages win'); assert.equal(mayKnow('off', 'news', true), true, 'off is off');
  assert.equal(factMode(undefined), 'auto'); assert.throws(() => factMode('maybe'), /auto, on or off/); assert.equal(DEFAULT_SETTINGS.factCheck, 'auto'); assert.match(noPage('news', 'auto'), /it's about something that happened/); assert.match(noPage('everyday', 'on'), /set to On.*Automatic/);
});
test('the sink video is made without a page, and says so', async () => {
  const db = begin(); const w = world(); const v = await make(db, w, { trend: { subject: SINK } }); assert.equal(v.status, 'draft'); assert.ok(w.searched() > 0, 'it looked first'); assert.equal(v.facts.needsReview, false); assert.match(v.facts.basis, /^Written without a page/); assert.equal(v.facts.off, undefined);
  const [{ prompt, body }] = w.asked.filter((a) => a.prompt.startsWith('Write a script')); assert.match(prompt, /settled, common knowledge/); assert.match(prompt, /No figures, prices/); assert.match(prompt, /say when to call a professional/); assert.doesNotMatch(prompt, /Use only facts that are in the SOURCES|that the sources back up/); assert.match(body, /needsPage/); assert.doesNotMatch(fs.readFileSync(path.join(v.folder, 'script.md'), 'utf8'), /^source:/m); db.close();
});
test('a leaking tap isn\'t news, whatever the plain rules make of the word', async () => { const db = begin(); const v = await make(db, world(), { trend: { subject: 'How to stop a leaking toilet' } }); assert.equal(v.status, 'draft'); db.close(); });
test('a figure it made up is sent back, and if it stays the owner has to look', async () => {
  const db = begin(); const bad = story('87% of sinks have a worn stopper.'); const w = world({ answers: [bad, GOOD] }); const v = await make(db, w, { trend: { subject: SINK } }); assert.equal(v.facts.needsReview, false); assert.equal(w.asked.filter((a) => a.prompt.startsWith('Write a script')).length, 2);
  const stuck = await make(db, world({ answers: [bad] }), { trend: { subject: SINK } }); assert.equal(stuck.facts.needsReview, true); db.close();
});
test('news and money still need a page, and On needs one for everything', async () => {
  const db = begin(); for (const [subject, why] of [[CRIME, /something that happened/], [CASH, /money, health, law/]]) { const w = world(); await assert.rejects(make(db, w, { trend: { subject } }), (e) => e.code === 'no_research' && why.test(e.message)); assert.equal(w.asked.filter((a) => a.prompt.startsWith('Write a script')).length, 0, 'the writer isn\'t asked'); }
  saveSettings({ factCheck: 'on' }); await assert.rejects(make(db, world(), { trend: { subject: SINK } }), /fact check is set to On/); assert.equal(db.videos().length, 0); const one = await make(db, world(), { trend: { subject: SINK }, factCheck: 'auto' }); assert.equal(one.status, 'draft', 'a choice for one video wins'); db.close();
});
test('Off holds nothing up, not even news', async () => {
  const db = begin({ factCheck: 'off' }); const w = world({ answers: [story('Swap it in 10 minutes.')] }); const v = await make(db, w, { trend: { subject: CASH } }); assert.equal(v.status, 'draft'); assert.equal(w.searched(), 0); assert.equal(v.facts.off, true); assert.equal(v.facts.needsReview, false); assert.match(v.facts.summary, /fact check was off/); assert.match(v.facts.basis, /Written without a page/);
  const n = world(); const news = await make(db, n, { trend: { subject: CRIME } }); assert.equal(news.status, 'draft'); assert.ok(n.searched() > 0, 'for news it still looks, and goes on without'); assert.match(news.facts.basis, /Written without a page, as commentary/); assert.equal(news.facts.needsReview, false); db.close();
});
test('the writer can say it needs a page, and then nothing is made', async () => {
  const db = begin(); await assert.rejects(make(db, world({ answers: [{ ...GOOD, needsPage: true, scenes: [] }] }), { trend: { subject: SINK } }), (e) => e.code === 'needs_page' && /Paste the address/.test(e.message)); assert.equal(db.videos().length, 0); db.close();
});
test('a topic on Make follows the same switch', async () => {
  const write = (w, topic, factCheck = 'auto') => new ScriptWriterAgent({ settings: { ...DEFAULT_SETTINGS, factCheck }, fetchImpl: w.fetchImpl, readOptions: { checkHost: async () => {} } }).write({ topic, length: 'short' }); process.env.GEMINI_API_KEY = 'test-key';
  const r = await write(world(), SINK); assert.equal(r.loose, true); assert.deepEqual(r.sources, []); await assert.rejects(write(world(), CASH), /money, health, law/); await assert.rejects(write(world(), SINK, 'on'), /set to On/); const w = world(); assert.equal((await write(w, CASH, 'off')).loose, true); assert.equal(w.searched(), 0); const news = await write(world(), CRIME, 'off'); assert.equal(news.open, true);
});
test('with no page there is no quote, no source on screen and no big figure', async () => {
  const w = world({ answers: [story('It drains again.', { scenes: [scene('quote', 'Best swap ever', 'People like it.', { label: 'A plumber' }), scene('number', 'Cheap', 'It costs little.', { big: '$9', label: 'price' })] })] }); process.env.GEMINI_API_KEY = 'test-key';
  const r = await new ScriptWriterAgent({ settings: DEFAULT_SETTINGS, fetchImpl: w.fetchImpl, readOptions: { checkHost: async () => {} } }).write({ topic: SINK, length: 'short' }); assert.deepEqual(r.script.scenes.map((s) => [s.kind, s.big ?? '', s.label ?? '']), [['statement', '', ''], ['statement', '', '']]);
  assert.match(buildPrompt({ topic: 'x', length: 'short', sources: [{ name: 'A', url: 'https://a.example', text: 'hello' }], settings: DEFAULT_SETTINGS, loose: true }), /use the SOURCES below where they help/);
});
test('Wikipedia\'s page on the thing itself is found for an everyday subject', async () => {
  assert.deepEqual(thingWords(['changing', 'stopper', 'upgrade', 'sink']), ['stopper', 'sink']); assert.deepEqual(thingWords(['fix']), ['fix'], 'never nothing at all');
  const w = world({ wiki: [['Sink', 'A sink is a bowl for washing hands and dishes. '.repeat(20)], ['Kitchen cabinet', 'A cabinet holds plates. '.repeat(30)]] }); const ask = (wide) => backgroundSources(SINK, { fetchImpl: w.fetchImpl, wide, checkHost: async () => {} }); const got = await ask(true); assert.deepEqual(got.map((s) => /Sink/.test(s.name)), [true]); assert.deepEqual(await ask(false), [], 'news stays strict'); const far = world({ wiki: [['Catalonia', 'Cat nails are not on this page about Catalonia. '.repeat(20)]] }); assert.deepEqual(await backgroundSources('How to trim cat nails', { fetchImpl: far.fetchImpl, wide: true, checkHost: async () => {} }), []);
});
test('a check that was off stays off for the parts made from the video', () => {
  const facts = checkFacts({ title: 'x', scenes: [{ heading: '', narration: 'It took 45 minutes and 300 dollars.', items: [], notes: [] }], sources: [], notes: [] }, []); const off = applyMode(facts, 'off'); assert.equal(off.needsReview, false); assert.match(off.summary, /aren't backed by a page|isn't backed by a page/); assert.deepEqual(applyMode(facts, 'auto'), facts); assert.equal(basisOf({ loose: false, sources: [] }), null); assert.match(basisOf({ loose: true, sources: [{ name: 'Sink (Wikipedia)', text: 'x' }] }), /with Sink \(Wikipedia\) for background/);
});
test('a page of yours that can\'t be opened is named', async () => {
  const db = begin(); const w = world({ wiki: [['Sink', 'A sink is a bowl for washing hands and dishes. '.repeat(20)]] }); const v = await make(db, w, { trend: { subject: SINK }, sourceUrls: ['https://bad.example/x'] }); assert.match(v.facts.summary, /One of the pages you gave couldn't be opened/); db.close();
});
