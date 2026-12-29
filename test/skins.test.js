import './helpers.js'; import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import express from 'express'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { skinApi, skinFiles, dressed, realSkin, FIRST_SKIN } from '../utils/skins.js'; import { loadSettings, saveSettings, paths } from '../utils/config.js';
const dir = path.join(paths.root, 'dashboard', 'skins'); const list = JSON.parse(fs.readFileSync(path.join(dir, 'skins.json'), 'utf8')); const css = fs.readFileSync(path.join(dir, 'all.css'), 'utf8');
async function serve(work) {
  const app = express(); app.use(express.json()); app.use('/skins', skinFiles()); app.use('/api/skins', skinApi()); app.use((e, req, res, next) => { res.status(e.code === 'not_found' ? 404 : 400).json({ error: e.message }); }); // eslint-disable-line no-unused-vars
  const s = http.createServer(app); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); try { await work(`http://127.0.0.1:${s.address().port}`); } finally { s.closeAllConnections(); s.close(); }
}
test('sixteen kinds, five skins each, and every one has its colors', () => {
  assert.equal(list.categories.length, 16); for (const c of list.categories) assert.equal(c.skins.length, 5, c.id); for (const f of ['dashboard/index.html', 'README.md', 'GUIDE.md']) assert.match(fs.readFileSync(path.join(paths.root, f), 'utf8'), /\b80 (?:to pick|skins|of the)/, f); const ids = list.categories.flatMap((c) => c.skins.map((s) => s.id)); assert.equal(new Set(ids).size, 80); assert.equal(new Set(list.categories.flatMap((c) => c.skins.map((s) => s.name))).size, 80);
  for (const id of ids) assert.match(css, new RegExp(`\\[data-skin=${id}\\] \\{ --base:`), id); for (const c of list.categories) assert.ok(css.includes(`[data-cat=${c.id}]`), c.id);
});
test('the page gets the saved skin, and Tech when there is none or a wrong one', () => {
  assert.equal(FIRST_SKIN, 'tech-1'); const page = '<html data-cat="{{CAT}}" data-skin="{{SKIN}}">'; assert.equal(dressed(page, undefined), '<html data-cat="tech" data-skin="tech-1">'); assert.equal(dressed(page, 'dark-3'), '<html data-cat="dark" data-skin="dark-3">');
  for (const bad of ['"><script>', 'dark-9', 'constructor', null, 7, {}]) assert.equal(realSkin(bad), 'tech-1');
});
test('a skin is kept, a wrong one is refused, and nothing else changes', () => serve(async (at) => {
  const post = (body) => fetch(`${at}/api/skins`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const before = saveSettings({ endLine: 'Join us' });
  assert.equal((await post({ skin: 'retro-2' })).status, 200); assert.equal(loadSettings().skin, 'retro-2'); assert.equal((await (await fetch(`${at}/api/skins`)).json()).skin, 'retro-2');
  for (const skin of ['retro-6', '', null, ['retro-2'], '__proto__']) assert.equal((await post({ skin })).status, 400); assert.deepEqual({ ...loadSettings(), skin: before.skin }, before);
}));
test('only the skins\' own files are served, and every file the stylesheet names is there', () => serve(async (at) => {
  for (const u of new Set([...css.matchAll(/url\((\/skins\/[^)]+)\)/g)].map((m) => m[1]))) assert.equal((await fetch(at + u)).status, 200, u); assert.ok(!css.includes('data:'), 'the page allows no data: pictures');
  for (const u of ['/skins/skins.json', '/skins/art/..%2Fskins.json', '/skins/fonts/..%2F..%2Fapp.js', '/skins/art/none.svg', '/skins/fonts/LICENSE-sora.txt']) assert.equal((await fetch(at + u)).status, 404, u);
}));
test('the player skins: every word is easy to read on what is under it, and no picture is big', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [path.join(paths.root, 'scripts', 'skins', 'contrast.mjs')]); const lines = stdout.trim().split('\n'); assert.equal(lines.length, 30); for (const l of lines) assert.match(l, / fine$/); let sum = 0;
  for (const f of fs.readdirSync(path.join(dir, 'art')).filter((n) => n.endsWith('.webp'))) { const { size } = fs.statSync(path.join(dir, 'art', f)); assert.ok(size < 9e4, f); sum += size; } assert.ok(sum < 2.6e6, String(sum));
});
