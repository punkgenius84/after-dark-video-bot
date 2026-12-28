import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SMALL } from './helpers.js';
import { parseScript, validateScript, formatScript, sentences } from '../utils/script-file.js';

test('a script survives being read, written and read again', () => {
  const once = validateScript(parseScript(SMALL)); const twice = validateScript(parseScript(formatScript(once)));
  assert.deepEqual(twice, once); assert.equal(once.scenes[1].items[1], 'Lock the back door');
});
test('a blank left in a script stops it, instead of being read aloud', () => {
  assert.throws(() => parseScript(`${SMALL}\n[placeholder]\n`), /not a scene kind/);
  assert.throws(() => validateScript(parseScript(SMALL.replace('A second lock', 'Example 1: [Specific case study]'))), /blank to fill in/);
});
test('problems are named with the scene they are in', () => {
  assert.throws(() => validateScript(parseScript(SMALL.replace('Fit a deadbolt first. Then lock the back door too.', ''))), /scene 2 .*no spoken text/);
  assert.throws(() => validateScript(parseScript(SMALL.replace('Two locks beat one', 'x'.repeat(101)))), /YouTube allows 100/);
});
test('sentences split where a person would stop', () => {
  assert.deepEqual(sentences('Dr. Smith lost $17.4 million. The U.S. bank said "no." Then what? Nothing'), ['Dr. Smith lost $17.4 million.', 'The U.S. bank said "no."', 'Then what?', 'Nothing']);
});
test('a mistake, a risk and a tip get their own sign, and it survives saving', () => {
  const text = 'title: T\ndescription: d\ntags: a\n\n## H\n[points]\n- (x) Bad idea\n- (!) Careful\n- (ok) Good\n- Plain (x) fact\nSaid.'; const s = parseScript(text).scenes[0]; assert.deepEqual(s.items, ['Bad idea', 'Careful', 'Good', 'Plain (x) fact']); assert.deepEqual(s.marks, ['bad', 'risk', 'ok', '']); assert.deepEqual(parseScript(formatScript(parseScript(text))).scenes[0].marks, s.marks); assert.match(formatScript(parseScript(text)), /- \(x\) Bad idea\n- \(!\) Careful\n- \(ok\) Good\n- Plain/);
});
