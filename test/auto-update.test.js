// New versions that go in by themselves: when, when not, and never twice. The stand-ins sign with a
// key made here, and what is checked is the bot's own code, from the look to the swap of the files.
import { temp } from './helpers.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { saveSettings } from '../utils/config.js';
import { ReleaseJobs } from '../utils/release-parts.js';
import { AutoUpdate, tried, UpdateWatcher } from '../utils/update-routes.js';
import { askToGoBack, failed, LIST, readResult, readState, start, worked } from '../utils/update-files.mjs';
import { look, prepare } from '../utils/update.js';
import { currentWeek } from '../utils/week.js';
import { writeZip } from '../utils/zip.js';
import { nap, openPage, skip } from './page.js';

const sum = (d) => crypto.createHash('sha256').update(d).digest('hex'); const quiet = { log: () => {} }; const S = 1000; const MIN = 60 * S; const PAGE = 'page-one-1';
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); const other = crypto.generateKeyPairSync('ed25519').privateKey;
const config = { repo: 'someone/bot', zip: 'bot.zip', folder: 'bot', keys: [publicKey.export({ format: 'der', type: 'spki' }).toString('base64')], page: 'https://github.com/someone/bot/releases', site: '', contact: '' };
const filesOf = (version) => ({ 'index.js': `console.log("${version}")\n`, 'package.json': JSON.stringify({ version }) }); const listFor = (files, version) => JSON.stringify({ version, files: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, sum(t)])) });
function release(version, { key = privateKey } = {}) { const files = filesOf(version); const zip = writeZip([...Object.entries(files).map(([f, t]) => [`bot/${f}`, Buffer.from(t)]), [`bot/${LIST}`, Buffer.from(listFor(files, version))]]); const json = Buffer.from(JSON.stringify({ format: 1, version, date: '2027-01-05', bytes: zip.length, sha256: sum(zip), minNode: '22.13.0', history: [{ version, points: ['Something new'] }] })); return { zip, json, sig: Buffer.from(crypto.sign(null, json, key).toString('base64')) }; }
const github = (r) => async (url) => { if (!r) throw new TypeError('fetch failed'); const body = { 'update.json': r.json, 'update.json.sig': r.sig, 'bot.zip': r.zip }[new URL(url).pathname.split('/').pop()]; return body ? new Response(body) : new Response('', { status: 404 }); };
let n = 0; const install = () => { n += 1; const root = path.join(temp, `bot ${n}`); fs.mkdirSync(root, { recursive: true }); for (const [f, t] of Object.entries({ ...filesOf('1.0.0'), [LIST]: listFor(filesOf('1.0.0'), '1.0.0') })) fs.writeFileSync(path.join(root, f), t); return root; };
const versionOf = (root) => JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
beforeEach(() => { saveSettings({ updateCheck: true, updateAuto: true }); });

// One opening of the bot: its clock, its jobs (the real download and checks, without a second program) and its restart.
function bot(root, out, { restart = true, db = null, test: trial = async () => {}, fetchImpl, due = () => false, sharer = null } = {}) {
  const b = { clock: 1e6, restarts: 0, gets: [], out }; const current = versionOf(root); const net = () => fetchImpl ?? github(b.out);
  b.jobs = { current: null, last: null, start(kind, args, about) { if (this.current) throw new Error('busy'); const job = { ...about, kind, startedAt: b.clock }; this.current = job; b.gets.push(args); b.working = prepare({ version: args[2], current, root, config, fetchImpl: net(), parts: async () => {}, test: trial, database: path.join(root, 'agent.db') }).catch((e) => { job.error = e.message; }).then(() => { this.current = null; this.last = job; }); return job; } };
  b.updates = new UpdateWatcher({ current, config, find: () => look({ current, config, fetchImpl: net() }) }); b.auto = new AutoUpdate({ updates: b.updates, jobs: b.jobs, db, sharer, root, restart: restart ? () => { b.restarts += 1; } : null, now: () => b.clock, due, making: path.join(root, 'making.lock') });
  b.look = () => b.updates.look({ quiet: true }).catch(() => {}); b.auto.start(1e9); // the ticks are ours
  b.beat = (busy = false, more = {}) => b.auto.hear(PAGE, { busy, ...more }); b.tick = async (ms = 0) => { b.clock += ms; b.auto.tick(); await b.working; }; b.ready = async () => { await b.look(); await b.tick(); await b.tick(); }; b.shut = () => b.auto.stop(); return b;
}
const reopen = (root) => { while (start(root, quiet)) { /* what EZSetup.bat does */ } };

