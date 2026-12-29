// Quitting: at each step it says what is kept, keeps it, and offers to go on at the next start.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { goOnWith, makeVideo, clearStale } from '../pipeline.js';
import { paths, saveSettings } from '../utils/config.js';
import { openPage, appBrowsers } from '../utils/open-window.mjs';
import { afterwards, inTheMiddle, settle, unfinished } from '../utils/quit.js';
import { SMALL, tone } from './helpers.js';

const db = new Database(':memory:'); const slow = () => new Jobs([process.execPath, '-e', 'setInterval(() => {}, 1000)', '--']);
const row = (status, { files = [], details = {} } = {}) => { const v = db.createVideo({ title: `Two locks ${status}`, writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true }); for (const f of files) fs.writeFileSync(path.join(v.folder, f), '{}'); return db.update(v.id, { status, details: { ...details, pid: 999999 } }); };
const start = (kind, args, about) => { const jobs = slow(); jobs.start(kind, args, about); return jobs; };
const quit = async (jobs, how) => { const said = inTheMiddle({ db, jobs }); await settle({ db, jobs, how }); assert.equal(jobs.current, null, 'nothing runs any more'); return said; };

test('nothing running: no question, nothing kept', async () => { const jobs = slow(); assert.equal(inTheMiddle({ db, jobs }), null); assert.equal(await settle({ db, jobs, how: 'idle' }), null); assert.equal(unfinished({ db }), null); });
test('before the script is there it starts from the beginning, after that it goes on', async () => {
  const jobs = start('Making a video', ['make', '--topic=locks'], { title: 'Locks', writing: true }); const said = await quit(jobs, 'save'); assert.match(said.save, /starts from the beginning/); assert.deepEqual(unfinished({ db }), { title: 'Locks', kind: 'video', video: null });
  const v = row('making', { files: ['plan-now.json'] }); const later = await quit(start('Making a video', ['make', '--topic=locks'], { title: 'Locks', video: v.id }), 'save'); assert.match(later.save, /are kept.*starts over/); assert.equal(unfinished({ db }).video, v.id); assert.equal(db.video(v.id).status, 'failed'); assert.match(db.video(v.id).error, /Go on with it/);
});
test('quit now drops the video that is being made, and never a finished one or a recording', async () => {
  const v = row('making', { files: ['plan-now.json', 'narration.wav'] }); await quit(start('Making a video', ['make'], { title: 'x', video: v.id }), 'now'); assert.equal(db.video(v.id), null); assert.ok(!fs.existsSync(v.folder)); assert.equal(unfinished({ db }), null);
  const rec = row('making', { files: ['recording.mp4'], details: { choose: 'asks', plan: { asks: 'said' } } }); const said = await quit(start('Making a video', ['asked', rec.id], { title: 'x', video: rec.id }), 'now'); assert.match(said.now, /recording and your list are kept/); assert.ok(db.video(rec.id) && fs.existsSync(path.join(rec.folder, 'recording.mp4')));
  const kept = await quit(start('Making a video', ['asked', rec.id], { title: 'x', video: rec.id }), 'save'); assert.equal(kept.kind, 'recording');
  const done = row('draft', { files: ['video.mp4'] }); await quit(start('Making Shorts', ['shorts', done.id], { title: 'x', video: done.id }), 'now'); assert.equal(db.video(done.id).status, 'draft');
});
test('an upload is kept with its place, and is offered again', async () => {
  const v = row('uploading', { files: ['video.mp4'] }); db.update(v.id, { upload_url: 'https://example.com/s/1' }); const said = await quit(start('Uploading', ['upload', v.id], { title: v.title, video: v.id }), 'save'); assert.match(said.save, /can't end up on your channel twice/); assert.deepEqual(unfinished({ db }), { title: v.title, kind: 'upload', video: v.id }); assert.equal(db.video(v.id).upload_url, 'https://example.com/s/1');
  db.update(v.id, { status: 'uploaded' }); assert.equal(unfinished({ db }), null, 'it is up by now');
});
test('a paid face is never paid twice', async () => { const said = await quit(start('Making a video', ['spend', 'x', '1'], { title: 'x' }), 'save'); assert.match(said.save, /isn't charged twice/); assert.equal(unfinished({ db }), null); });
test('a video that was stopped halfway goes on with the same words', async () => {
  paths.scripts = path.join(temp, 'scripts'); fs.mkdirSync(paths.scripts, { recursive: true }); fs.writeFileSync(path.join(paths.scripts, 'quit-locks.md'), SMALL); let lines = 0; const stopAt = async () => { lines += 1; if (lines === 2) throw Object.assign(new Error('killed'), { killed: true }); return tone('two words'); };
  const dbx = new Database(':memory:'); await assert.rejects(makeVideo({ db: dbx, scriptFile: path.join(paths.scripts, 'quit-locks.md'), theme: 'circuit', format: 'short', speakWith: stopAt })); const v = dbx.videos()[0]; await assert.rejects(goOnWith({ db: dbx, id: v.id, speakWith: tone }), /nothing to go on with/, 'an error is not a stop');
  const plan = path.join(v.folder, 'plan-now.json'); assert.ok(!fs.existsSync(plan)); fs.writeFileSync(path.join(paths.scripts, 'quit-locks.md'), SMALL.replace('slows a thief', 'stops a bear'));
  let caught = null; await assert.rejects(makeVideo({ db: dbx, scriptFile: path.join(paths.scripts, 'quit-locks.md'), theme: 'circuit', format: 'short', speakWith: async () => { const now = dbx.videos().find((x) => x.status === 'making'); caught ??= { id: now.id, plan: fs.readFileSync(path.join(now.folder, 'plan-now.json')) }; throw new Error('killed'); } }));
  const w = dbx.video(caught.id); fs.writeFileSync(path.join(w.folder, 'plan-now.json'), caught.plan); dbx.update(w.id, { status: 'making', details: { ...w.details, pid: 999999 } }); clearStale(dbx); fs.rmSync(path.join(paths.scripts, 'quit-locks.md'));
  const said = []; await goOnWith({ db: dbx, id: w.id, speakWith: async (t) => { said.push(t); return tone(t); } }); assert.equal(dbx.video(w.id).status, 'draft'); assert.match(said.join(' '), /stops a bear/); assert.ok(fs.existsSync(path.join(w.folder, 'video.mp4')) && !fs.existsSync(path.join(w.folder, 'plan-now.json')));
});
test('over the page: it asks, ends for real, and says what waits', async () => {
  const jobs = slow(); let ended = 0; const s = http.createServer(); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); const { port } = s.address(); const token = 'k'.repeat(43); s.on('request', createApp({ db, jobs, token, port, quit: () => { ended += 1; } }));
  const api = async (p, body) => { const r = await fetch(`http://localhost:${port}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ...await r.json() }; };
  try {
    assert.equal((await api('/quit')).doing, null); jobs.start('Making a video', ['make', '--topic=a'], { title: 'A', writing: true }); assert.equal((await api('/quit')).doing.kind, 'video'); assert.equal((await api('/quit', { how: 'idle' })).status, 409, 'something started in between'); assert.equal(ended, 0);
    saveSettings({ trendDaily: true, trendAutoDraft: true }); const r = await api('/quit', { how: 'save' }); assert.equal(r.kept, true); assert.match(r.notes.join(' '), /daily draft need the bot open/); await new Promise((x) => { setTimeout(x, 600); }); assert.equal(ended, 1); assert.equal((await api('/state')).unfinished.title, 'A');
    assert.equal((await api('/unfinished', { go: true })).status, 202); assert.deepEqual(jobs.args, ['make', '--topic=a']); jobs.stop(); assert.equal((await api('/state')).unfinished, null); assert.equal((await api('/quit', { how: 'maybe' })).status, 400);
  } finally { s.closeAllConnections(); s.close(); saveSettings({ trendDaily: false, trendAutoDraft: false }); }
});
test('what goes on without the bot is said right', () => { const v = row('uploaded'); db.update(v.id, { approval: { publishAt: new Date(Date.now() + 864e5).toISOString() } }); assert.match(afterwards({ db }).join(' '), /goes? public by itself, also with the bot and this PC off/); });
test('a window of its own where Chrome or Edge is there, and the browser where not', () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\a b\\AppData\\Local' }; const ran = []; const startWith = (program, args) => { ran.push([program, args]); return true; }; const root = path.join(temp, 'win'); fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  assert.ok(appBrowsers(env).some((p) => /chrome\.exe$/.test(p)) && appBrowsers(env).some((p) => /msedge\.exe$/.test(p))); const go = (there) => openPage('http://localhost:3456', { root, platform: 'win32', env, there, start: startWith });
  go((p) => /msedge/.test(p)); assert.match(ran.at(-1)[0], /msedge\.exe$/); assert.ok(ran.at(-1)[1].includes('--app=http://localhost:3456')); go(() => true); assert.match(ran.at(-1)[0], /chrome\.exe$/); go(() => false); assert.doesNotMatch(ran.at(-1)[0], /chrome|msedge/); assert.ok(!ran.at(-1)[1].join(' ').includes('--app'));
});
test('the black window: small from the icon, big when something needs you, and closed by Quit', () => {
  const bat = fs.readFileSync(path.join(paths.root, 'EZSetup.bat'), 'utf8'); assert.ok(bat.includes('\r\n')); assert.match(bat, /errorlevel 4 if not errorlevel 5 exit \/b 0/); assert.match(bat, /:stopped[\s\S]*if defined ICON goto show/); assert.ok(bat.indexOf('errorlevel 4 if not') < bat.indexOf('update-files.mjs failed'));
});
