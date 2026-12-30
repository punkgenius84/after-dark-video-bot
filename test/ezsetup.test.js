// EZSetup.bat can't run here, so this holds on to what matters in it. It was tried by hand with stand-ins
// for winget, PowerShell and Node.js on every way through.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../utils/config.js';

const read = (f) => fs.readFileSync(path.join(paths.root, f), 'latin1'); const bat = read('EZSetup.bat'); const ps = read('utils/get-parts.ps1');
test('both files have Windows line ends and plain letters only', () => { for (const t of [bat, ps]) { assert.ok(!/(^|[^\r])\n/.test(t)); assert.ok(/^[\x00-\x7f]*$/.test(t)); } });
test('without winget it still goes on: its own set-up, then the maker, then the Store', () => {
  const at = ['call :usewinget', 'utils\\get-parts.ps1', 'apps.microsoft.com/detail/9nblggh4nns1', ':notyet', ':usewinget\r\n', 'RegisterByFamilyName'].map((x) => bat.indexOf(x)); assert.ok(at.every((x) => x > 0)); assert.deepEqual([...at].sort((a, b) => a - b), at);
  assert.match(bat, /Programs\\ffmpeg\\bin/); assert.match(ps, /Programs\\ffmpeg\\bin/); assert.match(bat, /LSS 17763/); for (const [, label] of bat.matchAll(/(?:goto |call :)([a-z]+)/g)) assert.ok(new RegExp(`^:${label}\\r?$`, 'm').test(bat), label);
});
test('what it downloads comes from the makers, and is checked before it is opened', () => {
  assert.deepEqual([...new Set([...ps.matchAll(/https:\/\/([^/"']+)/g)].map((m) => m[1]))].sort(), ['nodejs.org', 'www.gyan.dev']); assert.ok(ps.indexOf('Test-Sum $file') < ps.indexOf('msiexec.exe')); assert.ok(ps.indexOf('Get-AuthenticodeSignature') < ps.indexOf('msiexec.exe')); assert.ok(ps.lastIndexOf('Test-Sum $file') < ps.indexOf('ExtractToFile'));
});
