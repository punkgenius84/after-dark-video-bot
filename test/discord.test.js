import { temp } from './helpers.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Database } from '../database/db.js';
import { DiscordPoster, messageFor, readWebhook } from '../utils/discord.js';
import { createApp, Jobs } from '../index.js';
import { ReleaseJobs, releaseApi } from '../utils/release-parts.js';
import { checkPermission, disconnect } from '../utils/youtube-consent.js';
import { loadSettings, paths, saveSettings } from '../utils/config.js';
import { hideSecrets } from '../utils/logger.js';

const TOKEN = 'made-up_'.repeat(9); const HOOK = `https://discord.com/api/webhooks/123456789012345678/${TOKEN}`;
beforeEach(() => { process.env.DISCORD_WEBHOOK = HOOK; saveSettings({ discordPosts: false, discordName: '', agreedPolicy: '' }); });
const uploaded = (db, id) => { const v = db.createVideo({ title: `Video ${id}`, writtenBy: 'you' }); db.update(v.id, { status: 'uploaded', youtube_id: id }); };
// A stand-in for YouTube: { id: [privacy, upload status] }.
const tube = (now, asked = []) => ({ videos: { list: async ({ id }) => { asked.push(...id); return { data: { items: id.filter((x) => now[x]).map((x) => ({ id: x, snippet: { title: `Title ${x}` }, status: { privacyStatus: now[x][0], uploadStatus: now[x][1] ?? 'processed' } })) } }; } } });
const discord = (sent, answer = () => new Response('{"id":"9"}')) => async (url, options) => { sent.push({ url, ...options, body: options.body && JSON.parse(options.body) }); return answer(sent.length); };
const make = (now, answer) => { const db = new Database(':memory:'); const sent = []; const poster = new DiscordPoster({ db, youtube: tube(now), fetchImpl: discord(sent, answer), isSignedIn: () => true }); return { db, sent, poster, now }; };

