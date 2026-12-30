// For people who work on the bot. The tools it tests aren't in the zip, and neither is this.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collect, scan, history } from '../tools/release-lib.mjs';

const write = (root, files) => { for (const [n, t] of Object.entries(files)) { const f = path.join(root, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); } };

test('the release scan finds keys, private words and own files', () => {
  const root = path.join(temp, 'scan'); const key = `AIza${'x1'.repeat(18)}`; write(root, { 'a.js': `const k = "${key}";\n`, 'b.md': 'Write to me at someone@' + 'mail.test\nC:\\Users\\Someone\\x\n', 'c.md': 'Bobby was here', '.env': 'x', 'config/tokens.json': 'x', 'my-scripts/own.md': 'x', 'voice.wav': 'x', 'data/x.txt': 'x', 'docs/ok.md': 'fine, git@github.com is not a person' });
  const { files, problems } = collect(root); assert.deepEqual(problems.map((p) => p.split(':')[0]).sort(), ['.env', 'config/tokens.json', 'my-scripts/own.md', 'voice.wav']); const found = scan(files, ['bobby']); assert.ok(found.some((f) => f.startsWith('a.js:1: a Google key'))); assert.ok(found.some((f) => /^b\.md:1: an e-mail/.test(f))); assert.ok(found.some((f) => /^b\.md:2: a folder/.test(f))); assert.ok(found.some((f) => /^c\.md:1: a private word/.test(f))); assert.ok(!found.some((f) => f.includes(key) || /bobby/i.test(f))); assert.equal(found.length, 4);
});
test('what\'s new comes from CHANGES.md', () => { assert.deepEqual(history('# What changed\n\n## 2.5\nIntro.\n- **One** thing\n  goes on\n- Two\n  - Inside\n\n## 2.4.1\n- Old\n\n## Broken in 1.0\n- no'), [{ version: '2.5.0', points: ['One thing goes on', 'Two', 'Inside'] }, { version: '2.4.1', points: ['Old'] }]); });
test('a release can be signed with one small file, and only the right key and text pass', async () => {
  const { signPaste, signScript, takeSignature } = await import('../tools/sign-here.mjs'); const { checkSigned } = await import('../utils/update.js'); const { spawnSync } = await import('node:child_process'); const dir = path.join(temp, 'sign'); fs.mkdirSync(dir, { recursive: true }); const env = { ...process.env, RELEASE_KEY_FOLDER: path.join(dir, 'key') }; const run = (f) => spawnSync(process.execPath, [f], { env, encoding: 'utf8' });
  const json = Buffer.from(JSON.stringify({ format: 1, version: '9.0.0', bytes: 5, sha256: 'a'.repeat(64), history: [] })); const file = path.join(dir, 'sign-9.0.0.mjs'); fs.writeFileSync(file, signScript('9.0.0', json)); assert.match(run(file).stdout, /no key on this PC/);
  const key = /\n(MCow\S+)\n/.exec(run(path.resolve(import.meta.dirname, '..', 'tools', 'make-key.mjs')).stdout)[1]; const { stdout } = run(file); assert.ok(!stdout.includes('PRIVATE')); const line = /\n([\w+/]{86}==)\n/.exec(stdout)[1];
  const home = path.join(dir, 'home'); fs.mkdirSync(path.join(home, '.video-bot-release'), { recursive: true }); fs.copyFileSync(path.join(dir, 'key', 'signing-key.pem'), path.join(home, '.video-bot-release', 'signing-key.pem')); const code = signPaste(json).slice('node -e "'.length, -1); assert.equal(spawnSync(process.execPath, ['-e', code], { env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8' }).stdout.trim(), line, 'the line to paste gives the same signature');
  assert.equal(takeSignature(` ${line} `, json, [key], checkSigned), `${line}\n`); assert.throws(() => takeSignature(line, Buffer.from(`${json} `), [key], checkSigned), /isn't signed/); assert.throws(() => takeSignature(`${line[0] === 'A' ? 'B' : 'A'}${line.slice(1)}`, json, [key], checkSigned), /isn't signed/);
});
