import { temp, SMALL } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { DailyAutomation } from '../schedules/daily-automation.js';
import { signIn, SCOPES } from '../utils/youtube-auth.js';
import { setEnvLine } from '../utils/setup-routes.js';
import { paths } from '../utils/config.js';
import { writeWav } from '../utils/wav.js';

async function start(command, more = {}) {
  const db = new Database(); const jobs = new Jobs(command); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); const app = createApp({ db, jobs, token: 'k'.repeat(43), port, ...more }); holder.on('request', app);
  const call = (method, url, { key = 'k'.repeat(43), host = `localhost:${port}`, body, headers = {} } = {}) => new Promise((resolve, reject) => { const req = http.request({ port, host: '127.0.0.1', method, path: url, headers: { Host: host, ...(key ? { 'X-Agent-Key': key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers } }, async (res) => { let t = ''; for await (const c of res) t += c; let json; try { json = JSON.parse(t); } catch { /* a page */ } resolve({ status: res.statusCode, text: t, json, headers: res.headers }); }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined); });
  return { db, jobs, call, port, close: () => { holder.closeAllConnections(); holder.close(); db.close(); } };
}
test('other websites can\'t read or press anything', async () => {
  const d = await start(); assert.equal((await d.call('GET', '/', { host: 'evil.example' })).status, 403); assert.equal((await d.call('GET', '/api/state', { key: null })).status, 403);
  assert.equal((await d.call('POST', '/api/videos/x/upload', { key: null })).status, 403); assert.equal((await d.call('POST', '/api/make', { key: 'wrong', body: { topic: 'x' } })).status, 403);
  const page = await d.call('GET', '/'); assert.equal(page.status, 200); assert.ok(page.text.includes('k'.repeat(43))); assert.match(page.headers['content-security-policy'], /default-src 'none'/); assert.equal((await d.call('GET', '/api/state')).status, 200);
  const cross = { headers: { 'Sec-Fetch-Site': 'cross-site' } }; assert.equal((await d.call('GET', '/preview/ink/wide/0/sample', cross)).status, 403); assert.equal((await d.call('GET', '/api/job', { key: null })).status, 403); d.close();
});
test('the fact check switch is saved at once, shown again, and takes nothing else', async () => {
  const d = await start(); assert.equal((await d.call('POST', '/api/fact-check', { key: null, body: { mode: 'off' } })).status, 403); assert.equal((await d.call('POST', '/api/fact-check', { body: { mode: 'off' } })).status, 200); assert.equal(JSON.parse((await d.call('GET', '/api/state')).text).settings.factCheck, 'off');
  for (const mode of ['maybe', undefined, 'constructor']) assert.equal((await d.call('POST', '/api/fact-check', { body: { mode } })).status, 400, String(mode)); assert.equal((await d.call('POST', '/api/fact-check', { body: { mode: 'auto' } })).status, 200); assert.equal((await d.call('GET', '/facts.js')).status, 200); assert.equal(((await d.call('GET', '/')).text.match(/class="fact-switch[ "]/g) ?? []).length, 4); d.close();
});
test('one that didn\'t finish can be made again with the same script and choices', async () => {
  const child = path.join(temp, 'args.mjs'); const out = path.join(temp, 'args.json'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2)));`); const d = await start([process.execPath, child]); const v = d.db.createVideo({ title: 'T', writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true }); fs.writeFileSync(path.join(v.folder, 'script.md'), SMALL); const facts = { figures: [], warnings: [], unreadSources: [], summary: '' }; const how = { format: 'wide', theme: 'ink', voice: null, face: 'off', footage: 'on' };
  for (const [status, details, want] of [['draft', { how }, false], ['failed', {}, false], ['failed', { how, from: { id: 'x' } }, false], ['failed', { how }, true]]) { d.db.update(v.id, { status, facts, details }); assert.equal(JSON.parse((await d.call('GET', `/api/videos/${v.id}`)).text).again, want); if (!want) assert.equal((await d.call('POST', `/api/videos/${v.id}/again`, { body: {} })).status, 409); }
  assert.equal((await d.call('POST', `/api/videos/${v.id}/again`, { body: {} })).status, 202); for (let i = 0; i < 100 && !fs.existsSync(out); i += 1) await new Promise((r) => { setTimeout(r, 50); }); const args = JSON.parse(fs.readFileSync(out, 'utf8')); assert.equal(args[0], 'make'); assert.ok(args.includes(`--script=${path.join(v.folder, 'script.md')}`)); assert.ok(args.includes('--theme=ink') && args.includes('--format=wide') && args.includes('--footage=on')); assert.ok(!args.some((a) => a.startsWith('--voice'))); fs.rmSync(out); d.close();
});
test('only a video\'s own files are served', async () => {
  const d = await start(); const v = d.db.createVideo({ title: 'T', writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true }); fs.writeFileSync(path.join(v.folder, 'script.md'), SMALL);
  assert.equal((await d.call('GET', `/files/${v.id}/script.md`)).text, SMALL); for (const bad of ['../../agent.db', '..%2f..%2fagent.db', 'uploading.lock', 'constructor']) assert.equal((await d.call('GET', `/files/${v.id}/${bad}`)).status, 404, bad); d.close();
});
test('a job reports its progress, one at a time, and a crash shows its reason', async () => {
  const child = path.join(temp, 'child.mjs'); fs.writeFileSync(child, 'console.log(\'@@{"step":"Drawing","percent":40}\'); setTimeout(() => { console.error("out of paint"); process.exit(3); }, 700);');
  const d = await start([process.execPath, child]); assert.equal((await d.call('POST', '/api/make', { body: { topic: 'locks' } })).status, 202); assert.equal((await d.call('POST', '/api/make', { body: { topic: 'locks' } })).status, 409);
  await new Promise((r) => { setTimeout(r, 450); }); assert.equal((await d.call('GET', '/api/state')).json.job.percent, 40); await new Promise((r) => { setTimeout(r, 900); });
  const { json } = await d.call('GET', '/api/state'); assert.equal(json.job, null); assert.match(json.lastJob.error, /exit 3.*out of paint/); d.close();
});
test('odd input is refused, not run', async () => {
  const d = await start([process.execPath, '-e', '0']); for (const body of [{}, { script: '../.env' }, { topic: 'x', sources: ['nonsense'] }]) assert.ok((await d.call('POST', '/api/make', { body })).status >= 400); assert.equal(d.jobs.current, null); d.close();
});
test('the schedule drafts only from your list and never uploads', async () => {
  const db = new Database(':memory:'); const started = []; const a = new DailyAutomation({ db, jobs: { start: (...x) => started.push(x) }, isSignedIn: () => false }); a.start({ autoDraftCron: '', statsCron: 'nonsense' }); assert.equal(a.tasks.length, 0);
  assert.equal(a.draft(), false); db.addTopic('locks'); assert.equal(a.draft(), true); assert.deepEqual(started, [['Making a video', ['next']]]); assert.equal(await a.collect(), null); db.close();
});
test('sign-in uses PKCE, ignores a wrong state and keeps the lasting token', async () => {
  fs.mkdirSync(process.env.CONFIG_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.CONFIG_DIR, 'client_secret_1.json'), JSON.stringify({ installed: { client_id: 'id', client_secret: 's' } }));
  let asked; let traded; const makeClient = (o) => ({ generateAuthUrl: (q) => { asked = { ...q, ...o }; return 'https://accounts.google.com/x'; }, getToken: async (t) => { traded = t; return { tokens: { refresh_token: 'R', access_token: 'A', scope: SCOPES.join(' ') } }; } });
  const open = async () => { assert.match(asked.redirectUri, /^http:\/\/127\.0\.0\.1:\d+\/callback$/); assert.equal((await fetch(`${asked.redirectUri}?state=wrong&code=evil`)).status, 400); await fetch(`${asked.redirectUri}?state=${asked.state}&code=good`); };
  await signIn({ open: () => { setImmediate(open); }, makeClient, timeoutMs: 5000 }); assert.equal(asked.code_challenge_method, 'S256'); assert.equal(traded.code, 'good'); assert.ok(traded.codeVerifier.length >= 43); assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.CONFIG_DIR, 'tokens.json'))).refresh_token, 'R');
});
test('a paid face shows its price, and only a pressed button with an amount starts it', async () => {
  const child = path.join(temp, 'echo.mjs'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(temp, 'args.json'))}, JSON.stringify(process.argv.slice(2)));`); const d = await start([process.execPath, child]);
  const { json: state } = await d.call('GET', '/api/state'); assert.deepEqual(state.faces.map((f) => [f.kind, Boolean(f.problem)]), [['off', false], ['local', true], ['heygen', true]]); assert.equal(state.settings.face, 'off'); const sim = state.about.find((s) => s.file === 'sim-swap.md'); assert.ok(sim.seconds > 70 && sim.seconds < 95); assert.ok(sim.scenes > 3 && sim.lines > sim.scenes && sim.sources > 0);
  const v = d.db.createVideo({ title: 'T', writtenBy: 'you' }); const spend = (body, more) => d.call('POST', `/api/videos/${v.id}/spend`, { body, ...more }); assert.equal((await spend({ dollars: 1 })).status, 409, 'not waiting');
  d.db.update(v.id, { status: 'waiting', details: { plan: { script: { secret: 1 } }, quote: { dollars: 0.93, seconds: 24 } } }); const { json } = await d.call('GET', `/api/videos/${v.id}`); assert.equal(json.details.quote.dollars, 0.93); assert.equal(json.details.plan, undefined);
  assert.equal((await spend({ dollars: 0.93 }, { key: null })).status, 403); for (const bad of [{}, { dollars: 0 }, { dollars: 'lots' }, { dollars: 9999 }]) assert.equal((await spend(bad)).status, 400); assert.ok(!fs.existsSync(path.join(temp, 'args.json')));
  assert.equal((await spend({ dollars: 0.93 })).status, 202); await new Promise((r) => { setTimeout(r, 900); }); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(temp, 'args.json'), 'utf8')), ['spend', v.id, '0.93', '--json']); d.close();
});
test('the page shows real frames before anything is made, and only of scripts in the folder', async () => {
  const d = await start(); const frame = (url) => d.call('GET', `/preview/${url}`); for (const good of ['ink/wide/0/sample', 'terminal/short/2/sim-swap.md', 'paper/wide/99/sim-swap.md']) { const r = await frame(good); assert.equal(r.status, 200, good); assert.equal(r.headers['content-type'], 'image/jpeg'); }
  for (const bad of ['nope/wide/0/sample', 'ink/square/0/sample', 'ink/wide/-1/sample', 'ink/wide/1.5/sample', 'constructor/wide/0/sample', 'ink/wide/0/..%2f.env', 'ink/wide/0/none.md']) assert.equal((await frame(bad)).status, 404, bad); d.close();
});
test('the log, the results and the waveform come from the run, and Stop ends it without calling it a failure', async () => {
  const child = path.join(temp, 'busy.mjs'); fs.writeFileSync(child, 'for (const m of [{ log: "Voice 1: Hello." }, { wave: [3, 80] }, { wave: [9] }, { did: { facts: "9 of 9 backed" } }, { step: "Speaking the script", percent: 50 }]) console.log("@@" + JSON.stringify(m)); console.log("not for the page"); setInterval(() => {}, 1000);');
  const d = await start([process.execPath, child]); assert.equal((await d.call('POST', '/api/job/stop', { body: {} })).status, 409); await d.call('POST', '/api/make', { body: { topic: 'locks' } }); await new Promise((r) => { setTimeout(r, 500); });
  const { json: { job } } = await d.call('GET', '/api/state'); assert.deepEqual([job.percent, job.did, job.writing, job.title, job.log], [50, { facts: '9 of 9 backed' }, true, 'locks', undefined]); const { json: live } = await d.call('GET', '/api/job'); assert.deepEqual(live.log.map((l) => l.text), ['Voice 1: Hello.']); assert.deepEqual(live.wave, [3, 80, 9]);
  assert.equal((await d.call('POST', '/api/job/stop', { body: {} })).status, 200); await new Promise((r) => { setTimeout(r, 400); }); const { json } = await d.call('GET', '/api/state'); assert.equal(json.job, null); assert.equal(json.lastJob.error, null); d.close();
});
test('a voice can be heard first, and the usual choices are saved only when they are real', async () => {
  const wav = path.join(temp, 'hello.wav'); fs.writeFileSync(wav, 'RIFF'); const asked = []; const d = await start(undefined, { sample: async (voice) => { asked.push(voice); return wav; } }); const r = await d.call('POST', '/api/sample', { body: { voice: 'am_michael' } }); assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'audio/wav'); assert.deepEqual(asked, ['am_michael']);
  const save = (body) => d.call('POST', '/api/defaults', { body }); const good = { voice: 'am_puck', theme: 'paper', format: 'short', face: 'off' }; for (const bad of [{ theme: 'nope' }, { format: 'square' }, { voice: 'nobody' }, { face: 'mask' }]) assert.equal((await save({ ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await save(good)).status, 200); const { settings } = (await d.call('GET', '/api/state')).json; assert.deepEqual([settings.voice, settings.theme, settings.format], ['am_puck', 'paper', 'short']); fs.rmSync(path.join(process.env.CONFIG_DIR, 'settings.json')); d.close();
});
test('setup from the page: the key is tested first and never comes back, and Google\'s file is checked', async () => {
  const lines = []; let answer = 200; const fetchImpl = async (url, o) => { assert.ok(!String(url).includes('AIza')); assert.match(o.headers['x-goog-api-key'], /^AIza/); return Response.json(answer === 200 ? {} : { error: { message: `API key not valid: ${o.headers['x-goog-api-key']}` } }, { status: answer }); };
  const d = await start(undefined, { setup: { fetchImpl, writeEnv: (...x) => lines.push(x) } }); const post = (url, body) => d.call('POST', `/api/setup/${url}`, { body }); const key = `AIza${'x'.repeat(35)}`;
  assert.equal((await post('gemini', { key: 'short' })).status, 400); assert.equal((await post('gemini', { key: `${key}\nWRITER=openai` })).status, 400); answer = 400; const no = await post('gemini', { key }); assert.equal(no.status, 400); assert.match(no.json.error, /wasn't saved/); assert.ok(!no.text.includes(key)); assert.deepEqual(lines, []);
  answer = 200; const yes = await post('gemini', { key }); assert.equal(yes.status, 200); assert.ok(!yes.text.includes(key)); assert.deepEqual(lines, [['GEMINI_API_KEY', key]]); assert.ok(!(await d.call('GET', '/api/setup')).text.includes(key)); assert.equal((await d.call('GET', '/api/setup', { key: null })).status, 403);
  for (const [text, why] of [['hello', /isn't the file/], ['{"web":{"client_id":"a","client_secret":"b"}}', /Desktop app/], ['{"installed":{"client_id":"a"}}', /isn't the client_secret/]]) assert.match((await post('youtube-file', { text })).json.error, why);
  const file = (n) => path.join(process.env.CONFIG_DIR, n); fs.writeFileSync(file('client_secret_old.json'), '{"installed":{"client_id":"old","client_secret":"s"}}'); fs.writeFileSync(file('tokens.json'), '{}'); assert.equal((await post('youtube-file', { text: '{"installed":{"client_id":"new","client_secret":"hush"}}' })).status, 200);
  assert.ok(fs.existsSync(file('client_secret_old.json.old')) && fs.existsSync(file('tokens.json.old')) && !fs.existsSync(file('tokens.json'))); const s = await d.call('GET', '/api/setup'); assert.deepEqual([s.json.client, s.json.signedIn], [true, false]); assert.ok(!s.text.includes('hush')); fs.rmSync(file('client_secret.json')); d.close();
});
test('a recording is judged before use, and needs the owner\'s OK', async () => {
  const child = path.join(temp, 'voice-args.mjs'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(temp, 'voice-args.json'))}, JSON.stringify(process.argv.slice(2)));`); const d = await start([process.execPath, child]);
  const send = (samples) => { const file = path.join(temp, 'take.wav'); writeWav(file, samples, 24000); return fetch(`http://127.0.0.1:${d.port}/api/setup/take`, { method: 'POST', headers: { 'X-Agent-Key': 'k'.repeat(43), 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(file) }).then(async (r) => ({ status: r.status, json: await r.json() })); };
  const talk = (gain, bright) => Int16Array.from({ length: 24000 * 15 }, (_, i) => { const t = i / 24000; const on = t % 2 < 1.6 ? Math.abs(Math.sin(t * 9)) : 0; return gain * on * (Math.sin(t * 2 * Math.PI * 400) + bright * Math.sin(t * 2 * Math.PI * 2500)) + (Math.random() - 0.5) * 6; });
  const use = (body) => d.call('POST', '/api/setup/use-take', { body }); assert.match((await use({ mine: true })).json.error, /Record yourself/); assert.match((await send(talk(20, 0.2))).json.problems.join(), /too quiet/); assert.match((await use({ mine: true })).json.error, /Record yourself/, 'a bad take is thrown away');
  const muffled = await send(talk(9000, 0.02)); assert.equal(muffled.json.boxy, true); assert.match(muffled.json.tips.join(), /boxy or muffled/); const good = await send(talk(9000, 0.2)); assert.deepEqual([good.json.boxy, good.json.problems], [false, []]);
  assert.match((await use({})).json.error, /Tick the box/); assert.match((await use({ mine: true, from: '1; x' })).json.error, /number of seconds/); assert.equal((await use({ mine: true, from: 2.5 })).status, 202); await new Promise((r) => { setTimeout(r, 500); }); const args = JSON.parse(fs.readFileSync(path.join(temp, 'voice-args.json'), 'utf8')); assert.deepEqual([args[0], ...args.slice(2)], ['my-voice', '--mine', 'yes', '--from=2.5', '--json']); assert.match((await d.call('POST', '/api/setup/copier', { body: { copier: 'huge' } })).json.error, /best or fast/); assert.equal((await d.call('POST', '/api/setup/copier', { body: { copier: 'fast' } })).status, 200); assert.equal((await d.call('GET', '/api/setup')).json.copier, 'fast'); assert.equal((await d.call('POST', '/api/setup/copier', { body: { copier: 'best' } })).status, 200); assert.equal((await d.call('POST', '/api/setup/forget-voice', { body: {} })).status, 200); assert.ok(!fs.existsSync(args[1])); d.close();
});
test('a line in .env changes without touching the rest', () => {
  const old = paths.root; paths.root = fs.mkdtempSync(path.join(temp, 'env-')); const file = path.join(paths.root, '.env'); try { fs.writeFileSync(file, '# note\nTEST_ONE=\nPORT=1\n'); setEnvLine('TEST_ONE', '$&x'); setEnvLine('TEST_TWO', 'b'); assert.equal(fs.readFileSync(file, 'utf8'), '# note\nTEST_ONE=$&x\nPORT=1\nTEST_TWO=b\n'); assert.equal(process.env.TEST_ONE, '$&x'); } finally { paths.root = old; }
});
test('the page brings its own parts, and its rules allow only YouTube\'s pictures from outside', async () => {
  const d = await start(); const { text, headers } = await d.call('GET', '/'); const rules = headers['content-security-policy']; assert.match(rules, /img-src 'self' https:\/\/i\.ytimg\.com;/); assert.match(rules, /media-src 'self' blob:/); assert.match(rules, /script-src 'self';/); assert.doesNotMatch(rules, /unsafe/); assert.doesNotMatch(text, /\sstyle=|\son\w+=|<script>/);
  const parts = [...text.matchAll(/(?:src|href)="(\/[\w-]+\.(?:js|css))"/g)].map((m) => m[1]); assert.ok(parts.includes('/look-picker.js') && parts.includes('/trends.js')); const code = {}; for (const p of parts) { const r = await d.call('GET', p); assert.equal(r.status, 200, p); code[p] = r.text; }
  // Every part of the page a script asks for by name is there. media.js adds a few itself.
  const ids = new Set([...text.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1])); assert.equal(ids.size, [...text.matchAll(/\sid="/g)].length, 'no id twice'); for (const p of ['/look-picker.js', '/trends.js']) for (const [, id] of code[p].matchAll(/\$\('([\w-]+)'\)|put\('([\w-]+)'/g)) if (id) assert.ok(ids.has(id), `${p} asks for ${id}`); assert.doesNotMatch(code['/trends.js'] + code['/look-picker.js'], /innerHTML|insertAdjacentHTML|document\.write/); d.close();
});
test('Make has a tab for each kind of video, and every option has a place', async () => {
  const d = await start(); const { text } = await d.call('GET', '/'); const app = (await d.call('GET', '/app.js')).text; assert.deepEqual([...text.matchAll(/name="from" value="(\w+)"/g)].map((m) => m[1]), ['trends', 'topic', 'script', 'talk', 'react', 'over']);
  const parts = [...text.matchAll(/<details class="opt[\w -]*" id="opt-(\w+)"( open)?>([\s\S]*?)(?=<details class="opt|<div class="send">|<div class="opt-row")/g)]; const inside = { voice: ['voices'], look: ['looks', 'look-all'], music: ['sound'], more: ['captions', 'effects-box', 'faces', 'facts-more', 'footage-ai', 'defaults'] }; assert.deepEqual(parts.map((m) => m[1]), Object.keys(inside));
  for (const [, name, open, body] of parts) { assert.equal(open, undefined, `${name} starts closed`); assert.ok(body.includes(`id="now-${name}"`)); assert.ok(app.includes(`put('now-${name}'`), name); for (const id of inside[name]) assert.ok(body.includes(`id="${id}"`), `${id} is in ${name}`); }
  const rest = parts.reduce((t, m) => t.replace(m[0], ''), text); for (const id of ['scripts', 'topic', 'angle', 'sources', 'pick-first', 'shapes', 'length', 'clips', 'go', 'own-first', 'by-talk', 'trends-list', 'trends-pick', 'quit-open']) assert.ok(rest.includes(`id="${id}"`), `${id} is always in sight`); d.close();
});
test('a second press on a trend while a video is being made says so, and starts nothing', async () => {
  const child = path.join(temp, 'slow.mjs'); fs.writeFileSync(child, 'console.log(\'@@{"did":{"energy":"Fast, urgent news","sources":"4 pages, 3 from this week"}}\'); setInterval(() => {}, 1000);'); const d = await start([process.execPath, child], { trends: { voiceReady: () => true, fetchImpl: async () => Response.json({ models: [{ name: 'x' }] }) } });
  await d.call('POST', '/api/make', { body: { topic: 'locks' } }); await new Promise((r) => { setTimeout(r, 400); }); const { json } = await d.call('GET', '/api/state'); assert.deepEqual(json.job.did, { energy: 'Fast, urgent news', sources: '4 pages, 3 from this week' }); const again = await d.call('POST', '/api/trends/make', { body: { subject: 'door locks' } }); assert.equal(again.status, 409, again.text); assert.match(again.json.error, /Still busy/); assert.equal((await d.call('GET', '/api/state')).json.job.title, 'locks'); assert.equal((await d.call('POST', '/api/trends/make', { key: null, body: {} })).status, 403); await d.call('POST', '/api/job/stop', { body: {} }); await new Promise((r) => { setTimeout(r, 300); }); d.close();
});
test('every look has its samples, its own colors and yours, and bad colors are refused', async () => {
  const d = await start(); const looks = async () => (await d.call('GET', '/api/state')).json.looks; const all = await looks(); assert.ok(all.length >= 14); const HEX = /^#[0-9a-f]{6}$/i;
  for (const l of all) { assert.ok(l.name && l.group && l.blurb.length < 60, l.id); for (const p of ['back', 'main', 'second']) assert.match(l.colors[p], HEX); assert.equal(l.mine, null); for (const f of ['wide.mp4', 'wide.jpg', 'short.mp4', 'short.jpg']) { const r = await d.call('HEAD', `/looks/${l.id}-${f}`); assert.equal(r.status, 200, `${l.id}-${f}`); assert.equal(r.headers['content-type'], f.endsWith('mp4') ? 'video/mp4' : 'image/jpeg'); } }
  const save = (body, more) => d.call('POST', '/api/looks/colors', { body, ...more }); const [{ id }] = all; assert.equal((await save({ look: id, colors: { main: '#ff8800' } }, { key: null })).status, 403); for (const bad of [{ look: 'nope', colors: null }, { look: id, colors: { main: 'red' } }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  const kept = await save({ look: id, colors: { main: '#ff8800' } }); assert.equal(kept.status, 200, kept.text); assert.equal(kept.json.mine.main, '#ff8800'); assert.equal((await looks()).find((l) => l.id === id).mine.main, '#ff8800'); assert.equal((await d.call('GET', `/preview/${id}/wide/0/sample?c=x-00ff00-x`)).status, 200); assert.ok((await d.call('GET', `/preview/${id}/wide/0/sample?c=nonsense`)).status >= 400); assert.ok((await d.call('GET', `/looks/try/${id}/wide/nonsense.mp4`)).status >= 400);
  assert.equal((await save({ look: id, colors: null })).json.mine, null); fs.rmSync(path.join(process.env.CONFIG_DIR, 'settings.json')); d.close();
});
