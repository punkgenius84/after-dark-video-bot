// The How to page may only name buttons and parts that are really on the page.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../utils/config.js';

const at = path.join(paths.root, 'dashboard'); const read = (f) => fs.readFileSync(path.join(at, f), 'utf8');
const how = read('howto.js'); const rest = [...fs.readdirSync(at).filter((f) => /\.(?:js|html)$/.test(f) && f !== 'howto.js').map(read), fs.readFileSync(path.join(paths.root, 'my-scripts/quick-test.md'), 'utf8')].join('\n').replaceAll('\\\'', '\'').replaceAll('&#39;', '\''); const plain = how.replace(/^ *\/\/.*$/gm, '').replaceAll('\\\'', '\'');
test('every button and part it names is on the page, in those words', () => {
  assert.ok(temp); const names = [...plain.matchAll(/\*\*([^*\n]+)\*\*/g)].map((m) => m[1]).filter((n) => !/^\(|name|\$/.test(n)); assert.ok(names.length > 30, String(names.length));
  assert.deepEqual([...new Set(names)].filter((n) => !rest.includes(n)), [], 'these aren\'t on the page');
});
test('every place it points at is there', () => {
  const html = read('index.html') + read('release.js'); for (const [, page, part] of plain.matchAll(/\]\(#([a-z]+)(?:\/([a-z]+))?\)/g)) { assert.ok(html.includes(`id="page-${page}"`), page); if (part && page === 'make') assert.ok(html.includes(`name="from" value="${part}"`), part); else if (part) assert.ok(html.includes(`id="st-${part}"`) || read('release.js').includes(`step('${part}'`) || read('share.js').includes(`id: 'st-${part}'`), part); }
  const ids = [...plain.matchAll(/\{ id: '([a-z]+)'/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length); for (const f of fs.readdirSync(at).filter((x) => /\.(?:js|html)$/.test(x))) for (const [, id] of read(f).matchAll(/#howto\/([a-z]+)/g)) assert.ok(ids.includes(id) || f === 'howto.js', `${f} points at #howto/${id}`);
});
