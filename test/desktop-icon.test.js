// The icon on the Desktop, and the question EZSetup.bat asks before it starts anything.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { iconAtStart, putIcon } from '../utils/desktop-icon.js';
import { homeMark, isRunning, portOf } from '../utils/running.mjs';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { paths } from '../utils/config.js';
import { dressed } from '../utils/skins.js';

test('it is made once, stays gone when deleted, and follows a moved folder', async () => {
  const asked = []; const start = async (program, args, { env }) => { asked.push({ program, args, env }); }; const root = path.join(temp, 'My \'bot\' & $co'); fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'EZSetup.bat'), ''); const win = { platform: 'win32', root, start };
  assert.equal(await iconAtStart(win), true); assert.equal(await iconAtStart(win), false, 'not again'); assert.equal(asked.length, 1); const [a] = asked; assert.equal(a.program, 'powershell.exe'); assert.equal(a.env.YTA_TARGET, path.join(root, 'EZSetup.bat')); assert.ok(!a.args.join(' ').includes('$co'), 'the folder is never part of the command'); assert.equal(a.env.YTA_ONLY_FIX, '');
  await putIcon(win); assert.equal(asked.length, 2, 'the button always makes it'); const moved = path.join(temp, 'moved'); fs.renameSync(root, moved); assert.equal(await iconAtStart({ ...win, root: moved }), true); assert.equal(asked[2].env.YTA_ONLY_FIX, '1', 'only one that is still there'); assert.equal(asked[2].env.YTA_NEW_MENU, ''); fs.writeFileSync(path.join(paths.data, 'desktop-icon.json'), JSON.stringify({ made: true, root: moved })); assert.equal(await iconAtStart({ ...win, root: moved }), true, 'one from before 2.7'); assert.equal(asked[3].env.YTA_NEW_MENU, '1'); assert.equal(await iconAtStart({ ...win, root: moved }), false);
  await assert.rejects(putIcon({ ...win }), /isn't in the bot's folder/); await assert.rejects(putIcon({ platform: 'linux' }), /for Windows/); assert.ok(fs.existsSync(path.join(paths.root, 'dashboard', 'icon.ico')));
});
test('a new picture reaches the icons that are there, once, under a name Windows hasn\'t seen', async () => {
  const asked = []; const start = async (program, args, { env }) => { asked.push(env); }; const root = path.join(temp, 'pictures'); fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'EZSetup.bat'), ''); const win = { platform: 'win32', root, start }; const note = path.join(paths.data, 'desktop-icon.json');
  fs.writeFileSync(note, JSON.stringify({ made: true, menu: true, root })); assert.equal(await iconAtStart(win), true, 'one from 2.7.0'); assert.deepEqual([asked[0].YTA_ONLY_FIX, asked[0].YTA_NEW_MENU], ['1', ''], 'a deleted one stays gone'); assert.match(path.basename(asked[0].YTA_ICON), /^icon-[0-9a-f]{10}\.ico$/); assert.equal(path.dirname(asked[0].YTA_ICON), paths.data, 'with your files, so it stays when you go back'); assert.ok(fs.readFileSync(asked[0].YTA_ICON).equals(fs.readFileSync(path.join(paths.root, 'dashboard', 'icon.ico')))); assert.equal(await iconAtStart(win), false, 'once'); assert.equal(asked.length, 1);
  fs.writeFileSync(note, JSON.stringify({ made: true, menu: true, root, icon: 'older' })); const no = { ...win, start: async () => { throw new Error('blocked'); } }; for (let i = 0; i < 4; i += 1) assert.equal(await iconAtStart(no), false); assert.equal(await iconAtStart(win), false, 'three tries, then it stays as it is');
  assert.match(dressed('<link href="/favicon.ico?v={{ICON}}">'), /\?v=[0-9a-f]{10}"/); for (const f of ['index.html']) assert.match(fs.readFileSync(path.join(paths.root, 'dashboard', f), 'utf8'), /favicon\.ico\?v=\{\{ICON\}\}/);
});
test('when Windows says no, it tries three starts and then lets it be', async () => {
  fs.rmSync(path.join(paths.data, 'desktop-icon.json'), { force: true }); let n = 0; const start = async () => { n += 1; throw new Error('blocked'); }; for (let i = 0; i < 5; i += 1) assert.equal(await iconAtStart({ platform: 'win32', start }), false); assert.equal(n, 3); await assert.rejects(putIcon({ platform: 'win32', start }), /by hand: right-click EZSetup\.bat/);
});
test('it knows its own bot from another one on the same port', async () => {
  const db = new Database(':memory:'); const s = http.createServer(); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); const { port } = s.address(); s.on('request', createApp({ db, jobs: new Jobs(), token: 'k'.repeat(43), port })); assert.equal(await isRunning(paths.root, { port }), port); assert.equal(await isRunning(path.join(temp, 'another'), { port }), 0); s.close(); s.closeAllConnections(); db.close();
  assert.equal(await isRunning(paths.root, { port }), 0); assert.notEqual(homeMark('/a'), homeMark('/b')); const env = path.join(temp, 'env'); fs.mkdirSync(env); assert.equal(portOf(env), 3456); fs.writeFileSync(path.join(env, '.env'), 'X=1\nPORT=4001\n'); assert.equal(portOf(env), 4001);
  assert.equal(spawnSync(process.execPath, [path.join(paths.root, 'utils', 'running.mjs')], { env: { ...process.env, PORT: String(port) } }).status, 1); const bat = fs.readFileSync(path.join(paths.root, 'EZSetup.bat'), 'utf8'); assert.ok(bat.indexOf('running.mjs') < bat.indexOf('update-files.mjs start'), 'asked before an update can go in'); assert.ok(!/[^\r]\n/.test(bat));
});
