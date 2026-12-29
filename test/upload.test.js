import { temp } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { Database } from '../database/db.js';
import { PublishingSchedulingAgent } from '../agents/publishing-scheduling-agent.js';
import { AnalyticsOptimizationAgent } from '../agents/analytics-optimization-agent.js';

const YES = { madeForKids: false, paidPromotion: false, realisticAi: false };
const movie = crypto.randomBytes(20 * 1024 * 1024 + 123);

// A stand-in for Google's upload server that follows the documented protocol.
async function google({ dropAfter = Infinity, refuse = null } = {}) {
  const state = { sessions: 0, body: null, got: Buffer.alloc(0), puts: 0, dropAfter };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c); const data = Buffer.concat(chunks);
    if (req.method === 'POST') { if (refuse) { res.writeHead(refuse, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'The user has exceeded the number of videos they may upload.', errors: [{ reason: 'uploadLimitExceeded' }] } })); return; } state.sessions += 1; state.body = JSON.parse(data); state.size = Number(req.headers['x-upload-content-length']); res.writeHead(200, { location: `http://127.0.0.1:${server.address().port}/session/1` }); res.end(); return; }
    state.puts += 1; if (state.puts > state.dropAfter) { state.dropAfter = Infinity; req.socket.destroy(); return; }
    const range = req.headers['content-range']; if (!range.startsWith('bytes */')) { const start = Number(/bytes (\d+)/.exec(range)[1]); assert.equal(start, state.got.length); state.got = Buffer.concat([state.got, data]); }
    if (state.got.length === state.size) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'abc123', status: { privacyStatus: state.body.status.privacyStatus } })); return; }
    res.writeHead(308, state.got.length ? { range: `bytes=0-${state.got.length - 1}` } : {}); res.end();
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); return { state, url: `http://127.0.0.1:${server.address().port}/upload`, close: () => { server.closeAllConnections(); server.close(); } };
}
function setup(url, facts = { needsReview: false }) {
  const db = new Database(':memory:'); const v = db.createVideo({ title: 'Test', writtenBy: 'you' }); fs.mkdirSync(v.folder, { recursive: true });
  fs.writeFileSync(path.join(v.folder, 'video.mp4'), movie); for (const f of ['thumbnail.jpg', 'captions.srt']) fs.writeFileSync(path.join(v.folder, f), f);
  fs.writeFileSync(path.join(v.folder, 'youtube.json'), JSON.stringify({ title: 'Test', description: 'd', tags: ['a'], categoryId: '27', language: 'en' })); db.update(v.id, { status: 'draft', facts });
  const extras = []; const youtube = { thumbnails: { set: async (r) => { extras.push(['thumbnail', r.videoId]); r.media.body.destroy(); } }, captions: { insert: async (r) => { r.media.body.destroy(); throw new Error('caption quota'); } } };
  return { db, id: v.id, folder: v.folder, extras, agent: new PublishingSchedulingAgent({ db, uploadUrl: url, youtube, pause: async () => {}, auth: { getAccessToken: async () => ({ token: 'T' }) } }) };
}

