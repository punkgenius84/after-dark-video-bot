import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { extraFile, PublishingSchedulingAgent } from '../agents/publishing-scheduling-agent.js';
import { goodNews, plain } from '../utils/youtube-says.js';

const YES = { madeForKids: false, paidPromotion: false, realisticAi: false };
const REFUSED = 'The authenticated user doesn&#39;t have permissions to upload and set custom video thumbnails.';
const says = (status, reason, message) => Object.assign(new Error(message), { response: { status, data: { error: { message, errors: [{ reason }] } } } });
const taken = async (r) => { const parts = []; for await (const c of r.media.body) parts.push(c); return Buffer.concat(parts).toString(); };

// YouTube, as far as this needs it: one upload address, and thumbnails and captions that can refuse.
function setup(db = new Database(':memory:')) {
  const v = db.createVideo({ title: 'Test', writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true }); for (const f of ['video.mp4', 'thumbnail.jpg', 'captions.srt']) fs.writeFileSync(path.join(v.folder, f), f);
  fs.writeFileSync(path.join(v.folder, 'youtube.json'), JSON.stringify({ title: 'Test', description: 'd', tags: ['a'], categoryId: '27', language: 'en' })); db.update(v.id, { status: 'draft', facts: { needsReview: false, figures: [], warnings: [], unreadSources: [] } });
  const seen = { uploads: 0, thumbnail: [], captions: [] }; const refuse = { thumbnail: null, captions: null }; const take = (step, id) => async (r) => { const sent = await taken(r); if (refuse[step]) throw refuse[step]; seen[step].push([id(r), sent]); };
  const youtube = { thumbnails: { set: take('thumbnail', (r) => r.videoId) }, captions: { insert: take('captions', (r) => r.requestBody.snippet.videoId) } };
  const fetchImpl = async (url, o) => { if (o.method === 'POST') { seen.uploads += 1; return new Response('', { headers: { location: 'http://upload.test/1' } }); } return Response.json({ id: 'abc123', status: { privacyStatus: 'private' } }); };
  return { db, id: v.id, folder: v.folder, seen, refuse, agent: new PublishingSchedulingAgent({ db, youtube, fetchImpl, uploadUrl: 'http://upload.test/', pause: async () => {}, auth: { getAccessToken: async () => ({ token: 'T' }) } }) };
}

