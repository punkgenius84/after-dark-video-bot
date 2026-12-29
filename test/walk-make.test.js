// Making, changing, stopping, deleting and quitting, in the order a person does it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nap, skipWalk as skip, walk } from './walk.js';

const LONG = `title: A long one\ndescription: x\ntags: a\n${Array.from({ length: 30 }, (_, i) => `## Part ${i}\nThis is a line that takes a while to say, and it goes on about locks and doors number ${i}.\n`).join('')}`;
test('while a video is made, every button on every page works or says why it is off', { skip }, async (t) => {
  const me = await walk({ settings: { channelName: '@YourChannel', footage: 'off' } }); t.after(me.gone); await me.page('#make/script'); const v = await me.make('locks.md'); fs.writeFileSync(me.at('my-scripts', 'long.md'), LONG); await me.go('#videos'); const start = async () => { await me.pick('long.md'); await me.press('#go'); await me.until(async () => (await me.state()).job, 'the job'); }; await start(); const quiet = []; const wrong = [];
  for (const h of ['#make/topic', '#make/trends', '#week', '#videos', `#video/${v.id}`, '#setup', '#howto', '#channel']) { await me.go(h); await nap(600); assert.ok(me.shown(me.$(`page-${h.slice(1).split('/')[0].replace(/^video$/, 'video')}`) ?? me.d.body), h); for (const [b, said] of me.off()) if (!said) quiet.push(`${h}: ${b}`); }
  for (const h of ['#week', '#videos', `#video/${v.id}`, '#setup']) { if (!(await me.state()).job) { await me.page('#make/script'); await start(); } wrong.push(...(await me.pressAll(h, { but: /^(?:Save|Change it|Approve)$/ })).wrong.map((x) => `${h} ${x}`)); } assert.deepEqual([quiet, wrong, me.errors], [[], [], []]);
});
test('change it, stop it, delete it, and go back and forth', { skip }, async (t) => {
  const me = await walk(); t.after(me.gone); await me.page('#make/script'); const first = await me.make('locks.md'); await me.press('Change it'); await me.until(() => me.see('#changing'), 'Make'); await me.press('Read the words, or change some'); me.type('#change-text', me.$('change-text').value.replace('slows a thief down', 'stops most thieves')); await me.press('#go'); await me.settled(); let all = await me.videos(); assert.deepEqual(all.map((v) => v.status), ['draft', 'draft']); assert.match(fs.readFileSync(me.at('data', 'videos', all[0].id, 'script.md'), 'utf8'), /stops most thieves/); assert.match(fs.readFileSync(me.at('data', 'videos', first.id, 'script.md'), 'utf8'), /slows a thief down/);
  // Halfway into a change, away and back: it is still there, and leaving it leaves nothing behind.
  await me.press('Change it'); await me.until(() => me.see('#changing'), 'Make'); await me.go('#videos'); await me.go('#make/script'); assert.ok(me.see('#changing')); await me.press('Leave it as it is'); assert.equal(me.see('#changing'), undefined); assert.equal(me.$('go').textContent, 'Make this video');
  await me.go('#videos'); await me.press('Delete'); await me.until(async () => (await me.videos()).length === 1, 'one to go'); await me.pick('locks.md'); await me.press('#go'); await me.until(async () => /Drawing/.test((await me.state()).job?.step ?? ''), 'the drawing', 60000); await me.press('Stop and change it'); await me.until(() => me.see('#changing'), 'the change'); assert.equal((await me.state()).job, null);
  // Deleted a moment after it started, when the page hasn't heard its name yet.
  all = await me.videos(); await me.press('#go'); await me.press('Stop and delete it'); await me.until(async () => !(await me.state()).job, 'the stop'); await nap(800); assert.equal((await me.videos()).length, all.length, 'nothing of it stays'); assert.equal(me.errs(), ''); assert.deepEqual(me.errors, []);
});
test('quit in the middle, open it again, and go on', { skip }, async (t) => {
  const me = await walk(); t.after(me.gone); await me.page('#make/script'); await me.pick('locks.md'); await me.press('#go'); await me.until(async () => /Speaking|Drawing/.test((await me.state()).job?.step ?? ''), 'the work', 60000); await me.press('Quit'); await me.press('Keep working'); assert.ok((await me.state()).job); await me.press('Quit'); await me.press('Save and quit'); await me.ended(); assert.equal(me.code, 4, 'its black window closes too');
  await me.up(); await me.page(''); await me.press('Go on with it'); const { videos } = await me.settled(); assert.deepEqual(videos.map((v) => v.status), ['draft']); await me.press('Quit'); await me.ended(); assert.equal(me.code, 4); assert.deepEqual(me.errors, []);
});
