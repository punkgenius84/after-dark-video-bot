// How fast the voice talks, learned from a finished video, and scenes that would stand still.
import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepPace, paceOf, stillScenes } from '../utils/pace.js';
import { cutShots } from '../utils/footage-words.js';
import { parseScript } from '../utils/script-file.js';

const mine = { voiceEngine: 'mine' }; const free = { voiceEngine: 'kokoro', speed: 1 }; const spoken = (each, words = 100) => { const sentences = []; for (let at = 0, i = 0; i < words; i += 10) { sentences.push({ text: 'one two three four five six seven eight nine ten', start: at, end: at + each * 10 }); at += each * 10 + 0.3; } return { scenes: [{ sentences }] }; };
test('a slow voice gets shorter shots the next time', () => {
  assert.ok(temp); assert.equal(paceOf(free), 0.3); assert.equal(paceOf({ ...free, speed: 1.5 }).toFixed(2), '0.20'); assert.equal(paceOf(mine), 0.42); assert.equal(keepPace(spoken(0.61), mine), 0.6); assert.equal(paceOf(mine), 0.6); assert.equal(paceOf(free), 0.3, 'each voice has its own'); assert.equal(keepPace(spoken(0.5, 20), mine), null, 'too little to tell'); assert.equal(keepPace(spoken(3), mine), null); assert.equal(paceOf(mine), 0.6);
  const s = parseScript(`title: T\ndescription: x\ntags: t\n## A lock\n[points]\n- One\n- Two\n${'The thief tries the front door before anything else. '.repeat(6)}\n`); const fast = cutShots(s, { each: 0.3 }); const slow = cutShots(s, { each: 0.6 }); assert.ok(slow.length > fast.length, `${fast.length} and ${slow.length}`); assert.ok(slow.every((x) => x.seconds < 10)); assert.equal(slow.map((x) => x.text).join(' '), fast.map((x) => x.text).join(' '));
});
test('the writer hears which scenes would stand still', () => {
  const words = (n) => `${'word '.repeat(n - 1)}end.`; const scene = (more) => ({ heading: 'H', kind: 'statement', items: [], ...more }); assert.match(stillScenes({ scenes: [scene({ narration: words(100) })] }, 0.4)[0], /Scene 1, "H", stays up for about 40 seconds.*two scenes/); assert.match(stillScenes({ scenes: [scene({ narration: words(50) })] }, 0.4)[0], /nothing new on screen for about 20 seconds/); assert.deepEqual(stillScenes({ scenes: [scene({ narration: words(25) }), scene({ kind: 'points', items: ['a', 'b', 'c'], narration: words(55) })] }, 0.4), []); assert.match(stillScenes({ scenes: [scene({ kind: 'points', items: ['a'], narration: words(60) })] }, 0.45)[0], /Scene 1.*(?:list|two scenes)/);
});