test('a refused thumbnail is good news with one step left, and sending it again clears it', async () => {
  const s = setup(); s.refuse.thumbnail = says(403, 'forbidden', REFUSED); await s.agent.approve(s.id, YES); const r = await s.agent.upload(s.id); assert.equal(r.news, 'Your video is on YouTube. The thumbnail needs one more step.');
  let v = s.db.video(s.id); assert.deepEqual([v.status, v.error, v.missing.map((m) => [m.step, m.why, m.again])], ['uploaded', null, [['thumbnail', 'phone', false]]]); assert.match(v.missing[0].text, /verify your phone/);
  assert.equal((await s.agent.resend(s.id)).sent, false); v = s.db.video(s.id); assert.deepEqual(v.missing.map((m) => [m.why, m.again]), [['phone', true]], 'the notice stays'); assert.equal(v.error, null);
  // The picture changed after the upload. The press is the OK for the one that was shown, and only for that one.
  const old = extraFile(v, 'thumbnail').seen; fs.writeFileSync(path.join(s.folder, 'thumbnail.jpg'), 'a newer picture'); s.refuse.thumbnail = null; await assert.rejects(s.agent.resend(s.id, 'thumbnail', { seen: old }), /changed after this page/); assert.deepEqual(s.seen.thumbnail, []);
  assert.equal((await s.agent.resend(s.id, 'thumbnail', { seen: extraFile(v, 'thumbnail').seen })).sent, true); v = s.db.video(s.id); assert.deepEqual([v.status, v.missing, v.youtube_id], ['uploaded', null, 'abc123']);
  assert.deepEqual(s.seen.thumbnail, [['abc123', 'a newer picture']]); assert.equal(s.seen.uploads, 1, 'the video went up once');
});
test('captions go again only when they are missing, and one step doesn\'t clear the other', async () => {
  const s = setup(); s.refuse.thumbnail = says(429, 'uploadRateLimitExceeded', 'x'); s.refuse.captions = new Error('socket hang up'); await s.agent.approve(s.id, YES); assert.equal((await s.agent.upload(s.id)).news, 'Your video is on YouTube. The thumbnail and captions need one more step.');
  s.refuse.captions = null; const r = await s.agent.resend(s.id, 'captions'); assert.deepEqual(r.missing.map((m) => [m.step, m.why]), [['thumbnail', 'limit']]); assert.deepEqual(s.seen.captions, [['abc123', 'captions.srt']]); await assert.rejects(s.agent.resend(s.id, 'captions'), /already on YouTube/); assert.equal(s.seen.captions.length, 1);
  s.db.update(s.id, { missing: [{ step: 'captions', why: 'other', text: 'x', at: '' }] }); s.refuse.captions = says(409, 'captionExists', 'x'); assert.equal((await s.agent.resend(s.id, 'captions')).sent, true, 'YouTube says it has them'); assert.equal(s.db.video(s.id).missing, null);
});
test('nothing is sent again for a video that isn\'t up, or was never approved', async () => {
  const s = setup(); await assert.rejects(s.agent.resend(s.id), /isn't on YouTube yet/); await s.agent.approve(s.id, YES); await assert.rejects(s.agent.resend(s.id), /isn't on YouTube yet/); await assert.rejects(s.agent.resend('nope'), /no video/);
  s.db.update(s.id, { status: 'uploaded', youtube_id: 'abc123', approval: null }); await assert.rejects(s.agent.resend(s.id), /never approved/); s.db.update(s.id, { approval: { ...YES } }); await assert.rejects(s.agent.resend(s.id, 'constructor'), /thumbnail or captions/);
  fs.rmSync(path.join(s.folder, 'thumbnail.jpg')); await assert.rejects(s.agent.resend(s.id), /isn't in the video's folder/); assert.deepEqual([s.seen.thumbnail, s.seen.uploads], [[], 0]);
});
test('Google\'s messages become plain text, decoded once', () => {
  assert.equal(plain('doesn&#39;t &quot;work&quot; &amp; &#x27;why&#X27;'), 'doesn\'t "work" & \'why\''); assert.equal(plain('Over your <a href="/quota">quota</a>.<br/>\n Wait'), 'Over your quota. Wait'); assert.equal(plain('&amp;lt;b&amp;gt; 3 &lt; 5 < 6'), '&lt;b&gt; 3 < 5 < 6');
  assert.equal(plain('&#0;&#x202;&#99999999; &#xD800; &#x110000; &bogus;'), '\u0202&#99999999; &#xD800; &#x110000; &bogus;'); assert.equal(plain(undefined), ''); assert.ok(!plain('see x?a=1&amp;key=SECRET123').includes('SECRET123'));
});
test('a video from before this shows its old line as good news, also in an old file', async () => {
  const file = path.join(temp, 'old.db'); const first = new Database(file); const { id } = first.createVideo({ title: 'Old', writtenBy: 'you' }); first.close(); const raw = new DatabaseSync(file); raw.exec('ALTER TABLE videos DROP COLUMN missing'); raw.close();
  const db = new Database(file); db.update(id, { status: 'uploaded', youtube_id: 'abc123', error: `Uploaded, but: Thumbnail (a custom one needs a phone-verified channel): ${REFUSED}; Captions: The &quot;en&quot; track; try later; YouTube set the video to private, not public` }); const v = db.video(id);
  assert.equal(v.error, null); assert.deepEqual(v.missing.map((m) => [m.step, m.why]), [['thumbnail', 'phone'], ['captions', 'other'], ['privacy', 'privacy']]); assert.equal(v.missing[1].text, 'YouTube said: The "en" track; try later'); assert.equal(goodNews(v.missing), 'Your video is on YouTube. The thumbnail, captions and privacy setting need one more step.');
  db.update(id, { status: 'uploading', error: 'The upload stopped: x' }); assert.deepEqual([db.video(id).error, db.video(id).missing], ['The upload stopped: x', null], 'a real error stays one'); db.close();
});
test('the page sends only what it showed, through the same queue, and never as an error', async () => {
  const child = path.join(temp, 'resend.mjs'); const out = path.join(temp, 'resend.json'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2))); setTimeout(() => {}, 300);`);
  const db = new Database(); const jobs = new Jobs([process.execPath, child]); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs, token: 'k'.repeat(43), port }));
  const call = async (url, body, key = 'k'.repeat(43)) => { const r = await fetch(`http://127.0.0.1:${port}${url}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  const s = setup(db); const url = `/api/videos/${s.id}/resend`; const { seen } = extraFile(db.video(s.id), 'thumbnail'); assert.equal((await call(url, { step: 'thumbnail', seen })).status, 409, 'not up yet'); await s.agent.approve(s.id, YES); s.refuse.thumbnail = says(403, 'forbidden', REFUSED); await s.agent.upload(s.id);
  const { json } = await call(`/api/videos/${s.id}`); assert.deepEqual([json.error, json.news, json.seen.thumbnail], [null, 'Your video is on YouTube. The thumbnail needs one more step.', seen]); assert.equal((await call('/api/state')).json.videos.find((v) => v.id === s.id).news, json.news);
  assert.equal((await call(url, { step: 'thumbnail', seen }, 'wrong')).status, 403); assert.equal((await call(url, { step: 'thumbnail' })).status, 400); assert.equal((await call(url, { step: 'thumbnail', seen: 'x' })).status, 409); assert.equal((await call(url, { step: 'captions', seen: json.seen.captions })).status, 409); assert.equal((await call(url, { step: '../x', seen })).status, 400); assert.equal(jobs.current, null);
  const yes = await call(url, { step: 'thumbnail', seen }); assert.deepEqual([yes.status, yes.json.kind, yes.json.video], [202, 'Sending the thumbnail', s.id]); assert.equal((await call(url, { step: 'thumbnail', seen })).status, 409, 'one at a time');
  while (jobs.current) await new Promise((r) => { setTimeout(r, 50); }); assert.equal(jobs.last.error, null); assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), ['resend', s.id, 'thumbnail', `--seen=${seen}`, '--json']); holder.closeAllConnections(); holder.close(); db.close();
});
test('a Short gets its thumbnail once YouTube has processed it, and not before', async () => {
  const run = async (answers) => { const s = setup(); s.db.update(s.id, { details: { format: 'short' } }); let asked = 0; s.agent.youtube.videos = { list: async () => { asked += 1; assert.equal(s.seen.thumbnail.length, 0); const a = answers[Math.min(asked, answers.length) - 1]; if (a === null) throw new Error('no answer'); return { data: { items: [{ processingDetails: { processingStatus: a } }] } }; } }; await s.agent.approve(s.id, YES); const r = await s.agent.upload(s.id); return { ...s, r, asked }; };
  const done = await run(['processing', 'processing', 'succeeded']); assert.deepEqual([done.asked, done.seen.thumbnail.length, done.r.news], [3, 1, null]); const silent = await run([null]); assert.equal(silent.seen.thumbnail.length, 1);
  const slow = await run(['processing']); assert.deepEqual([slow.asked, slow.seen.thumbnail.length, slow.seen.captions.length], [30, 0, 1]); assert.equal(slow.db.video(slow.id).missing[0].why, 'processing'); assert.equal((await slow.agent.resend(slow.id)).sent, true); assert.equal(slow.db.video(slow.id).missing, null);
});
