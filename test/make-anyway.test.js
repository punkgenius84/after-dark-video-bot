// "Turn the fact check off and make it": the same video again, with every choice it had.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { loadSettings, paths, saveSettings } from '../utils/config.js';
import { dayText, daysOf, currentWeek, planWeek, saveDay, saveWeek } from '../utils/week.js';
import { nap, openPage, skip } from './page.js';

const KEY = 'k'.repeat(43); const DOES = 'Turn the fact check off and make it'; const NONE = 'I found no page to take the facts from.';
// A stand-in for the maker. It writes down what it was started with and what the setting was then, and stops the way it is told to.
const child = path.join(temp, 'maker.mjs'); const log = path.join(temp, 'maker.log'); const how = path.join(temp, 'maker.json');
fs.writeFileSync(child, `import fs from 'node:fs'; const s = JSON.parse(fs.readFileSync(${JSON.stringify(paths.settings ?? path.join(process.env.CONFIG_DIR, 'settings.json'))}, 'utf8')); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), check: s.factCheck }) + '\\n'); const h = JSON.parse(fs.readFileSync(${JSON.stringify(how)}, 'utf8')); console.log('@@' + JSON.stringify(h.say)); setTimeout(() => process.exit(h.say.error ? 1 : 0), h.ms ?? 0);`);
const next = (say, ms) => fs.writeFileSync(how, JSON.stringify({ say, ms })); const runs = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
async function serve() {
  fs.rmSync(log, { force: true }); const db = new Database(':memory:'); const jobs = new Jobs([process.execPath, child]); const server = http.createServer(); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); const { port } = server.address(); server.on('request', createApp({ db, jobs, token: KEY, port }));
  const call = async (url, body, key = KEY) => { const r = await fetch(`http://localhost:${port}/api${url}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  const ended = async () => { for (let i = 0; i < 200 && jobs.current; i += 1) await nap(30); assert.equal(jobs.current, null); }; return { db, jobs, call, ended, close: () => { jobs.stop(); server.closeAllConnections(); server.close(); db.close(); } };
}
const TOPIC = { topic: 'A coin to $1,000', angle: 'I say it gets there by 2030.', sources: ['https://example.com/coins'], length: '60s', format: 'short', theme: 'ink', voice: 'am_michael', face: 'off', footage: 'off', sound: { music: 'off', captions: 'pop' }, pickOpening: true };

test('one press saves the check as off and starts the same video with the same choices', async () => {
  const s = await serve(); saveSettings({ factCheck: 'on' }); next({ error: NONE, code: 'no_research', why: 'care' }); assert.equal((await s.call('/make', TOPIC)).status, 202); await s.ended(); const { lastJob } = (await s.call('/state')).json; assert.deepEqual([lastJob.code, lastJob.title], ['no_research', TOPIC.topic]); assert.ok(!JSON.stringify(lastJob).includes('--topic'), 'the page doesn\'t get the arguments');
  assert.equal((await s.call('/make-anyway', {}, 'wrong')).status, 403); assert.equal(loadSettings().factCheck, 'on'); next({ done: 'x' }); const r = await s.call('/make-anyway', { startedAt: lastJob.startedAt }); assert.equal(r.status, 202); assert.deepEqual([r.json.kind, r.json.title, r.json.writing, r.json.format], ['Making a video', TOPIC.topic, true, 'short']); assert.equal(loadSettings().factCheck, 'off'); await s.ended();
  const [a, b] = runs(); assert.deepEqual(b.args, a.args); assert.deepEqual([a.check, b.check], ['on', 'off'], 'it was saved before the start'); for (const x of ['--topic=A coin to $1,000', '--angle=I say it gets there by 2030.', '--source=https://example.com/coins', '--length=60s', '--format=short', '--theme=ink', '--pick-opening']) assert.ok(b.args.includes(x), x);
  assert.equal((await s.call('/make-anyway', {})).status, 409, 'that one worked, so there is nothing to start'); s.close();
});
test('a fact check in the arguments is left out, and nothing else is', async () => {
  const s = await serve(); const about = { title: 'x', trend: null }; const args = ['make', '--fact-check=on', '--topic=--fact-check', '--fact-check', 'on', '--format=wide'];
  for (const say of [{ code: 'no_research' }, { code: 'needs_page' }, { code: 'no_trend', why: 'content' }]) { next({ error: 'no', ...say }); s.jobs.start('Making a video', args, about); await s.ended(); const run = s.jobs.again(s.jobs.last.startedAt); assert.deepEqual(run, { args: ['make', '--topic=--fact-check', '--format=wide'], about }, say.code); } s.close();
});
test('it refuses when there is nothing to start, and leaves the setting alone', async () => {
  const s = await serve(); saveSettings({ factCheck: 'auto' }); const no = async (why, body = {}) => { const r = await s.call('/make-anyway', body); assert.equal(r.status, 409); assert.match(r.json.error, why); assert.equal(loadSettings().factCheck, 'auto'); }; await no(/can't be started again from here/);
  const run = async (kind, say, about = {}) => { next(say); s.jobs.start(kind, ['make', '--topic=x'], { title: 'x', ...about }); await s.ended(); }; const page = { error: NONE, code: 'no_research' };
  await run('Uploading', page); await no(/can't be started again from here/); for (const say of [{ error: 'No voice.', code: 'no_voice' }, { error: 'Google says no.', code: 'ai_refused' }, { error: 'Nothing came up.', code: 'no_trend' }]) { await run('Making a video', say); await no(/didn't stop over the fact check/); }
  await run('Making a video', page, { weekDay: 3 }); await no(/day in your week/); await run('Making a video', page); await no(/can't be started again/, { startedAt: 5 }); next({ done: 'x' }, 600); s.jobs.start('Getting the free voice', ['voice'], {}); await no(/Still busy: Getting the free voice/); assert.equal(runs().filter((r) => r.args[0] === 'make').length, 6); s.close();
});

/* the page */
const last = (more) => ({ kind: 'Making a video', did: {}, error: NONE, done: null, title: 'A coin to $1,000', startedAt: Date.now(), ...more });
test('the red line has the right buttons for each reason, and one press starts it', { skip }, async (t) => {
  saveSettings({ factCheck: 'auto' }); const state = {}; const p = await openPage('#make/topic', { state }); t.after(p.shut); const { $, w } = p; const real = w.fetch; const sent = []; let answer = () => new Response('{"ok":true}', { status: 202 });
  w.fetch = async (to, o) => { if (String(to) === '/api/make-anyway') { sent.push(JSON.parse(o.body)); return answer(); } return real(to, o); }; const buttons = () => [...$('alert-acts').querySelectorAll('button')].map((b) => b.textContent); let at = 1000;
  const shows = async (job, mode, want) => { at += 1; saveSettings({ factCheck: mode }); state.lastJob = last({ startedAt: at, ...job }); const said = `reason ${at}`; state.lastJob.error = said; await w.eval('refresh()'); assert.ok($('alert-text').textContent.includes(said)); assert.deepEqual(buttons(), want, `${JSON.stringify(job)} ${mode}`); };
  for (const mode of ['auto', 'on']) { for (const code of ['no_research', 'needs_page']) await shows({ code, why: 'news' }, mode, [DOES, 'Paste a page']); await shows({ code: 'no_trend', why: 'content' }, mode, [DOES]); }
  await shows({ code: 'no_research' }, 'off', ['Make it again', 'Paste a page']); await shows({ code: 'no_trend' }, 'auto', []); await shows({ code: 'no_voice' }, 'auto', []); await shows({ code: 'no_research', kind: 'Making Shorts' }, 'auto', ['Paste a page']); await shows({ code: 'ai_refused' }, 'on', ['Use My script']); await shows({ code: 'ai_refused' }, 'off', ['Use My script']); assert.doesNotMatch($('alert').textContent, /off now/);
  p.press('Use My script'); await p.until(() => w.location.hash === '#make/script' && w.eval("picked('from')") === 'script' && !$('by-script').hidden, 'My script');
  await shows({ code: 'needs_page' }, 'auto', [DOES, 'Paste a page']); w.eval("window.factCheck.set('off')"); await p.until(() => loadSettings().factCheck === 'off', 'the switch'); await w.eval('refresh()'); assert.deepEqual(buttons(), ['Make it again', 'Paste a page'], 'the switch changes the button too');
  await shows({ code: 'no_research' }, 'auto', [DOES, 'Paste a page']); answer = () => Response.json({ error: 'Still busy: Finding footage.' }, { status: 409 }); p.press(DOES); await p.until(() => /Still busy: Finding footage/.test($('alert').textContent), 'why it can\'t'); assert.deepEqual(buttons(), [DOES, 'Paste a page'], 'and it can be pressed again'); await w.eval('refresh()'); assert.match($('alert').textContent, /Still busy/); answer = () => { saveSettings({ factCheck: 'off' }); state.lastJob = null; return new Response('{"ok":true}', { status: 202 }); };
  p.press(DOES); await p.until(() => $('alert').hidden, 'the line to go'); assert.deepEqual(sent, [{ startedAt: at }, { startedAt: at }]); assert.equal(w.eval('window.factCheck.mode()'), 'off'); assert.equal(w.document.querySelector('.fact-switch input:checked').value, 'off'); assert.deepEqual(p.errors, []);
});
test('a day the fact check stopped gets the same button, and that day is made', { skip }, async (t) => {
  saveSettings({ factCheck: 'on' }); const state = {}; const p = await openPage('#make', { state }); t.after(p.shut); const { $, w, db } = p; const days = [1, 2, 3, 4].map((n) => dayText(new Date(Date.now() + n * 86400000))); planWeek({ db, days, ideas: ['Router passwords', 'Phone backups', 'Email aliases', 'Bank alerts'], trends: false }); const week = () => currentWeek(db); saveWeek(db, week(), { state: 'making' });
  const list = () => daysOf(db, week().id); const [a, b, c, d] = list(); for (const [x, failCode, failWhy] of [[a, 'no_research', null], [b, 'no_voice', null], [c, 'no_trend', 'content'], [d, 'needs_page', null]]) saveDay(db, x.id, { state: 'failed', error: 'It stopped.', failCode, failWhy });
  w.eval("go('#week')"); const row = (n) => w.document.querySelectorAll('.week-day')[n]; await p.until(() => row(3), 'the days'); const first = (n) => row(n).querySelector('.week-do button').textContent; assert.deepEqual([0, 1, 2, 3].map(first), [DOES, 'Try it again', DOES, DOES]);
  row(0).querySelector('.week-do button').click(); await p.until(() => list()[0].state === 'planned', 'the day to be planned again'); assert.equal(loadSettings().factCheck, 'off'); assert.deepEqual(list().map((x) => x.state), ['planned', 'failed', 'failed', 'failed'], 'only that day'); await p.until(() => first(3) === 'Make it again', 'the other button to follow the switch');
  // The same from the red line, when that day was the last thing it did.
  saveSettings({ factCheck: 'auto' }); state.lastJob = last({ code: 'needs_page', weekDay: d.id, startedAt: 77 }); await w.eval('refresh()'); [...$('alert-acts').querySelectorAll('button')].find((x) => x.textContent === DOES).click(); await p.until(() => list()[3].state === 'planned', 'the day from the line'); assert.equal(loadSettings().factCheck, 'off'); assert.deepEqual(p.errors, []);
});
test('no page still says that news needs a page when the check is off', () => {
  for (const f of ['dashboard/facts.js', 'dashboard/howto.js', 'dashboard/app.js', 'dashboard/index.html', 'GUIDE.md', 'README.md', 'CLAUDE.md']) assert.doesNotMatch(fs.readFileSync(path.join(paths.root, f), 'utf8'), /only news|news (?:still|always) needs|news needs a page/i, f);
});