test('the real video file arrives, byte for byte, and private is written out', async () => {
  const g = await google(); const s = setup(g.url); await s.agent.approve(s.id, YES); const r = await s.agent.upload(s.id); g.close();
  assert.ok(g.state.got.equals(movie)); assert.equal(r.youtubeId, 'abc123'); assert.equal(g.state.body.status.privacyStatus, 'private'); assert.equal(g.state.body.status.containsSyntheticMedia, false); assert.deepEqual(g.state.body.paidProductPlacementDetails, { hasPaidProductPlacement: false });
  const v = s.db.video(s.id); assert.equal(v.status, 'uploaded'); assert.deepEqual(s.extras, [['thumbnail', 'abc123']]); assert.equal(v.error, null); assert.deepEqual(v.missing.map((m) => [m.step, m.text]), [['captions', 'YouTube said: caption quota']], 'a failed extra is reported');
  await assert.rejects(s.agent.upload(s.id), /already on YouTube/); assert.equal(g.state.sessions, 1);
});
test('an approval can be taken back until something is sent', async () => {
  const g = await google(); const s = setup(g.url); assert.throws(() => s.agent.takeBack(s.id), /Only an approved video/); await s.agent.approve(s.id, YES); s.agent.takeBack(s.id); const v = s.db.video(s.id); assert.equal(v.status, 'draft'); assert.equal(v.approval, null); await assert.rejects(s.agent.upload(s.id));
  await s.agent.approve(s.id, YES); await s.agent.upload(s.id); g.close(); assert.throws(() => s.agent.takeBack(s.id), /Only an approved video/, 'what is on YouTube stays');
});
test('a dropped connection carries on and never starts a second upload', async () => {
  const g = await google({ dropAfter: 2 }); const s = setup(g.url); await s.agent.approve(s.id, YES); await s.agent.upload(s.id); g.close(); assert.ok(g.state.got.equals(movie)); assert.equal(g.state.sessions, 1);
});
test('after a restart it carries on from the piece Google already has', async () => {
  const g = await google(); const s = setup(g.url); await s.agent.approve(s.id, YES);
  g.state.size = movie.length; g.state.body = { status: { privacyStatus: 'private' } }; g.state.got = Buffer.from(movie.subarray(0, 8 * 1024 * 1024)); s.db.update(s.id, { status: 'uploading', upload_url: g.url.replace('/upload', '/session/1') });
  await s.agent.upload(s.id); g.close(); assert.equal(g.state.sessions, 0); assert.ok(g.state.got.equals(movie));
});
test('nothing uploads without approval, or after the file changed', async () => {
  const g = await google(); const s = setup(g.url); await assert.rejects(s.agent.upload(s.id), /needs your approval/);
  await s.agent.approve(s.id, YES); fs.appendFileSync(path.join(s.folder, 'video.mp4'), 'x'); await assert.rejects(s.agent.upload(s.id), /changed after you approved/); g.close(); assert.equal(g.state.sessions, 0); assert.equal(s.db.video(s.id).status, 'draft');
});
test('the owner\'s statements are asked for, never assumed', async () => {
  const s = setup('x', { needsReview: true }); await assert.rejects(s.agent.approve(s.id, {}), /made for kids/); await assert.rejects(s.agent.approve(s.id, { ...YES, realisticAi: undefined }), /realistic AI/); await assert.rejects(s.agent.approve(s.id, YES), /fact check left open/); assert.equal((await s.agent.approve(s.id, { ...YES, factsReviewed: true })).status, 'approved');
});
test('a publish time goes up private with the time on it', async () => {
  const s = setup('x'); const at = new Date(Date.now() + 86400000); await assert.rejects(s.agent.approve(s.id, { ...YES, publishAt: at }), /choose public/); await assert.rejects(s.agent.approve(s.id, { ...YES, privacy: 'public', publishAt: new Date(0) }), /15 minutes/);
  const v = await s.agent.approve(s.id, { ...YES, privacy: 'public', publishAt: at }); assert.deepEqual(s.agent.request(v).status, { privacyStatus: 'private', publishAt: at.toISOString(), selfDeclaredMadeForKids: false, containsSyntheticMedia: false });
});
test('YouTube\'s refusal is passed on and the video stays approved', async () => { const g = await google({ refuse: 400 }); const s = setup(g.url); await s.agent.approve(s.id, YES); await assert.rejects(s.agent.upload(s.id), /uploadLimitExceeded/); g.close(); assert.equal(s.db.video(s.id).status, 'approved'); });

test('numbers that can\'t be read are "not available", never invented', async () => {
  const s = setup('x'); s.db.update(s.id, { status: 'uploaded', youtube_id: 'abc123' }); const down = { videos: { list: async () => { throw new Error('quota'); } } };
  assert.deepEqual(await new AnalyticsOptimizationAgent({ db: s.db, youtube: down }).collect(), { available: false, reason: 'quota', videos: [] });
  const up = { videos: { list: async () => ({ data: { items: [{ id: 'abc123', status: { privacyStatus: 'public' }, statistics: { viewCount: '7' } }] } }) } };
  const [v] = (await new AnalyticsOptimizationAgent({ db: s.db, youtube: up, analytics: { reports: { query: async () => { throw new Error('no access'); } } } }).collect()).videos;
  assert.deepEqual([v.views, v.likes, v.watch, v.watchReason], [7, null, null, 'no access']); assert.equal(s.db.stats('abc123')[0].views, 7);
});
void temp;
