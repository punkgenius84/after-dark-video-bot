import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ScriptWriterAgent } from '../agents/script-writer-agent.js';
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

test('with no writer it says so, and gives the free ways', async () => { await assert.rejects(write(fake([])), /free Gemini key.*Ollama.*--script/s); });
test('a made-up statistic is sent back and rewritten', async () => {
  process.env.GEMINI_API_KEY = 'test-key'; const f = fake([answer('90% of burglars give up at a deadbolt.'), answer('In 2020 police tested 40 doors.')]);
  const r = await write(f); assert.equal(f.calls.length, 2); assert.match(f.calls[1].body.contents[0].parts[0].text, /"90%" is not in the sources/);
  assert.equal(r.facts.needsReview, false); assert.match(f.calls[0].body.contents[0].parts[0].text, /police tested 40 doors/); assert.ok(!f.calls[0].url.includes('test-key'));
});
test('if it keeps making things up, the draft is flagged, not passed', async () => { const r = await write(fake([1, 2, 3].map(() => answer('90% of burglars give up.')))); assert.equal(r.facts.needsReview, true); });
test('a retired or used-up model moves on to the next one', async () => { const f = fake([404, 429, answer('A deadbolt resists prying.')]); const r = await write(f); assert.match(r.writtenBy, /gemini-3\.5-flash-lite/); });
test('a wrong key stops right away with Google\'s reason', async () => { const f = fake([403]); await assert.rejects(write(f), /403: nope/); assert.equal(f.calls.length, 1); });
test('the paid writer is never picked by itself', async () => {
  process.env.GEMINI_API_KEY = ''; process.env.OPENAI_API_KEY = 'sk-test'; const f = fake([]); await assert.rejects(write(f), /No AI writer/); assert.ok(!f.calls.some((c) => c.url.includes('openai'))); process.env.OPENAI_API_KEY = '';
});
