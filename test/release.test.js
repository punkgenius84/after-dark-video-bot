import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readZip, writeZip } from '../utils/zip.js';
import { look, newer, prepare } from '../utils/update.js';
import { apply, askToGoBack, badPath, canGoBack, decide, failed, goBack, LIST, partsMissing, readResult, readState, start, worked, writeState } from '../utils/update-files.mjs';
import { UpdateWatcher } from '../utils/update-routes.js';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { ReleaseJobs } from '../utils/release-parts.js';

const sum = (d) => crypto.createHash('sha256').update(d).digest('hex'); const quiet = { log: () => {} };
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); const KEY = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const config = { repo: 'someone/bot', zip: 'bot.zip', folder: 'bot', keys: [KEY], page: 'https://github.com/someone/bot/releases', site: '', contact: '' };
const OLD = { 'index.js': 'console.log("old")\n', 'package.json': '{"version":"1.0.0"}', 'EZSetup.bat': 'old bat', 'utils/gone.js': 'gone', 'utils/a.js': 'a1', 'my-scripts/example.md': 'example 1' };
const NEW = { 'index.js': 'console.log("new")\n', 'package.json': '{"version":"1.1.0"}', 'EZSetup.bat': 'new bat', 'utils/b/new.js': 'b1', 'utils/a.js': 'a2', 'my-scripts/example.md': 'example 2' };
const listFor = (files, version) => JSON.stringify({ version, files: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, sum(t)])) });
const write = (root, files) => { for (const [n, t] of Object.entries(files)) { const f = path.join(root, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); } };
const mine = { '.env': 'KEY=made-up', 'config/tokens.json': 'sign-in', 'config/settings.json': '{}', 'data/agent.db': 'videos', 'data/my-voice/v.wav': 'voice', 'models/m.onnx': 'model', 'my-scripts/own.md': 'my own' };
let n = 0; function install(files = OLD, version = '1.0.0') { n += 1; const root = path.join(temp, `program (${n}) & co`); write(root, { ...files, [LIST]: listFor(files, version), ...mine }); return root; }
const all = (root, base = '') => fs.readdirSync(path.join(root, base), { withFileTypes: true }).filter((f) => f.name !== '.update').flatMap((f) => (f.isDirectory() ? all(root, `${base}${f.name}/`) : [`${base}${f.name}`])).sort();
const picture = (root) => Object.fromEntries(all(root).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
function release(files = NEW, version = '1.1.0', { change = (u) => u, key = privateKey, extra = [], list } = {}) {
  const zip = writeZip([...Object.entries(files).map(([f, t]) => [`bot/${f}`, Buffer.from(t)]), [`bot/${LIST}`, Buffer.from(list ?? listFor(files, version))], ...extra]);
  const json = Buffer.from(JSON.stringify(change({ format: 1, version, date: '2027-01-05', bytes: zip.length, sha256: sum(zip), minNode: '22.13.0', history: [{ version, points: ['Something new'] }, { version: '1.0.5', points: ['In between'] }, { version: '1.0.0', points: ['Old news'] }] }))); return { zip, json, sig: Buffer.from(crypto.sign(null, json, key).toString('base64')) };
}
const github = (r, seen = []) => async (url) => { seen.push(url); const u = new URL(url); if (u.hostname === 'github.com') return new Response(null, { status: 302, headers: { location: `https://release-assets.githubusercontent.com/x/${u.pathname.split('/').pop()}?token=1` } }); const body = { 'update.json': r.json, 'update.json.sig': r.sig, 'bot.zip': r.zip }[u.pathname.split('/').pop()]; return body ? new Response(body) : new Response('', { status: 404 }); };
const get = (root, r, more = {}) => prepare({ version: '1.1.0', current: '1.0.0', root, config, fetchImpl: github(r), parts: async () => { throw new Error('no parts wanted'); }, test: async () => {}, database: path.join(root, 'data', 'agent.db'), ...more });
const lockFor = (version) => JSON.stringify({ packages: { '': {}, 'node_modules/thing': { version }, 'node_modules/other-pc': { version, optional: true } } });

test('versions are compared as numbers', () => { assert.ok(newer('2.10.0', '2.9.9')); assert.ok(!newer('2.5.0', '2.5.0')); assert.ok(!newer('2.4.9', '2.5.0')); assert.ok(!newer('nonsense', '1.0.0')); assert.ok(!newer('2.5.0-beta', '1.0.0')); });

test('the zip reader gives back what was written and refuses damaged ones', () => {
  const files = [['a/b.txt', Buffer.from('hello '.repeat(500))], ['c.bin', crypto.randomBytes(300)], ['empty', Buffer.alloc(0)]]; const zip = writeZip(files, new Date('2027-01-01T00:00:00Z')); assert.deepEqual([...readZip(zip)].map(([k, v]) => [k, sum(v)]), files.map(([k, v]) => [k, sum(v)])); assert.equal(sum(zip), sum(writeZip(files, new Date('2027-01-01T00:00:00Z'))));
  const bad = Buffer.from(zip); bad[60] ^= 0xff; assert.throws(() => readZip(bad), /damaged/); assert.throws(() => readZip(zip.subarray(0, 200)), /cut off/); assert.throws(() => readZip(zip, { maxTotal: 100 }), /too big/); assert.throws(() => readZip(writeZip([['A', Buffer.from('1')], ['a', Buffer.from('2')]])), /twice/);
});

test('no list can name one of your files or a place outside the folder', () => {
  for (const p of ['.env', '.ENV', 'config/settings.json', 'config/tokens.json', 'Data/agent.db', 'models/x', 'node_modules/x/y.js', '.update/state.json', '.git/hooks/x', '../x', 'a/../../x', '/etc/x', 'C:/x', 'a\\b', 'a//b', 'con.txt', 'x/nul', 'end.', 'a:b', '']) assert.ok(badPath(p), p);
  for (const p of ['index.js', '.env.example', '.claude/hooks/guard.mjs', 'config/README.txt', 'my-scripts/sim-swap.md', 'Undo last update.bat', 'assets/fonts/Inter-Bold.otf']) assert.ok(!badPath(p), p);
});

test('look: a signed version, with the news of every version you skipped', async () => {
  const seen = []; const u = await look({ current: '1.0.0', config, fetchImpl: github(release(), seen) }); assert.equal(u.newer, true); assert.deepEqual(u.news.map((x) => x.version), ['1.1.0', '1.0.5']); assert.equal(u.page, 'https://github.com/someone/bot/releases/latest'); assert.ok(seen[0].endsWith('/releases/latest/download/update.json'));
  assert.equal((await look({ current: '1.1.0', config, fetchImpl: github(release()) })).newer, false); await assert.rejects(look({ current: '1.0.0', config: { ...config, repo: '' } }), /no download page/);
});

test('look: somebody else\'s signature, a changed file and a strange address are refused', async () => {
  const other = crypto.generateKeyPairSync('ed25519').privateKey; await assert.rejects(look({ current: '1.0.0', config, fetchImpl: github(release(NEW, '1.1.0', { key: other })) }), /isn't signed/);
  const r = release(); r.json = Buffer.from(r.json.toString().replace('1.1.0', '9.9.9')); await assert.rejects(look({ current: '1.0.0', config, fetchImpl: github(r) }), /isn't signed/);
  for (const to of ['https://evil.example/update.json', 'http://github.com/x', 'https://github.com.evil.example/x', 'https://127.0.0.1/x']) await assert.rejects(look({ current: '1.0.0', config, fetchImpl: async () => new Response(null, { status: 302, headers: { location: to } }) }), /address I don't know/, to);
  await assert.rejects(look({ current: '1.0.0', config, fetchImpl: async () => new Response('x'.repeat(300000)) }), /bigger than it should be/); await assert.rejects(look({ current: '1.0.0', config, fetchImpl: async () => { throw new TypeError('fetch failed'); } }), /didn't answer/);
});

test('an update replaces the program and nothing of yours', async () => {
  const root = install(); const before = picture(root); await get(root, release()); assert.deepEqual(picture(root), before, 'getting it changes nothing'); assert.equal(readState(root).step, 'ready'); assert.equal(start(root, quiet), true);
  const after = picture(root); for (const f of Object.keys(mine)) assert.equal(after[f], mine[f], f); for (const f of Object.keys(NEW)) assert.equal(after[f], NEW[f], f); assert.ok(!('utils/gone.js' in after)); assert.deepEqual(readResult(root).what, 'updated'); assert.equal(start(root, quiet), false, 'only once'); assert.equal(canGoBack(root), '1.0.0');
  assert.ok(fs.existsSync(path.join(root, '.update', 'old-1.0.0', 'data', 'agent.db')), 'a copy of the list of videos');
});

test('undo puts the old version back exactly, and your newer files stay', async () => {
  const root = install(); const before = picture(root); await get(root, release()); start(root, quiet); assert.ok(worked(root)); write(root, { 'my-scripts/later.md': 'written after', 'data/agent.db': 'more videos' });
  assert.ok(askToGoBack(root)); assert.equal(start(root, quiet), true); assert.deepEqual(picture(root), { ...before, 'my-scripts/later.md': 'written after', 'data/agent.db': 'more videos' }); assert.equal(readResult(root).what, 'undone'); assert.equal(canGoBack(root), null); assert.equal(start(root, quiet), false);
});

test('after an update by hand, the older copy is not offered any more', async () => {
  const root = install(); await get(root, release()); start(root, quiet); assert.ok(worked(root)); const p = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); assert.equal(canGoBack(root), '1.0.0');
  write(root, { 'package.json': JSON.stringify({ ...p, version: '1.2.0' }), 'utils/a.js': 'a3' }); const now = picture(root); assert.equal(canGoBack(root), null); assert.equal(askToGoBack(root), false); assert.equal(start(root, quiet), false); assert.deepEqual(picture(root), now);
});

test('files you changed: examples stay, program files are kept as a copy', async () => {
  const root = install(); write(root, { 'my-scripts/example.md': 'my edit', 'utils/a.js': 'my tweak' }); const p = await get(root, release()); assert.deepEqual(p.kept, ['my-scripts/example.md']); assert.deepEqual(p.yours, ['utils/a.js']); start(root, quiet);
  const now = picture(root); assert.equal(now['my-scripts/example.md'], 'my edit'); assert.equal(now['utils/a.js'], 'a2'); assert.equal(fs.readFileSync(path.join(root, '.update', 'changed-by-you', '1.0.0', 'utils/a.js'), 'utf8'), 'my tweak');
  const other = install(); fs.rmSync(path.join(other, 'my-scripts/example.md')); await get(other, release()); start(other, quiet); assert.ok(!fs.existsSync(path.join(other, 'my-scripts/example.md')), 'a deleted example stays deleted');
});

test('a copy without a list, like 2.4, updates too', async () => { const root = install(); fs.rmSync(path.join(root, LIST)); const before = picture(root); await get(root, release()); start(root, quiet); assert.equal(picture(root)['index.js'], NEW['index.js']); assert.equal(picture(root)['my-scripts/example.md'], 'example 1'); goBack(root, quiet); assert.deepEqual(picture(root), before); });

test('cut off anywhere in the middle, the old version comes back', async () => {
  // Stops the swap after each file operation in turn, like a power cut would.
  let stops = 0; for (let k = 1; k < 80; k += 1) {
    const root = install({ ...OLD, 'package-lock.json': lockFor('1') }); write(root, { 'node_modules/.package-lock.json': lockFor('1'), 'node_modules/thing/x.js': 'one' }); const before = picture(root); const next = { ...NEW, 'package-lock.json': lockFor('2') };
    await get(root, release(next), { parts: async (folder) => write(folder, { 'node_modules/.package-lock.json': lockFor('2'), 'node_modules/thing/x.js': 'two' }) });
    const real = fs.renameSync; let count = 0; fs.renameSync = (...a) => { count += 1; if (count === k) { fs.renameSync = () => { throw Object.assign(new Error('power cut'), { code: 'CUT' }); }; throw Object.assign(new Error('power cut'), { code: 'CUT' }); } return real(...a); };
    let died = false; try { start(root, quiet); } catch { died = true; } finally { fs.renameSync = real; }
    if (count < k) { assert.equal(picture(root)['index.js'], NEW['index.js']); assert.equal(picture(root)['node_modules/thing/x.js'], 'two'); assert.ok(stops > 8, `${stops}`); return; }
    stops += 1; const step = readState(root)?.step; if (step === 'done') { assert.equal(picture(root)['index.js'], NEW['index.js']); continue; } start(root, quiet); if (step === 'ready') { assert.equal(picture(root)['index.js'], NEW['index.js'], `stop ${k}`); continue; }
    assert.deepEqual(picture(root), before, `stop ${k} (${step}, ${died})`); assert.equal(start(root, quiet), false); assert.equal(readResult(root).what, 'failed');
  }
  assert.fail('never finished');
});

test('a file that Windows won\'t let go of: the old version stays', async () => {
  const root = install(); const before = picture(root); await get(root, release()); const real = fs.renameSync; const nap = Atomics.wait; Atomics.wait = () => 'timed-out'; fs.renameSync = (a, b) => { if (b.endsWith(`utils${path.sep}a.js`) && !fs.renameSync.back) { if (readState(root).step === 'undoing') fs.renameSync.back = true; else throw Object.assign(new Error('EBUSY: busy'), { code: 'EBUSY' }); } return real(a, b); };
  try { assert.equal(start(root, quiet), true); } finally { fs.renameSync = real; Atomics.wait = nap; } assert.deepEqual(picture(root), before); assert.match(readResult(root).text, /a file is in use/);
});

test('a new version that can\'t start goes back by itself, once', async () => {
  const root = install(); const before = picture(root); await get(root, release()); start(root, quiet); assert.equal(failed(root, quiet), true); assert.deepEqual(picture(root), before); assert.match(readResult(root).text, /didn't start on this PC/); assert.equal(failed(root, quiet), false);
  const fine = install(); await get(fine, release()); start(fine, quiet); worked(fine); assert.equal(failed(fine, quiet), false, 'a crash weeks later is not the update');
});

test('new packages are fetched beside the old ones and swapped with the files', async () => {
  const root = install({ ...OLD, 'package-lock.json': lockFor('1') }); write(root, { 'node_modules/.package-lock.json': lockFor('1'), 'node_modules/thing/x.js': 'one' }); assert.equal(partsMissing(root), false); const next = { ...NEW, 'package-lock.json': lockFor('2') };
  await assert.rejects(get(root, release(next), { parts: async () => { throw new Error('no internet'); } }), /nothing was changed/); assert.equal(readState(root), null); assert.equal(picture(root)['node_modules/thing/x.js'], 'one');
  const p = await get(root, release(next), { parts: async (folder) => write(folder, { 'node_modules/.package-lock.json': lockFor('2'), 'node_modules/thing/x.js': 'two' }) }); assert.equal(p.parts, true); start(root, quiet); assert.equal(picture(root)['node_modules/thing/x.js'], 'two'); assert.equal(partsMissing(root), false);
  goBack(root, quiet); assert.equal(picture(root)['node_modules/thing/x.js'], 'one'); fs.writeFileSync(path.join(root, 'package-lock.json'), lockFor('3')); assert.equal(partsMissing(root), true, 'files copied by hand: EZSetup.bat gets the parts');
});

test('get: every bad release is refused and nothing changes', async () => {
  const cases = [[release({ ...NEW, 'config/settings.json': '{}' }), /where none should be/], [release(NEW, '1.1.0', { extra: [['other/x.js', Buffer.from('x')]] }), /where none should be/], [release(NEW, '1.1.0', { extra: [['bot/../../x.js', Buffer.from('x')]] }), /where none should be/], [release(NEW, '1.1.0', { extra: [['bot/more.js', Buffer.from('x')]] }), /list doesn't match/], [release(NEW, '1.1.0', { list: listFor({ ...NEW, 'index.js': 'x' }, '1.1.0') }), /list doesn't match/], [release({ ...NEW, 'package.json': '{"version":"7.0.0"}' }), /another version/], [release(NEW, '1.1.0', { change: (u) => ({ ...u, minNode: '99.0.0' }) }), /needs Node.js 99/], [release(NEW, '1.0.0'), /already have the newest/], [release(NEW, '1.2.0'), /came out while/]];
  const root = install(); const before = picture(root); for (const [r, why] of cases) await assert.rejects(get(root, r), why); const swapped = release(); const evil = release({ ...NEW, 'index.js': 'evil' }); await assert.rejects(get(root, { ...swapped, zip: evil.zip }), /isn't the file that was signed|bigger/);
  await assert.rejects(get(root, release(), { test: async () => { throw new Error('SyntaxError'); } }), /doesn't start on this PC/); assert.deepEqual(picture(root), before); assert.equal(readState(root), null); assert.ok(!fs.existsSync(path.join(root, '.update', 'new')));
  fs.mkdirSync(path.join(root, '.git')); await assert.rejects(get(root, release()), /git pull/);
});

test('files changed between the check and the swap: nothing is put in', async () => { const root = install(); const before = picture(root); await get(root, release()); fs.writeFileSync(path.join(root, '.update/new/app/index.js'), 'evil'); start(root, quiet); assert.deepEqual(picture(root), before); assert.match(readResult(root).text, /nothing changed/); });

test('the helper that EZSetup.bat runs answers with exit codes', async () => {
  const root = install({ ...OLD, 'package-lock.json': lockFor('1') }); fs.copyFileSync(new URL('../utils/update-files.mjs', import.meta.url), path.join(root, 'utils/update-files.mjs')); const run = (w) => spawnSync(process.execPath, [path.join(root, 'utils/update-files.mjs'), w], { encoding: 'utf8' });
  assert.equal(run('start').status, 0); assert.equal(run('parts').status, 3); assert.equal(run('failed').status, 0); assert.equal(run('undo').status, 1); write(root, { 'node_modules/.package-lock.json': lockFor('1') }); await get(root, release({ ...NEW, 'package-lock.json': lockFor('1') })); const r = run('start'); assert.equal(r.status, 75, r.stdout); assert.match(r.stdout, /Putting in version 1.1.0/); assert.equal(run('failed').status, 75); assert.equal(run('start').status, 0); assert.equal(picture(root)['index.js'], OLD['index.js']);
});

async function serve(more = {}, command = [process.execPath, '-e', '']) {
  const db = new Database(':memory:'); const jobs = new Jobs(command); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); const root = install(); const updates = new UpdateWatcher({ current: '1.0.0', config, find: async () => look({ current: '1.0.0', config, fetchImpl: github(release()) }) });
  const release_ = new ReleaseJobs({ db, current: '1.0.0', updates, ...more }); const app = createApp({ db, jobs, token: 'k'.repeat(43), port, release: release_ }); holder.on('request', app); const call = async (p, body, key = 'k'.repeat(43)) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j, text: t }; }; return { call, db, jobs, root, updates, close: () => { holder.close(); holder.closeAllConnections(); db.close(); } };
}
test('the page: look, the button for the version you saw, and the privacy page', async () => {
  const s = await serve(); try {
    assert.equal((await s.call('/api/update', undefined, 'wrong')).status, 403); let r = await s.call('/api/update'); assert.equal(r.json.latest, null); assert.equal(r.json.on, true); r = await s.call('/api/update/look', {}); assert.equal(r.json.latest.version, '1.1.0'); assert.equal(r.json.latest.raw, undefined); assert.deepEqual(r.json.latest.news[0].points, ['Something new']);
    assert.equal((await s.call('/api/update/get', { version: '3.0.0' })).status, 409); assert.equal((await s.call('/api/update/get', { version: '1.1.0' })).status, 202); assert.equal((await s.call('/api/update/install', {})).status, 409);
    const p = await s.call('/privacy'); assert.equal(p.status, 200); assert.match(p.text, /YouTube API Services/); assert.match(p.text, /policies\.google\.com\/privacy/); assert.match(p.text, /security\.google\.com\/settings\/security\/permissions/); assert.doesNotMatch(p.text, /\*\*/);
  } finally { s.close(); }
});
