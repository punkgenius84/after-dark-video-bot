// A Short that is cut from a long video keeps the clips its lines had there. Needs the Shorts part.
import { temp, tone, open } from './helpers.js';
import { PEXELS_KEY, colorClip, web } from './footage-web.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Database } from '../database/db.js';
import { makeVideo } from '../pipeline.js';
import { probe } from '../utils/ffmpeg.js';
import { footageFor, loadPlan } from '../utils/footage.js';
import { readScript } from '../utils/script-file.js';

const at = (name) => path.join(temp, name); const agent = new URL('../agents/shorts-agent.js', import.meta.url); const line = (a, b) => `${a} the garden in the early morning, while the ground is still soft and cool. Then ${b} the plants by the old stone wall, one after another, until all of them are done.`;
fs.writeFileSync(at('long.md'), `title: How a garden scam works\ndescription: Plants.\n## Start in spring\n[title]\n${line('Walk through', 'look at')}\n## Dig first\n${line('Dig', 'move')}\n## Water early\n- Fill the can\n- Water the roots\n${line('Water', 'fill the can and water')}\n`);

test('a Short keeps the clips of its lines, and stays careful', async () => {
  process.env.PEXELS_API_KEY = PEXELS_KEY; process.env.GEMINI_API_KEY = ''; const files = { 'red.mp4': await colorClip(at('red.mp4'), { color: '0xd02020' }) }; const fetchImpl = web({ files, pexels: Array.from({ length: 9 }, (_, i) => [i + 1, 'garden ground plants stone wall water can morning', 'red.mp4', { by: `Maker ${i}` }]) });
  const db = new Database(); const long = await makeVideo({ db, scriptFile: at('long.md'), speakWith: tone, fetchImpl, readOptions: open }); const script = path.join(long.folder, 'script.md'); const plan = loadPlan(script, 'wide'); assert.ok(plan.shots.every((s) => s.pick && s.careful));
  const none = async () => { throw new Error('nothing has to be asked'); }; const whole = readScript(script); const cut = { ...whole, title: 'Dig first', scenes: whole.scenes.slice(1) }; const short = await footageFor({ script: cut, cutFrom: { script, format: 'wide' }, keepFor: at('short.md'), format: 'short', ai: false, fetchImpl: none });
  assert.deepEqual(short.shots.map((s) => s.pick.key), plan.shots.filter((s) => s.scene > 0).map((s) => s.pick.key)); assert.ok(short.shots.every((s) => s.careful && s.mode !== 'window')); assert.ok(loadPlan(at('short.md'), 'short'));
  if (fs.existsSync(agent)) {
    const { makeShorts } = await import(agent); const { newPick, readFinished, readPlan, savePlan: keep } = await import('../utils/shorts.js'); const finished = readFinished(long, { format: 'short' }); const pick = newPick(finished, { from: 2, to: 5 }); keep(long, { ...readPlan(long, finished), picks: [pick] }); const [made] = await makeShorts({ db, id: long.id, ids: [pick.id] }); assert.equal(made.status, 'draft'); assert.equal(made.details.footage.have, made.details.footage.wanted); assert.ok(made.details.footage.keys.length); const v = (await probe(path.join(made.folder, 'video.mp4'))).streams[0]; assert.deepEqual([v.width, v.height], [1080, 1920]); assert.match(fs.readFileSync(path.join(made.folder, 'paste-into-youtube.txt'), 'utf8'), /Footage\n/); assert.ok(!fs.existsSync(path.join(made.folder, 'cut')));
  }
  db.close?.();
});
