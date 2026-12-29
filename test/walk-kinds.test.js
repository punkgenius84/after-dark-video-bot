// The other four tabs of Make, each to a finished video.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg } from '../utils/ffmpeg.js';
import { hasListener, nap, skipWalk as skip, walk } from './walk.js';

const good = (v) => { assert.equal(v.status, 'draft', v.error); assert.ok(v.seconds > 3); };
test('a topic', { skip }, async (t) => {
  const me = await walk(); t.after(me.gone); await me.page('#make/topic'); await me.press('#go'); assert.match(me.text('#make-error'), /Type what the video is about first/); me.type('#topic', 'A bakery without a scale'); await me.press('Save it for later'); await me.until(() => /A bakery without a scale/.test(me.text('#topics')), 'the saved one'); me.type('#topic', 'A bakery without a scale'); me.type('#sources', 'https://post.example/bread'); await me.press('#go'); const [v] = (await me.settled()).videos; good(v); assert.equal(v.factsLine, '2 of 2 backed'); assert.equal(v.title, 'The bakery that threw out its scale'); assert.deepEqual(me.errors, []);
});
test('Trends', { skip }, async (t) => {
  const me = await walk(); t.after(me.gone); await me.signIn(); await me.go('#make/trends'); await nap(600); await me.press('Look again'); await me.until(() => me.all('.trend').length > 2, 'the list'); await me.press('Pick one and make it'); const s = await me.settled(); assert.equal(s.lastJob.error, null); good(s.videos[0]); assert.deepEqual(me.off().filter(([, said]) => !said), []); assert.deepEqual(me.errors, []);
});
test('a voice over a video of yours', { skip }, async (t) => {
  const me = await walk(); t.after(me.gone); const clip = path.join(me.home, 'clip.mp4'); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-f', 'lavfi', '-i', 'sine=300:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-y', clip]); await me.page('#make/over'); await nap(500); assert.ok(me.$('go').disabled); assert.match(me.text('#shape-hint'), /Add the video/); me.give('#own input[type=file]', 'my clip.mp4', fs.readFileSync(clip), 'video/mp4'); await me.until(() => me.see('#over-words'), 'the words'); await me.until(() => /my clip/.test(me.text('#own')), 'the clip'); me.type('#over-words', 'This is how a lock works.'); await me.until(() => /Type a title/.test(me.text('#shape-hint')), 'what is missing'); me.type('#over-title', 'A lock at work'); await me.until(() => !me.$('go').disabled, 'the button'); await me.press('#go'); const [v] = (await me.settled()).videos; good(v); assert.deepEqual(me.errors, []);
});
test('a recording with "hey AI" in it', { skip: skip || (!hasListener && 'the files for listening aren\'t here') }, async (t) => {
  const me = await walk({ settings: { channelName: '@YourChannel', footage: 'off', format: 'short' } }); t.after(me.gone); const { speak } = await import('../utils/tts.js'); const { writeWav } = await import('../utils/wav.js'); const { DEFAULT_SETTINGS } = await import('../utils/config.js'); const wav = path.join(me.home, 'talk.wav'); writeWav(wav, await speak('Somebody calls you out of nowhere tonight. Hey AI, show the number five million big. They say they found your money. Hang up and call the police.', { engine: 'kokoro', settings: DEFAULT_SETTINGS, cacheDir: path.join(me.home, 'said') }), 24000);
  await me.page('#make/talk'); await nap(500); me.give('#by-talk input[type=file]', 'my talk.wav', fs.readFileSync(wav), 'audio/wav'); await me.until(() => /Your voice/.test(me.text('#by-talk')), 'the file'); await me.press('Go through my recording'); await me.settled(); await me.until(() => me.see('Make the video'), 'the list'); assert.match(me.text('#detail'), /You said: "Hey,? AI.*(?:five|5) million/); await me.press('Make the video'); const [v] = (await me.settled()).videos; good(v); assert.doesNotMatch(fs.readFileSync(me.at('data', 'videos', v.id, 'captions.srt'), 'utf8'), /\bhey\b|five million/i); assert.deepEqual(me.errors, []);
});
