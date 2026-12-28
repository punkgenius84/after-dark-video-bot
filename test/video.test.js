import { temp, SMALL, tone, pages, open } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { Database } from '../database/db.js';
import { makeVideo } from '../pipeline.js';
import { ffmpeg, probe, verifyVideo } from '../utils/ffmpeg.js';
import { buildTimeline, bulletTimes, captionPieces, chapters, guessSeconds } from '../utils/timeline.js';
import { parseScript } from '../utils/script-file.js';

const file = path.join(temp, 'small.md'); fs.writeFileSync(file, SMALL);
const base = { scriptFile: file, speakWith: tone, fetchImpl: pages({}), readOptions: open };

for (const [format, W, H] of [['wide', 1920, 1080], ['short', 1080, 1920]]) {
  test(`a script becomes a real ${format} video with moving picture and sound`, async () => {
    const db = new Database(); const v = await makeVideo({ ...base, db, format }); db.close();
    assert.equal(v.status, 'draft'); const mp4 = path.join(v.folder, 'video.mp4'); const info = await probe(mp4);
    const picture = info.streams.find((s) => s.codec_type === 'video'); assert.deepEqual([picture.width, picture.height, picture.codec_name, picture.pix_fmt], [W, H, 'h264', 'yuv420p']);
    assert.ok(info.streams.some((s) => s.codec_type === 'audio')); assert.ok(Math.abs(Number(info.format.duration) - v.details.seconds) < 0.1);
    const shot = async (t) => { const png = path.join(temp, `${format}-${t}.png`); await ffmpeg(['-ss', String(t), '-i', mp4, '-frames:v', '1', png]); const im = await loadImage(png); const c = createCanvas(W, H).getContext('2d'); c.drawImage(im, 0, 0); return c.getImageData(0, 0, W, H).data; };
    const [a, b] = [await shot(1.2), await shot(v.details.seconds - 1)]; let changed = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 40) changed += 1;
    assert.ok(changed / (W * H) > 0.02, `only ${changed} pixels changed`);
    const thumb = await loadImage(path.join(v.folder, 'thumbnail.jpg')); assert.deepEqual([thumb.width, thumb.height], format === 'short' ? [1080, 1920] : [1280, 720]); assert.ok(fs.statSync(path.join(v.folder, 'thumbnail.jpg')).size < 2e6);
    assert.match(fs.readFileSync(path.join(v.folder, 'captions.srt'), 'utf8'), /00:00:00,450 --> /); assert.deepEqual(fs.readdirSync(v.folder).filter((f) => /unfinished|narration|frame/.test(f)), []);
  });
}
test('no voice means no video, and the reason is kept', async () => {
  const db = new Database(); await assert.rejects(makeVideo({ ...base, db, speakWith: async () => { throw new Error('the voice broke'); } }), /the voice broke/);
  const v = db.videos()[0]; db.close(); assert.equal(v.status, 'failed'); assert.equal(v.error, 'the voice broke'); assert.ok(!fs.existsSync(path.join(v.folder, 'video.mp4')));
});
test('the final check refuses silent, black and wrong-length files', async () => {
  const make = async (name, picture, sound) => { const f = path.join(temp, name); await ffmpeg(['-f', 'lavfi', '-i', picture, '-f', 'lavfi', '-i', sound, '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]); return f; };
  const want = { width: 320, height: 180, seconds: 4 }; const film = 'testsrc=s=320x180:r=30'; const hum = 'sine=f=300';
  assert.equal((await verifyVideo(await make('ok.mp4', film, hum), want)).videoCodec, 'h264');
  await assert.rejects(verifyVideo(await make('silent.mp4', film, 'anullsrc'), want), /silent/);
  await assert.rejects(verifyVideo(await make('black.mp4', 'color=black:s=320x180:r=30', hum), want), /black/);
  await assert.rejects(verifyVideo(path.join(temp, 'ok.mp4'), { ...want, seconds: 9 }), /length/);
});
test('captions, bullets and chapters follow the voice', async () => {
  const script = parseScript(SMALL); const line = await buildTimeline(script, tone); const pieces = captionPieces(line, 20);
  assert.equal(pieces.flatMap((p) => p.words.map((w) => w.word)).join(' '), script.scenes.map((s) => s.narration).join(' '));
  for (let i = 1; i < pieces.length; i += 1) assert.ok(pieces[i].start >= pieces[i - 1].end - 1e-6);
  const spoken = line.scenes[1].sentences; const times = bulletTimes(['Fit a deadbolt', 'Lock the back door'], spoken); assert.deepEqual(times, spoken.map((s) => s.start));
  assert.deepEqual(chapters(script, line), [], 'YouTube ignores fewer than three');
});
test('text too long for the screen stops the job instead of running off it', async () => {
  const f = path.join(temp, 'long.md'); fs.writeFileSync(f, SMALL.replace('- Fit a deadbolt', `- ${'W'.repeat(100)}`)); const db = new Database(); await assert.rejects(makeVideo({ ...base, scriptFile: f, db }), /doesn't fit on screen/); db.close();
});
test('a script too long for a Short is stopped before anything is spoken or written', async () => {
  const long = SMALL.replace('Then lock the back door too.', `Then lock the back door too. ${'This line is here to make it far too long. '.repeat(75)}`); const f = path.join(temp, 'too-long.md'); fs.writeFileSync(f, long); const db = new Database(); const had = db.videos().length; let spoken = 0; const speakWith = (t) => { spoken += 1; return tone(t); };
  await assert.rejects(makeVideo({ ...base, scriptFile: f, db, format: 'short', speakWith }), /runs about \d:\d\d, and a YouTube Short can be 3 minutes/); assert.equal(spoken, 0); assert.equal(db.videos().length, had);
  await assert.rejects(makeVideo({ ...base, scriptFile: undefined, topic: 'locks', length: 'medium', db, format: 'short' }), /length doesn't fit/); db.close();
  const real = path.join(import.meta.dirname, '..', 'my-scripts', 'sim-swap.md'); const guess = guessSeconds(parseScript(fs.readFileSync(real, 'utf8'))); assert.ok(Math.abs(guess - 84) < 8, `${guess}, and the finished ones ran 80 to 88`);
});