test('opened with a new version out: got, checked, put in with one restart, and quiet after that', async () => {
  const root = install(); const b = bot(root, release('1.1.0')); await b.ready(); assert.deepEqual(b.gets, [['update', 'get', '1.1.0']]); assert.equal(b.jobs.last.auto, true); assert.equal(readState(root).step, 'ready'); assert.equal(b.restarts, 0, 'the page hears it first');
  assert.equal(b.beat(), '1.1.0'); assert.equal(b.beat(), null, 'asked once'); await b.tick(MIN); assert.equal(b.restarts, 0, 'the answer to the page starts it again, nothing else does'); reopen(root); assert.equal(versionOf(root), '1.1.0'); assert.equal(readResult(root).what, 'updated'); assert.ok(worked(root));
  const next = bot(root, release('1.1.0')); await next.ready(); next.beat(); await next.tick(MIN); assert.equal(next.gets.length, 0); assert.equal(next.restarts, 0); assert.equal(next.updates.latest.newer, false);
});
test('no page open: it waits for one a moment, then starts again by itself, once', async () => {
  const b = bot(install(), release('1.1.0')); await b.ready(); assert.equal(b.restarts, 0); await b.tick(21 * S); assert.equal(b.restarts, 1); await b.tick(MIN); assert.equal(b.restarts, 1);
  const c = bot(install(), release('1.1.0')); c.beat(true); await c.ready(); await c.tick(30 * S); assert.equal(c.restarts, 0, 'a page that went silent counts as busy'); c.auto.hear(PAGE, { bye: true }); await c.tick(); assert.equal(c.restarts, 1, 'and one that was closed doesn\'t');
});
test('no internet: nothing is held up and nothing is said', async () => { const b = bot(install(), null); await b.ready(); assert.equal(b.updates.problem, null); assert.equal(b.gets.length, 0); assert.equal(b.jobs.current, null); await assert.rejects(b.updates.look(), /didn't answer/); assert.match(b.updates.problem.text, /Check your internet/, 'your own press still gets an answer'); });
test('somebody else\'s signature: nothing is downloaded or put in, now or later', async () => {
  const root = install(); const b = bot(root, release('1.1.0', { key: other })); await b.ready(); await b.ready(); assert.equal(b.gets.length, 0); assert.equal(b.updates.problem.code, 'bad_signature');
  // Swapped between the look and the download: the job checks the signature again.
  b.out = release('1.1.0'); await b.look(); b.out = release('1.1.0', { key: other }); await b.tick(); await b.tick(); assert.equal(b.gets.length, 1); assert.equal(readState(root), null); assert.match(tried(root)['1.1.0'].why, /isn't signed/);
  b.out = release('1.1.0'); await b.look(); await b.tick(MIN); assert.equal(b.gets.length, 1); assert.equal(b.beat(), null); b.shut(); const next = bot(root, release('1.1.0')); await next.ready(); assert.equal(next.gets.length, 0, 'not after a restart either'); assert.equal(versionOf(root), '1.0.0');
});
test('a download that went wrong isn\'t tried again by itself, and a newer version is', async () => {
  const root = install(); const bad = release('1.1.0'); bad.zip = Buffer.concat([bad.zip.subarray(0, -1), Buffer.from('x')]); const b = bot(root, bad); await b.ready(); assert.equal(b.gets.length, 1); assert.deepEqual([b.auto.about().was, b.auto.about().next], ['failed', false]); for (let i = 0; i < 5; i += 1) { await b.look(); await b.tick(MIN); } assert.equal(b.gets.length, 1);
  const c = bot(root, release('1.1.0'), { test: async () => { throw new Error('SyntaxError'); } }); await c.ready(); assert.equal(c.gets.length, 0); c.out = release('1.2.0'); await c.ready(); assert.equal(c.gets.length, 1); assert.match(tried(root)['1.2.0'].why, /doesn't start on this PC/); await c.ready(); assert.equal(c.gets.length, 1);
  const d = bot(root, release('1.3.0')); await d.ready(); assert.equal(d.beat(), '1.3.0'); const e = bot(root, release('1.1.0')); await e.ready(); assert.equal(e.gets.length, 0, 'an old one that failed stays out');
});
test('a version that didn\'t start, or that you went back from, never goes in by itself again', async () => {
  const root = install(); const b = bot(root, release('1.1.0')); await b.ready(); b.beat(); reopen(root); assert.equal(failed(root, quiet), true); assert.equal(versionOf(root), '1.0.0'); const c = bot(root, release('1.1.0')); await c.ready(); c.beat(); assert.equal(c.gets.length, 0); assert.equal(c.auto.about().was, 'failed');
  // Put in by your own press, and then back.
  const mine = install(); await prepare({ version: '1.1.0', current: '1.0.0', root: mine, config, fetchImpl: github(release('1.1.0')), test: async () => {}, database: 'x' }); reopen(mine); worked(mine); assert.ok(askToGoBack(mine)); reopen(mine); assert.equal(versionOf(mine), '1.0.0');
  for (let i = 0; i < 3; i += 1) { const d = bot(mine, release('1.1.0')); await d.ready(); d.beat(); await d.tick(MIN); assert.equal(d.gets.length + d.restarts, 0); assert.equal(d.auto.about().was, 'back'); d.shut(); } const e = bot(mine, release('1.2.0')); await e.ready(); assert.equal(e.beat(), '1.2.0', 'a newer one goes in');
});
test('nothing starts again while something runs, is due, or somebody is busy. The version waits', async () => {
  const db = new Database(':memory:'); currentWeek(db); const week = (state) => db.db.exec(`DELETE FROM weeks; INSERT INTO weeks (state, data, created_at) VALUES ('${state}', '{}', '${new Date().toISOString()}')`); let due = false; let sending = false; const root = install(); const b = bot(root, release('1.1.0'), { db, due: () => due, sharer: { busy: () => sending } }); await b.ready(); const waits = async (why) => { assert.equal(b.beat(), null, why); await b.tick(); assert.equal(b.restarts, 0, why); assert.equal(readState(root).step, 'ready', why); };
  b.jobs.current = { kind: 'Making a video' }; await waits('a video is being made'); b.jobs.current = null; week('making'); await waits('a week is being made'); week('done'); due = true; await waits('something is due'); due = false; sending = true; await waits('a Short is being sent'); sending = false;
  fs.writeFileSync(path.join(root, 'making.lock'), String(process.pid)); await waits('a video is being made in another window'); fs.rmSync(path.join(root, 'making.lock'));
  assert.equal(b.beat(true), null, 'somebody types'); assert.equal(b.beat(true, { recording: true }), null, 'a recording is on'); assert.equal(b.auto.hear('page-two-2', {}), null, 'one that doesn\'t say counts as busy'); assert.equal(b.beat(), null, 'the other page is still busy'); b.auto.hear('page-two-2', { busy: false }); b.clock += 20 * S; assert.equal(b.beat(), null, 'the other page went silent'); b.auto.hear('page-two-2', { bye: true });
  b.clock += 10 * MIN; assert.equal(b.beat(), null, 'only shortly after the start'); await b.tick(); assert.equal(b.auto.about().soon, false); assert.equal(b.restarts, 0); reopen(root); assert.equal(versionOf(root), '1.1.0', 'it goes in the next time you open the bot');
});
test('later on it only gets the version, and never during a job, a recording or over a video that stopped', async () => {
  const root = install(); const b = bot(root, release('1.0.0')); await b.ready(); b.clock += 60 * MIN; b.out = release('1.1.0'); await b.look(); b.jobs.current = { kind: 'Making a video' }; await b.tick(); assert.equal(b.gets.length, 0); b.jobs.current = null; b.beat(true, { recording: true }); await b.tick(); assert.equal(b.gets.length, 0);
  b.beat(true); b.jobs.last = { kind: 'Making a video', error: 'It stopped.' }; await b.tick(); assert.equal(b.gets.length, 0, 'its buttons at the top stay'); b.jobs.last = null; await b.tick(); await b.tick(); assert.equal(b.gets.length, 1); assert.equal(b.beat(), null); assert.equal(readState(root).step, 'ready');
});
test('cut off by closing the bot: three tries at most. A bot that can\'t start itself again only gets it', async () => {
  const root = install(); for (let i = 0; i < 5; i += 1) { const b = bot(root, release('1.1.0'), { fetchImpl: undefined }); await b.look(); b.jobs.start = () => { b.gets.push(1); }; await b.tick(); assert.equal(b.gets.length, i < 3 ? 1 : 0, `opening ${i + 1}`); b.shut(); }
  const c = bot(install(), release('1.1.0'), { restart: false }); await c.ready(); assert.equal(c.gets.length, 1); assert.equal(c.beat(), null); await c.tick(MIN); assert.equal(c.auto.ready(), '1.1.0');
  const s = bot(install(), release('1.1.0')); s.jobs.start = function begin(kind, args, about) { s.gets.push(args); this.last = { ...about, kind, stopped: true, error: null }; }; await s.ready(); await s.ready(); assert.equal(s.gets.length, 1, 'you pressed Stop');
});
test('both switches turn it off, and a copy from git is left alone', async () => {
  for (const off of [{ updateAuto: false }, { updateCheck: false }]) { saveSettings({ updateCheck: true, updateAuto: true, ...off }); const b = bot(install(), release('1.1.0')); await b.ready(); await b.tick(MIN); assert.equal(b.gets.length, 0); assert.equal(b.beat(), null); assert.equal(b.auto.about().next, false); }
  saveSettings({ updateCheck: true, updateAuto: true }); const root = install(); fs.mkdirSync(path.join(root, '.git')); const b = bot(root, release('1.1.0')); await b.ready(); assert.equal(b.gets.length, 0);
  fs.rmSync(path.join(root, '.git'), { recursive: true }); fs.mkdirSync(path.join(root, '.update', 'by-itself.json'), { recursive: true }); const c = bot(root, release('1.1.0')); await c.ready(); await c.ready(); assert.equal(c.gets.length, 0, 'without its notes it does nothing');
});

const KEY = 'k'.repeat(43);
test('the page\'s side: it says who is busy, hears of the restart first, and has the switch', async () => {
  const db = new Database(':memory:'); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); let restarts = 0; const updates = new UpdateWatcher({ current: '1.0.0', config, find: () => look({ current: '1.0.0', config, fetchImpl: github(release('1.1.0')) }) });
  const rel = new ReleaseJobs({ db, current: '1.0.0', updates, restart: () => { restarts += 1; } }); holder.on('request', createApp({ db, jobs: new Jobs([process.execPath, '-e', '']), token: KEY, port, release: rel })); const call = async (p, body, key = KEY) => { const r = await fetch(`http://127.0.0.1:${port}/api/update${p}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  try {
    assert.equal((await call('/here', { id: PAGE, busy: false }, 'wrong')).status, 403); assert.equal((await call('/here', { busy: false })).status, 400); assert.deepEqual((await call('/here', { id: PAGE, busy: false })).json.going, null); let r = await call('/auto', { on: false }); assert.deepEqual([r.json.auto, r.json.daily, r.json.restarts], [false, true, true]); assert.equal((await call('/auto', { on: 'x' })).status, 400); r = await call('/auto', { on: true }); assert.equal(r.json.auto, true); r = await call('/daily', { on: false }); assert.equal(r.json.auto, false, 'no looking, no putting in'); await call('/daily', { on: true });
    rel.auto.hear = () => '1.1.0'; assert.equal((await call('/here', { id: PAGE, busy: false })).json.going, '1.1.0'); await nap(50); assert.equal(restarts, 1);
  } finally { holder.close(); holder.closeAllConnections(); db.close(); }
});
test('the page in a browser: idle, then typing counts, and Setup has the switch', { skip }, async (t) => {
  const seen = []; const real = AutoUpdate.prototype.hear; AutoUpdate.prototype.hear = function hear(id, said) { seen.push(said); return real.call(this, id, said); }; t.after(() => { AutoUpdate.prototype.hear = real; });
  const p = await openPage('#make/topic'); t.after(p.shut); await p.until(() => seen.length, 'the first word'); assert.deepEqual([seen[0].busy, seen[0].recording], [false, false]); p.type('topic', 'Two locks'); seen.length = 0; await p.until(() => seen.length, 'the next word'); assert.equal(seen[0].busy, true);
  await p.until(() => !p.$('update-auto').closest('label').hidden && p.$('update-auto').checked, 'the switch'); p.$('update-auto').click(); await p.until(() => /"updateAuto": false/.test(fs.readFileSync(path.join(process.env.CONFIG_DIR, 'settings.json'), 'utf8')), 'off'); assert.deepEqual(p.errors, []);
});
