import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ScriptWriterAgent } from '../agents/script-writer-agent.js';
import { GEMINI_MODELS, geminiWriter } from '../utils/writers.js';
import { DEFAULT_SETTINGS } from '../utils/config.js';

const page = `Deadbolts are locks. ${'A deadbolt resists prying. '.repeat(12)} In 2020 police tested 40 doors.`;
const answer = (line) => JSON.stringify({ title: 'Why a deadbolt', description: 'About deadbolts.', tags: ['locks'], thumbnail: 'Fit one', scenes: [{ kind: 'title', heading: 'Why a deadbolt', narration: line, icon: 'lock', items: [], big: '', label: '', columns: [] }] });
function fake(replies) {
  const calls = [];
  return { calls, fetchImpl: async (url, o) => {
    if (url === 'https://example.com/locks') return new Response(page, { headers: { 'content-type': 'text/plain' } });
    calls.push({ url, body: JSON.parse(o.body), headers: o.headers }); const r = replies.shift();
    return typeof r === 'number' ? Response.json({ error: { message: 'nope' } }, { status: r }) : Response.json({ candidates: [{ content: { parts: [{ text: r }] } }] });
  } };
}
const write = (f) => new ScriptWriterAgent({ settings: DEFAULT_SETTINGS, fetchImpl: f.fetchImpl, readOptions: { checkHost: async () => {} } }).write({ topic: 'deadbolts', sourceUrls: ['https://example.com/locks'] });

test('with no writer it says so, and gives the free ways', async () => { await assert.rejects(write(fake([])), /needs an AI writer.*free Gemini key.*Your own scripts need no key/s); });
test('a made-up statistic is sent back and rewritten', async () => {
  process.env.GEMINI_API_KEY = 'test-key'; const f = fake([answer('90% of burglars give up at a deadbolt.'), answer('In 2020 police tested 40 doors.')]);
  const r = await write(f); assert.equal(f.calls.length, 2); assert.match(f.calls[1].body.contents[0].parts[0].text, /"90%" is not in the sources/);
  assert.equal(r.facts.needsReview, false); assert.match(f.calls[0].body.contents[0].parts[0].text, /police tested 40 doors/); assert.ok(!f.calls[0].url.includes('test-key'));
});
test('if it keeps making things up, the draft is flagged, not passed', async () => { const r = await write(fake([1, 2, 3].map(() => answer('90% of burglars give up.')))); assert.equal(r.facts.needsReview, true); });
test('a retired or used-up model moves on to the next one, and the page says when a simpler one wrote it', async () => {
  const f = fake([404, 429, answer('A deadbolt resists prying.')]); const r = await write(f); assert.match(r.writtenBy, /gemini-3\.8-flash/); assert.deepEqual(f.calls.slice(0, 3).map((c) => /models\/([^:]+)/.exec(c.url)[1]), GEMINI_MODELS.slice(0, 3)); assert.match(r.simpler, /simpler one did: gemini-3\.8-flash/);
  const spent = await write(fake([429, 429, answer('A deadbolt resists prying.')])); assert.match(spent.simpler, /free requests are used up for now/);
  const best = await write(fake([429, answer('A deadbolt resists prying.')])); assert.match(best.writtenBy, /hydrogen/); assert.equal(best.simpler, undefined, 'the first two are both the best');
});
test('small jobs leave the best models alone, and a setting one model refuses is no reason to stop', async () => {
  const asked = []; const go = (first) => ({ fetchImpl: async (url, o) => { asked.push([/models\/([^:]+)/.exec(url)[1], JSON.parse(o.body).generationConfig.thinkingConfig?.thinkingLevel]); return asked.length <= first ? Response.json({ error: { message: 'Unsupported value' } }, { status: 400 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }); } });
  const small = await geminiWriter()('hi', {}, { ...go(0), quick: true, small: true }); assert.deepEqual(asked, [['gemini-3.5-flash-lite', 'low']]); assert.equal(small.simpler, undefined);
  asked.length = 0; await geminiWriter()('hi', {}, { ...go(1), quick: true }); assert.deepEqual(asked, [['gemini-helium', 'low'], ['gemini-helium', undefined]]);
  asked.length = 0; assert.match((await geminiWriter()('hi', {}, go(1))).by, /hydrogen/);
  asked.length = 0; assert.match((await geminiWriter()('hi', {}, { ...go(0), video: { file_data: {} } })).by, /3\.8-flash/);
});
test('a wrong key stops right away with Google\'s reason', async () => { const f = fake([403]); await assert.rejects(write(f), /403: nope/); assert.equal(f.calls.length, 1); });
test('a lost connection is tried once more, and then it says so', async () => {
  process.env.GEMINI_API_KEY = 'test-key'; const lost = (times, then) => { let n = 0; const f = { calls: 0, fetchImpl: async (url, o) => { if (!String(url).includes('google')) throw new TypeError('fetch failed'); f.calls += 1; if (n++ < times) throw new TypeError('fetch failed'); return then.fetchImpl(url, o); } }; return f; };
  const schema = { type: 'object' }; const ok = { fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] })) };
  const once = lost(1, ok); assert.match((await geminiWriter()('hi', schema, once)).by, /Gemini/); assert.equal(once.calls, 2);
  const gone = lost(9, ok); await assert.rejects(geminiWriter()('hi', schema, gone), (e) => e.why === 'offline' && /couldn't be reached/.test(e.message)); assert.equal(gone.calls, 2, 'the other models are at the same address');
});
test('the paid writer is never picked by itself', async () => {
  process.env.GEMINI_API_KEY = ''; process.env.OPENAI_API_KEY = 'sk-test'; const f = fake([]); await assert.rejects(write(f), /needs an AI writer/); assert.ok(!f.calls.some((c) => c.url.includes('openai'))); process.env.OPENAI_API_KEY = '';
});
