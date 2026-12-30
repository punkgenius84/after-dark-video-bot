// Voice packs come as .tar.bz2. Windows 10's tar can't open those, so the bot opens that part itself.
import './helpers.js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { PACKS, hasPack, installPack } from '../utils/packs.js';
import { unbz2 } from '../utils/unbz2.js';
import { run } from '../utils/ffmpeg.js';
import { paths } from '../utils/config.js';
import { temp } from './helpers.js';

const of = (t) => Buffer.from(t, 'base64'); const open = (data) => { const parts = []; unbz2(data, (p) => parts.push(Buffer.from(p))); return Buffer.concat(parts); };
const PACK = of('QlpoOTFBWSZTWaoYht4AAPf/hcuQEEBAB/+AAGAQAH9v30AAAIAQBAgwAPZbQlSABomTAARhDCYCSUbU1GEA00DQAGgAVUKm9T0p6j0AmQxNPICGmafrhdcOIraAOqBhCaKSBVvlkCM4EAqrmzwFQzESBIh0s3YIJn4SN3373VR5xKyX7TAVwssIM5EFq27GFuG7Rt8/gjChSc6SPKYLAlhFkpB6U4VRcHCfbfoUrXmA+aLkWBTzU0CZBsa6ILwsVNs7Uth7UWIX/vK3S7kLXk5BMgHqKu8GgnpOp1mUL0SV/QzZcOtZ3LyuQgI/AIDsXckU4UJCqGIbeA=='); // three small files in a folder
const RUNS = of('QlpoMTFBWSZTWXmTCUsAAAHBIOAQPAAAgAAIIAAhFEwQgyYir28KYp7JZUN5FfQofF3JFOFCQeZMJSw='); const NOTHING = of('QlpoORdyRThQkAAAAAA='); const TWO = of('QlpoOTFBWSZTWc+6oLQAAAGRAEAAAgGgACGaaDNNDLxdyRThQkM+6oLQQlpoOTFBWSZTWc3cjZoAAACBgAAAhIAgACGYGYRhdyRThQkM3cjZoA==');
const pack = (sha256 = crypto.createHash('sha256').update(PACK).digest('hex')) => { PACKS.madeup = { name: 'made-up voice', folder: 'made-up-voice', url: 'https://example.com/v.tar.bz2', sha256, mb: 0.01, needs: ['model.bin', 'tokens.txt'] }; };
const get = async () => new Response(PACK);
async function inFolder(name, work) { const old = paths.models; paths.models = path.join(temp, name); pack(); try { await work(paths.models); } finally { paths.models = old; delete PACKS.madeup; } }

test('unbz2 opens what bzip2 made: runs of one letter, nothing at all, and two in a row', () => {
  assert.equal(open(RUNS).toString(), `aaabbbb${'c'.repeat(260)}${'d'.repeat(5000)}\n`); assert.equal(open(NOTHING).length, 0); assert.equal(open(TWO).toString(), 'one two'); const tar = open(PACK); assert.equal(tar.length % 512, 0); assert.match(tar.toString('latin1'), /the model, made up/);
});
test('a damaged file is never taken for a good one', () => {
  const good = open(PACK); assert.throws(() => open(Buffer.from('not a bz2 file')), /damaged \(no BZh\)/); for (const n of [5, 20, PACK.length >> 1, PACK.length - 1]) assert.throws(() => open(PACK.subarray(0, n)), /damaged/, `cut off at ${n}`);
  let caught = 0; for (let i = 0; i < PACK.length; i += 1) { const x = Buffer.from(PACK); x[i] ^= 0x10; try { assert.deepEqual(open(x), good, `byte ${i}`); } catch (error) { assert.match(error.message, /damaged/, `byte ${i}`); caught += 1; } } assert.ok(caught > PACK.length * 0.95, 'at most the unused last bits may differ');
});
test('as a program of its own it writes the file, and says no with an exit code', () => {
  const [from, to] = ['in.bz2', 'out.txt'].map((f) => path.join(temp, f)); const go = (data) => { fs.writeFileSync(from, data); return spawnSync(process.execPath, [path.join(paths.root, 'utils', 'unbz2.js'), from, to]).status; }; assert.equal(go(TWO), 0); assert.equal(fs.readFileSync(to, 'utf8'), 'one two'); assert.notEqual(go(TWO.subarray(0, 30)), 0);
});
test('a tar that can\'t open .bz2, like on Windows 10, still gets the voice in', () => inFolder('win10', async (models) => {
  const asked = []; const said = []; const runImpl = async (program, args) => { asked.push(args); if (args[0] === '-xjf') throw new Error('tar: Can\'t launch external program: bzip2 -d'); return run(program, args); };
  await installPack('madeup', { fetchImpl: get, print: (t) => said.push(t), runImpl }); assert.ok(hasPack('madeup')); assert.equal(fs.readFileSync(path.join(models, 'made-up-voice', 'model.bin'), 'utf8'), 'the model, made up\n'); assert.ok(!fs.existsSync(path.join(models, 'made-up-voice', 'extra.txt')), 'only what is used'); assert.deepEqual(fs.readdirSync(models), ['made-up-voice'], 'nothing is left lying around'); assert.equal(asked.length, 3); assert.ok(said.some((t) => /slower way to unpack/.test(t)));
}));
test('a tar that can open it does it alone, as before', () => inFolder('win11', async () => {
  const asked = []; const runImpl = async (program, args) => { asked.push(args[0]); const at = args[3]; for (const n of args.slice(4)) { fs.mkdirSync(path.dirname(path.join(at, n)), { recursive: true }); fs.writeFileSync(path.join(at, n), 'x'); } }; await installPack('madeup', { fetchImpl: get, print: () => {}, runImpl }); assert.deepEqual(asked, ['-xjf']); assert.ok(hasPack('madeup'));
}));
test('when both ways fail nothing half done stays, and a wrong file is never opened', () => inFolder('broken', async (models) => {
  await assert.rejects(installPack('madeup', { fetchImpl: get, print: () => {}, runImpl: async () => { throw new Error('no'); } })); assert.deepEqual(fs.readdirSync(models), []); assert.ok(!hasPack('madeup'));
  let ran = 0; pack('0'.repeat(64)); await assert.rejects(installPack('madeup', { fetchImpl: get, print: () => {}, runImpl: async () => { ran += 1; } }), /didn't open it/); assert.equal(ran, 0); assert.deepEqual(fs.readdirSync(models), []);
}));
test('the icon is one that Windows 10 can draw: plain pictures under 256, and only the big one packed', () => {
  const b = fs.readFileSync(path.join(paths.root, 'dashboard', 'icon.ico')); const sizes = []; for (let i = 0; i < b.readUInt16LE(4); i += 1) { const e = 6 + 16 * i; const w = b[e] || 256; const [size, at] = [b.readUInt32LE(e + 8), b.readUInt32LE(e + 12)]; assert.ok(at + size <= b.length); const png = b.readUInt32BE(at) === 0x89504e47; assert.equal(png, w === 256, `${w}`); if (!png) { assert.equal(b.readInt32LE(at + 4), w); assert.equal(b.readInt32LE(at + 8), w * 2); assert.equal(b.readUInt16LE(at + 14), 32); } sizes.push(w); } assert.deepEqual(sizes, [16, 20, 24, 32, 40, 48, 64, 128, 256]);
});