test('only a Discord webhook address is taken', () => {
  assert.equal(readWebhook(` https://ptb.discord.com/api/v10/webhooks/123456789012345678/${TOKEN} `), HOOK); assert.equal(readWebhook(HOOK.replace('discord.com', 'discordapp.com')), HOOK);
  for (const bad of ['', 'hello', HOOK.replace('https', 'http'), HOOK.replace('discord.com', 'discord.com.evil.example'), HOOK.replace('discord.com', 'evil.example/discord.com'), `${HOOK}?x=1`, `${HOOK}/../x`, 'https://discord.com/api/webhooks/1/2']) assert.throws(() => readWebhook(bad), /isn't a Discord webhook/, bad);
});
test('a post goes out once, only when YouTube shows the video to everyone', async () => {
  const { db, sent, poster, now } = make({ a: ['private'], b: ['unlisted'], c: ['public', 'uploaded'] }); await poster.turnOn(); for (const id of ['a', 'b', 'c']) uploaded(db, id); assert.deepEqual(await poster.check(), []); assert.equal(sent.length, 0, 'private, unlisted and still processing: nothing');
  now.a = ['public']; assert.deepEqual(await poster.check(), ['a']); assert.deepEqual(await poster.check(), []); assert.equal(sent.length, 1); assert.equal(sent[0].url, `${HOOK}?wait=true`); assert.equal(sent[0].body.content, '**New video:** Title a\nhttps://youtu.be/a'); assert.deepEqual(sent[0].body.allowed_mentions, { parse: [] }); assert.equal(sent[0].redirect, 'error');
  now.c = ['public']; await Promise.all([poster.check(), poster.check(), new DiscordPoster({ db, youtube: tube(now), fetchImpl: discord(sent), isSignedIn: () => true }).check()]); assert.equal(sent.length, 2, 'three looks at once, one post'); db.close();
});
test('videos that were public before it was turned on are never posted', async () => {
  const { db, sent, poster, now } = make({ old: ['public'], later: ['private'] }); uploaded(db, 'old'); uploaded(db, 'later'); await poster.turnOn(); await poster.check(); assert.equal(sent.length, 0); now.later = ['public']; await poster.check(); assert.equal(sent.length, 1); assert.match(sent[0].body.content, /later/);
  saveSettings({ discordPosts: false }); uploaded(db, 'offline'); now.offline = ['public']; await poster.check(); assert.equal(sent.length, 1, 'off means off'); await poster.turnOn(); await poster.check(); assert.equal(sent.length, 1, 'what came out meanwhile isn\'t news');
  uploaded(db, 'fresh'); now.fresh = ['public']; await poster.turnOn(); await poster.check(); assert.equal(sent.length, 2, 'turning on what is on skips nothing'); poster.youtube = { videos: { list: async () => { throw new Error('down'); } } }; saveSettings({ discordPosts: false }); uploaded(db, 'x'); await assert.rejects(poster.turnOn(), /YouTube didn't answer/); assert.equal(loadSettings().discordPosts, false); db.close();
});
test('a lost answer is never sent again by itself', async () => {
  const { db, sent, poster } = make({ a: ['public'] }, () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); }); await poster.turnOn(); uploaded(db, 'a'); await poster.check(); await poster.check(); assert.equal(sent.length, 1); assert.equal(poster.rows()[0].state, 'unsure');
  await poster.settle('a', true); assert.equal(poster.rows()[0].state, 'posted'); await assert.rejects(poster.settle('a', false), /settled already/); db.close();
  const two = make({ a: ['public'] }, (n) => (n === 1 ? new Response('', { status: 502 }) : new Response('{"id":"1"}'))); await two.poster.turnOn(); uploaded(two.db, 'a'); await two.poster.check(); assert.equal(two.poster.rows()[0].state, 'unsure'); two.now.a = ['private']; await assert.rejects(two.poster.settle('a', false), /doesn't show that video/); two.now.a = ['public']; await two.poster.settle('a', false); assert.equal(two.sent.length, 2); assert.equal(two.poster.rows()[0].state, 'posted'); two.db.close();
});
test('closed in the middle of a post: it asks, it doesn\'t post again', async () => { const { db, sent, poster } = make({ a: ['public'] }); await poster.turnOn(); uploaded(db, 'a'); poster.claim('a', 'Title a'); poster.now = () => Date.now() + 200000; await poster.check(); assert.equal(sent.length, 0); assert.equal(poster.rows()[0].state, 'unsure'); db.close(); });
test('a clear no is tried again, and a deleted webhook stops until you fix it', async () => {
  const { db, sent, poster } = make({ a: ['public'], b: ['public'] }, (n) => (n === 1 ? new Response('{}', { status: 429 }) : n === 2 ? new Response('{}', { status: 404 }) : new Response('{"id":"1"}'))); await poster.turnOn(); uploaded(db, 'a'); uploaded(db, 'b'); await poster.check(); assert.equal(sent.length, 1, 'after "slow down" it waits'); await poster.check(); assert.match(poster.problem.text, /doesn't exist anymore/); await poster.check(); assert.equal(sent.length, 2); poster.problem = null; assert.equal((await poster.check()).length, 2); db.close();
});
test('a title can\'t ping anyone or hide a link', () => { const { content } = messageFor({ title: '@everyone <@1> [free](https://x.example) **big**\n# head', youtubeId: 'a' }); assert.equal(content, '**New video:** \\@everyone \\<\\@1> \\[free\\](https://x.example) \\*\\*big\\*\\* # head\nhttps://youtu.be/a'); });
test('the address is hidden in logs', () => { assert.doesNotMatch(hideSecrets(`x ${HOOK} y`), /made-up/); });

test('Setup: saved after Discord knows it, shown never, and gone when removed', async () => {
  const db = new Database(':memory:'); const jobs = new Jobs([process.execPath, '-e', '']); const sent = []; const env = {}; const poster = new DiscordPoster({ db, youtube: tube({}), fetchImpl: discord(sent), isSignedIn: () => true }); process.env.DISCORD_WEBHOOK = '';
  const release = new ReleaseJobs({ db, current: '1.0.0', poster }); const { default: express } = await import('express'); const app = express(); app.use(express.json()); const answers = [new Response('{}', { status: 404 }), new Response('{"name":"Video bot","token":"secret"}')]; app.use(releaseApi({ db, jobs, release, fetchImpl: async (u, o) => (o.method === 'GET' ? answers.shift() : discord(sent)(u, o)), writeEnv: (k, v) => { env[k] = v; } })); app.use((e, req, res, next) => { res.status(400).json({ error: e.message }); });
  const server = http.createServer(app); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); const call = async (p, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); return r.text(); };
  try {
    assert.match(await call('/discord'), /"saved":false,"on":false/); assert.match(await call('/discord/save', { url: HOOK }), /doesn't exist/); assert.equal(env.DISCORD_WEBHOOK, undefined); assert.equal(sent.length, 0);
    let t = await call('/discord/save', { url: HOOK }); assert.match(t, /"on":true,"name":"Video bot"/); assert.equal(env.DISCORD_WEBHOOK, HOOK); assert.equal(sent.length, 0, 'saving posts nothing'); t += await call('/discord/test', {}); assert.equal(sent.length, 1); assert.match(await call('/discord/test', {}), /few seconds/); t += await call('/discord/switch', { on: false }) + await call('/discord'); assert.match(t, /"on":false/); assert.doesNotMatch(t, /made-up|secret|123456789012345678/);
    await call('/discord/remove', {}); assert.equal(env.DISCORD_WEBHOOK, ''); assert.match(await call('/discord'), /"saved":false/); assert.match(await call('/youtube-consent/agree', {}), /Tick the box/); assert.match(await call('/youtube-consent/agree', { yes: true }), /true/); assert.match(await call('/youtube-consent'), /true/);
  } finally { server.close(); server.closeAllConnections(); db.close(); }
});

test('YouTube sign-in waits for the box, and Disconnect ends it at Google and here', async () => {
  const config = path.join(temp, 'config'); fs.mkdirSync(config, { recursive: true }); fs.writeFileSync(path.join(config, 'client_secret.json'), '{"installed":{"client_id":"a","client_secret":"b"}}'); const db = new Database(':memory:'); const jobs = new Jobs([process.execPath, '-e', '']); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs, token: 'k'.repeat(43), port }));
  const call = (p) => fetch(`http://127.0.0.1:${port}/api${p}`, { method: 'POST', headers: { 'X-Agent-Key': 'k'.repeat(43), 'Content-Type': 'application/json' }, body: '{"yes":true}' }); try { assert.match(await (await call('/setup/sign-in')).text(), /tick the box/); await call('/youtube-consent/agree'); assert.equal((await call('/setup/sign-in')).status, 202); } finally { holder.close(); holder.closeAllConnections(); }
  fs.writeFileSync(path.join(config, 'tokens.json'), '{"refresh_token":"made-up-r"}'); db.saveStats('a', { views: 1 }); let asked; const r = await disconnect({ db, fetchImpl: async (u, o) => { asked = [u, String(o.body)]; return new Response('{}'); } }); assert.equal(r.ended, true); assert.deepEqual(asked, ['https://oauth2.googleapis.com/revoke', 'token=made-up-r']); assert.ok(!fs.existsSync(path.join(config, 'tokens.json'))); assert.equal(db.stats('a').length, 0); assert.equal(loadSettings().agreedPolicy, '');
  fs.writeFileSync(path.join(config, 'tokens.json'), '{"refresh_token":"made-up-r"}'); assert.equal((await disconnect({ db, fetchImpl: async () => { throw new Error('offline'); } })).ended, false); assert.ok(!fs.existsSync(path.join(config, 'tokens.json'))); await new Promise((r2) => { setTimeout(r2, 300); }); db.close();
});
test('a permission ended at Google: the saved numbers go after 25 days, and not because of a bad line', async () => {
  const db = new Database(':memory:'); fs.writeFileSync(path.join(paths.config, 'tokens.json'), '{"refresh_token":"made-up-r"}'); db.saveStats('a', { views: 1 }); const v = db.createVideo({ title: 'A', writtenBy: 'you' }); db.update(v.id, { status: 'uploaded', youtube_id: 'a' }); saveSettings({ signInLostAt: '' }); const no = async () => { throw new Error('invalid_grant'); }; const day = 86400000; const t = Date.now(); const look = async (ask, now) => (await checkPermission({ db, now, ask }))[0];
  assert.equal(await look(async () => { throw new Error('ENOTFOUND'); }, t), 'unknown'); assert.equal(await look(no, t), 'lost'); assert.equal(await look(no, t + 24 * day), 'lost'); assert.equal(db.stats('a').length, 1); assert.equal(await look(async () => {}, t + 24 * day), 'fine'); assert.equal(await look(no, t + 26 * day), 'lost'); assert.equal(await look(no, t + 52 * day), 'deleted'); assert.equal(db.stats('a').length, 0); fs.rmSync(path.join(paths.config, 'tokens.json')); assert.deepEqual(await checkPermission({ db }), []); db.close();
});
