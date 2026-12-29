// What comes in from a camera or a microphone: its sound survives, and silence is found out at once.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../utils/config.js';
import { ffmpeg } from '../utils/ffmpeg.js';
import { aboutRecording, bringIn, loudest, mustHear } from '../utils/ask/record.js';

const home = path.join(paths.data, 'mic-test'); fs.mkdirSync(home, { recursive: true });
// Shaped like what a browser hands over: a live WebM with Opus, or an MP4 in pieces with AAC.
async function camera(name, sound, webm = true) { const file = path.join(home, name); await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=5', '-f', 'lavfi', '-i', sound, ...(webm ? ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '1M', '-c:a', 'libopus', '-f', 'webm', '-live', '1'] : ['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4']), '-t', '5', file]); return file; }
const tone = (volume) => `sine=f=220:r=48000:d=5,volume=${volume}`;

test('a camera recording keeps its sound, loud or quiet, as WebM and as MP4', async () => {
  for (const webm of [true, false]) for (const volume of [4, 0.1]) { const got = await bringIn(await camera(`a-${webm}-${volume}`, tone(volume), webm), fs.mkdtempSync(path.join(home, 'v-'))); assert.equal(got.video, true); assert.ok(Math.abs(got.seconds - 5) < 0.2, `${got.seconds}`); assert.ok(got.samples.some((v) => Math.abs(v) > 9000), `${webm} ${volume}`); }
});
test('a silent one is turned away when it arrives, before anybody waits for it', async () => {
  const file = await camera('silent.webm', 'anullsrc=r=48000:cl=mono'); const { kind } = await aboutRecording(file); assert.ok(await loudest(file, kind) < -80); await assert.rejects(mustHear(file, kind), /no sound in it/); await assert.rejects(bringIn(file, fs.mkdtempSync(path.join(home, 'v-'))), /no sound in it/);
  const quiet = await camera('quiet.webm', tone(0.1)); await mustHear(quiet, 'webm');
});
test('a microphone that sends its sound twice, once upside down, is still heard', async () => {
  const file = await camera('twice.webm', 'aevalsrc=0.3*sin(2*PI*220*t)|-0.3*sin(2*PI*220*t):s=48000:d=5'); const got = await bringIn(file, fs.mkdtempSync(path.join(home, 'v-'))); assert.ok(got.samples.some((v) => Math.abs(v) > 5000));
});
