// Deleting a video takes its folder and its row, and nothing else.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Database } from '../database/db.js';
import { clearDeleted, deleteVideo, folderOf } from '../utils/delete-video.js';
import { plainer } from '../utils/ask/pictures.js';
import { paths } from '../utils/config.js';

const db = new Database(':memory:'); const home = path.join(paths.data, 'videos');
const make = (status = 'draft') => { const v = db.createVideo({ title: 'Two locks', writtenBy: 'you' }); fs.mkdirSync(path.join(v.folder, 'sources'), { recursive: true }); fs.writeFileSync(path.join(v.folder, 'video.mp4'), 'x'); fs.writeFileSync(path.join(v.folder, 'sources', '1.txt'), 'x'); return db.update(v.id, { status, youtube_id: status === 'uploaded' ? `yt${v.id}` : null }); };
test('it takes one video and leaves the others', async () => {
  assert.ok(paths.data.startsWith(temp)); const [a, b, up] = [make(), make('failed'), make('uploaded')]; db.saveStats(up.youtube_id, { views: 1 }); await deleteVideo({ db, id: a.id }); assert.equal(db.video(a.id), null); assert.ok(!fs.existsSync(a.folder)); assert.ok(fs.existsSync(path.join(b.folder, 'video.mp4')) && db.video(b.id));
  await deleteVideo({ db, id: up.id }); assert.deepEqual(db.stats(up.youtube_id), []); await assert.rejects(deleteVideo({ db, id: a.id }), /gone already/); fs.rmSync(b.folder, { recursive: true }); await deleteVideo({ db, id: b.id }); assert.equal(db.video(b.id), null, 'one without its files can go too'); assert.deepEqual(fs.readdirSync(home), []);
});
test('one that is being worked on stays', async () => {
  const making = make('making'); await assert.rejects(deleteVideo({ db, id: making.id }), /working on that video/); const v = make('approved'); const busy = (jobs) => assert.rejects(deleteVideo({ db, id: v.id, jobs }), /working on that video/); await busy({ current: { video: v.id } }); await busy({ current: {}, args: ['shorts', v.id] }); fs.writeFileSync(path.join(v.folder, 'uploading.lock'), String(process.pid)); await assert.rejects(deleteVideo({ db, id: v.id }), /on its way to YouTube/);
  assert.ok(fs.existsSync(path.join(v.folder, 'video.mp4')) && db.video(v.id)); fs.rmSync(path.join(v.folder, 'uploading.lock')); await deleteVideo({ db, id: v.id, jobs: { current: { video: 'another' }, args: ['make'] } }); assert.equal(db.video(v.id), null);
});
test('nothing outside data/videos is ever deleted', async () => {
  const mine = path.join(temp, 'mine'); fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'keep.txt'), 'x'); const v = make(); db.db.prepare('UPDATE videos SET folder = ? WHERE id = ?').run(mine, v.id); fs.rmSync(path.join(home, v.id), { recursive: true }); fs.symlinkSync(mine, path.join(home, v.id), 'junction'); assert.equal(folderOf(db.video(v.id)), null); await deleteVideo({ db, id: v.id }); assert.ok(fs.existsSync(path.join(mine, 'keep.txt')));
  for (const id of ['..', '../mine', '', '.', 'a/b', '/etc']) assert.equal(folderOf({ id }), null, id); fs.mkdirSync(path.join(home, 'old.deleting')); clearDeleted(); assert.ok(!fs.existsSync(path.join(home, 'old.deleting')));
});
test('words for a clip get plainer, and never empty', () => { assert.deepEqual(plainer('old phone ringing'), ['old phone', 'phone']); assert.deepEqual(plainer('a wedding ring'), ['wedding ring']); assert.deepEqual(plainer('phone'), []); assert.deepEqual(plainer('running'), []); });
// "Change it" once sent a flag that already meant something else, and nothing could be made again.
test('the command knows every flag that a change sends, and no flag has two meanings', () => {
  const source = fs.readFileSync(path.join(paths.root, 'cli.js'), 'utf8'); const names = [...source.matchAll(/(?<=[{ ])'?([a-z][\w-]*)'?: \{ type: '/g)].map((m) => m[1]); assert.ok(names.length > 40); assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  const page = fs.readFileSync(path.join(paths.root, 'index.js'), 'utf8'); for (const [, flag] of page.matchAll(/`--([a-z-]+)=/g)) assert.ok(names.includes(flag), flag); const r = spawnSync(process.execPath, [path.join(paths.root, 'cli.js'), 'make', '--remake=x', '--script=/not/there.md', '--json'], { encoding: 'utf8' }); assert.doesNotMatch(`${r.stdout}${r.stderr}`, /does not take an argument|Unknown option/); assert.match(`${r.stdout}${r.stderr}`, /there\.md|no_voice/); // on a PC without a voice it stops one step earlier
});
