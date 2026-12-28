// A clip goes in by itself only when it fits the words. Everything else keeps the drawn look.
import { temp, tone, open } from './helpers.js';
import { PEXELS_KEY, PIXABAY_KEY, colorClip, web } from './footage-web.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { footageHome } from '../utils/footage-net.js';
import { Database } from '../database/db.js';
import { makeVideo } from '../pipeline.js';
import { choose, currentPlan, findFootage, fitsWell, footageFor, loadPlan, match, savePlan } from '../utils/footage.js';
import { cutShots, searchWords, subjectOf } from '../utils/footage-words.js';
import { parseScript, readScript } from '../utils/script-file.js';

const file = await colorClip(path.join(temp, 'green.mp4'), { color: '0x20c020' }); const files = { 'green.mp4': file }; const how = (fetchImpl) => ({ fetchImpl, ...open }); const keys = (pexels, pixabay, gemini = '') => { process.env.PEXELS_API_KEY = pexels; process.env.PIXABAY_API_KEY = pixabay; process.env.GEMINI_API_KEY = gemini; };
const fresh = () => { for (const d of ['answers', 'requests.json', 'used.json', 'plans', 'clips', 'thumbs']) fs.rmSync(path.join(footageHome(), d), { recursive: true, force: true }); };
const QUICK = readScript(new URL('../my-scripts/quick-test.md', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1')); const FRUIT = [[1, 'laboratory microscope cells green', 'green.mp4'], [2, 'kiwi fruit green close up', 'green.mp4'], [3, 'sea waves beach sound', 'green.mp4']];
const say = (text, heading = 'One thing') => parseScript(`title: A quick test\ndescription: x\ntags: test\n## ${heading}\n[title]\n${text}\n`); const ask = (s) => searchWords(cutShots(s), s);

test('the quick test never gets a fruit or a microscope: it keeps the drawn look', async () => {
  assert.ok(!ask(QUICK).flat().some((w) => /laborat|clock|light|sound/.test(w)), String(ask(QUICK)));
  for (const [a, b] of [['', PIXABAY_KEY], [PEXELS_KEY, '']]) { fresh(); keys(a, b); const plan = await findFootage({ script: QUICK, format: 'wide', ...how(web({ files, pexels: FRUIT, pixabay: FRUIT })) }); assert.ok(plan.shots.every((s) => !s.pick)); assert.ok(plan.shots[0].others.length, 'they can still be pressed by hand'); assert.match(plan.notes.join(' '), /keep the drawn look/); }
  fresh(); keys(PEXELS_KEY, ''); const good = await findFootage({ script: QUICK, format: 'wide', ...how(web({ files, pexels: [...FRUIT, [4, 'studio microphone close up', 'green.mp4']] })) }); assert.equal(good.shots[0].pick.key, 'pexels:4');
});

test('a line that names nothing to film asks no site at all', async () => {
  for (const text of ['It works. And it will quickly get better than you ever thought.', 'You never know what comes next. So take a few minutes and think about it.']) assert.deepEqual(ask(say(text)), [[]], text);
  fresh(); keys(PEXELS_KEY, ''); const fetchImpl = web({ files, pexels: FRUIT }); const plan = await findFootage({ script: say('It works. And it will quickly get better than you ever thought.'), format: 'wide', ...how(fetchImpl) }); assert.equal(fetchImpl.calls.length, 0); assert.deepEqual(plan.shots.map((s) => s.pick), [null]);
  assert.ok(ask(say('Your phone rings and it is the bank.')).flat().some((w) => /phone/.test(w)));
});

test('what the whole video is about decides which searches may run', () => {
  const api = parseScript('title: API testing vs GUI testing\ndescription: x\ntags: software\n## Two ways to check\n[title]\nThink of a house. The interface is the front door, and the code is the plumbing.\n## The slow one\n[title]\nA tool clicks the buttons like a person, with real keystrokes. It drains your time.\n## Your pick\n[title]\nThat is the choice, so weigh the tradeoff and the consequence.\n'); const got = ask(api);
  assert.equal(subjectOf(api), 'screens'); assert.ok(!got.flat().some((w) => /house|screwdriver|drill|sink|toolbox|choice|tradeoff/.test(w)), String(got)); assert.ok(got.flat().some((w) => /code|keyboard/.test(w))); assert.deepEqual(got.at(-1), [], 'nothing to film stays drawn');
  const sink = parseScript('title: A new stopper for an old sink\ndescription: x\ntags: bathroom\n## The part\n[title]\nTake the right tool and pull the stopper out.\n'); assert.equal(subjectOf(sink), 'house'); assert.ok(ask(sink).flat().some((w) => /sink|tools|screwdriver/.test(w)));
  const scam = say('They drain your savings with the right tool, and your bank sends a code.', 'A fake call'); assert.equal(subjectOf(scam), null); assert.ok(!ask(scam).flat().some((w) => /sink|drain|tools|screwdriver|programming/.test(w)), String(ask(scam)));
});

test('a clip has to name the thing, or Gemini has to say it shows it', () => {
  const c = (asked, words) => ({ asked, words });
  for (const [asked, words] of [['bank vault door', 'vault, bank, steel'], ['smartphone on desk', 'mobile, hand, app'], ['dollar bills close up', 'money cash'], ['galaxy stars', 'stars galaxies'], ['police lights at night', 'police car']]) assert.ok(fitsWell(c(asked, words)), `${asked}: ${words}`);
  for (const [asked, words] of [['laboratory glassware', 'laboratory cells green'], ['bank vault door', 'red door'], ['courthouse columns', 'columns greece'], ['storm clouds timelapse', 'clouds'], ['', 'anything']]) assert.ok(!fitsWell(c(asked, words)), `${asked}: ${words}`);
  const weak = c('courthouse columns', 'columns building'); assert.ok(fitsWell(weak, { fits: 2 })); assert.ok(!fitsWell(weak, { fits: 1 })); assert.ok(!fitsWell(c('gold bars', 'gold bars'), { fits: 0 })); assert.ok(!fitsWell(c('gold bars', 'kiwi'), { fits: 2 })); assert.equal(match('phone ringing on table', { words: 'telephone ring' }), 1);
});

test('a plan from 2.5.0 loses the clip that never fit, and keeps what you picked', async () => {
  fresh(); keys(PEXELS_KEY, ''); const h = how(web({ files, pexels: FRUIT })); const plan = await findFootage({ script: QUICK, format: 'wide', ...h }); const where = path.join(temp, 'quick.md'); const bad = plan.shots[0].others.find((k) => k === 'pexels:1');
  const old = structuredClone(plan); delete old.strict; old.shots[0].pick = { key: bad }; old.clips[bad].asked = 'laboratory microscope'; savePlan(where, 'wide', old); assert.equal(currentPlan(QUICK, 'wide', loadPlan(where, 'wide')).shots[0].pick, null); assert.equal((await footageFor({ script: QUICK, planFor: where, format: 'wide', ...h })).shots[0].pick, null);
  await choose(plan, 0, { key: bad }, h); savePlan(where, 'wide', plan); assert.equal((await footageFor({ script: QUICK, planFor: where, format: 'wide', ...h })).shots[0].pick.key, bad); keys('', '');
});

test('a whole video with nothing that fits is made with the drawn look', async () => {
  fresh(); keys(PEXELS_KEY, ''); const script = path.join(temp, 'whole.md'); fs.copyFileSync(new URL('../my-scripts/quick-test.md', import.meta.url), script); const db = new Database(); const v = await makeVideo({ db, scriptFile: script, theme: 'ink', footage: 'on', speakWith: tone, fetchImpl: web({ files, pexels: FRUIT }), readOptions: open }); assert.equal(v.status, 'draft'); assert.equal(v.details.footage.have, 0); assert.match(v.details.footage.line, /every scene is drawn/); assert.ok(!/Footage\n/.test(fs.readFileSync(path.join(v.folder, 'paste-into-youtube.txt'), 'utf8'))); db.close(); keys('', '');
});
