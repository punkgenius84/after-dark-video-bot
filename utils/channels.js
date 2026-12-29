// The YouTube channels you signed in to. Each has a sign-in of its own, and a video goes only to
// the channel that it was approved for.
//
// The first one keeps the file that older versions use, config/tokens.json, so an update keeps your
// sign-in and going back to an older version works. The others get config/tokens-CHANNEL.json.
// Names, pictures and which one is the main channel are in config/channels.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { youtube as youtubeApi } from '@googleapis/youtube';
import { paths, writeJsonFile } from './config.js';
import { UserError } from './logger.js';

export const FIRST = 'tokens.json'; export const CHANNELS_FILE = 'channels.json'; const FILE = /^tokens(-[\w-]{5,64})?\.json$/; const ID = /^[\w-]{5,64}$/;
const at = (name) => path.join(paths.config, name); const json = (name) => { try { return JSON.parse(fs.readFileSync(at(name), 'utf8')); } catch { return null; } };
export const isSignInFile = (f) => f === CHANNELS_FILE || FILE.test(f) || /^channel-[\w-]{5,64}\.(jpg|png|webp)$/.test(f);
export const tokensOf = (c) => json(c.file);
// Names a sign-in without giving any of it away. An older version may have put another one in the
// same file, and then the name that is written down for it isn't true anymore.
const markOf = (tokens) => { const t = tokens?.refresh_token ?? tokens?.access_token; return t ? crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 20) : null; };
const words = (t, most) => String(t ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

// { id, name, handle, picture, file, mark, since, asked, lostAt, main }. The id is null until YouTube said which channel it is.
export function channels() {
  const saved = json(CHANNELS_FILE); const all = [];
  for (const c of [...(Array.isArray(saved?.list) ? saved.list : []), { file: FIRST }]) {
    if (!FILE.test(c?.file ?? '') || all.some((x) => x.file === c.file)) continue; const mark = markOf(json(c.file)); if (!mark) continue;
    const same = c.mark === mark; const id = same && ID.test(c.id ?? '') ? c.id : null; if (id && all.some((x) => x.id === id)) continue;
    all.push({ id, name: same ? words(c.name, 100) : '', handle: same ? words(c.handle, 60) : '', picture: same && isSignInFile(c.picture ?? '') ? c.picture : null, file: c.file, mark, since: same ? c.since ?? 0 : 0, asked: same ? c.asked ?? 0 : 0, lostAt: same ? c.lostAt ?? null : null });
  }
  const main = all.find((c) => c.id && c.id === saved?.main) ?? all.find((c) => c.file === FIRST) ?? all[0]; return all.map((c) => ({ ...c, main: c === main }));
}
export const mainChannel = () => channels().find((c) => c.main) ?? null;
export const nameOf = (c) => c?.name || 'your channel';
function save(list) { if (!list.length) { fs.rmSync(at(CHANNELS_FILE), { force: true }); return; } writeJsonFile(at(CHANNELS_FILE), { main: list.find((c) => c.main)?.id ?? null, list: list.map(({ main: _, ...c }) => c) }, 0o600); }
export function changeChannel(file, more) { save(channels().map((c) => (c.file === file ? { ...c, ...more } : c))); }
export function makeMain(id) { const list = channels(); if (!list.some((c) => c.id && c.id === id)) throw new UserError('That channel isn\'t signed in here.', 'not_found'); save(list.map((c) => ({ ...c, main: c.id === id }))); }

// A shorter token came for a sign-in. If it was removed or replaced in the meantime, nothing is written back.
export function freshTokens(file, before, tokens) { if (markOf(json(file)) !== markOf(before)) return; const had = channels().find((c) => c.file === file); writeJsonFile(at(file), tokens, 0o600); if (had?.id && markOf(tokens) !== had.mark) save([...channels().filter((c) => c.file !== file), { ...had, mark: markOf(tokens) }]); }

/* which channel is this? */
export async function whoAmI(auth, { youtube = youtubeApi({ version: 'v3', auth }) } = {}) {
  const { data } = await youtube.channels.list({ part: ['snippet'], mine: true }); const [c] = data.items ?? []; if (!c) return null; if (!ID.test(c.id ?? '')) throw new Error('YouTube sent a channel without an id');
  const t = c.snippet?.thumbnails ?? {}; return { id: c.id, name: words(c.snippet?.title, 100) || c.id, handle: words(c.snippet?.customUrl, 60), thumb: t.medium?.url ?? t.default?.url ?? null };
}
// The channel's own small picture, kept on this PC, so the page never asks Google for it.
const KINDS = [['jpg', [0xff, 0xd8, 0xff]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['webp', [0x52, 0x49, 0x46, 0x46]]];
async function keepPicture(id, url, fetchImpl) {
  try {
    const u = new URL(url); if (u.protocol !== 'https:' || !/\.(ggpht|googleusercontent)\.com$/.test(u.hostname)) return null; const r = await fetchImpl(u.href, { redirect: 'error', signal: AbortSignal.timeout(10000) }); if (!r.ok || Number(r.headers.get('content-length')) > 1e6) return null;
    const bytes = Buffer.from(await r.arrayBuffer()); if (bytes.length > 1e6) return null; const kind = KINDS.find(([, b]) => b.every((n, i) => bytes[i] === n))?.[0]; if (!kind) return null; const file = `channel-${id}.${kind}`; fs.writeFileSync(at(file), bytes); return file;
  } catch { return null; } // no picture is no problem
}
// Writes down what YouTube said about one of them.
export async function fillIn(file, me, { fetchImpl = fetch, now = Date.now() } = {}) {
  const old = channels().find((c) => c.file === file); const picture = me.thumb ? await keepPicture(me.id, me.thumb, fetchImpl) : null; const list = channels(); const c = list.find((x) => x.file === file); if (!c) return null;
  const next = { ...c, id: me.id, name: me.name, handle: me.handle, picture: picture ?? (old?.id === me.id ? old.picture : null), asked: now, lostAt: null };
  for (const twin of list.filter((x) => x !== c && x.id === me.id)) fs.rmSync(at(twin.file), { force: true }); // one channel, one sign-in
  save(list.filter((x) => x === c || x.id !== me.id).map((x) => (x === c ? next : x))); return channels().find((x) => x.file === file);
}

// Puts a new sign-in where it belongs. "me" is null when YouTube couldn't say which channel it is.
export async function keepSignIn(tokens, me, { fetchImpl, now = Date.now() } = {}) {
  const list = channels(); const had = me && list.find((c) => c.id === me.id); const unknown = list.find((c) => !c.id); const file = had?.file ?? unknown?.file ?? (list.length ? `tokens-${me.id}.json` : FIRST);
  writeJsonFile(at(file), tokens, 0o600);
  // Numbers from before belong to whoever was signed in then, so they go when that may be somebody else.
  const next = { ...(had ?? { file, since: now, asked: 0, id: null, name: '', handle: '', picture: null, main: !list.length || Boolean(unknown?.main) }), mark: markOf(tokens), lostAt: null };
  save(list.some((c) => c.file === file) ? list.map((c) => (c.file === file ? next : c)) : [...list, next]);
  const kept = me ? await fillIn(file, me, { ...(fetchImpl ? { fetchImpl } : {}), now }) : channels().find((c) => c.file === file); return { channel: kept, again: Boolean(had) };
}
export function dropChannel(c) { const list = channels().filter((x) => x.file !== c.file); for (const f of [c.file, `${c.file}.old`, c.picture]) if (f) fs.rmSync(at(f), { force: true }); save(list); }
export function dropAll() { let names = []; try { names = fs.readdirSync(paths.config); } catch { /* no folder yet */ } for (const f of names) if (isSignInFile(f.replace(/\.old$/, ''))) fs.rmSync(at(f), { force: true }); }

/* which channel a video belongs to */
// For numbers that are on YouTube already. A video from before there were several belongs to the first channel.
export const ownerOf = (video, list = channels()) => { const a = video.approval?.channel; return a?.id ? list.find((c) => c.id === a.id) ?? (list.length === 1 && !list[0].id ? list[0] : null) : list.find((c) => c.file === FIRST) ?? null; };
// For sending something. It never falls back to another channel.
export function channelFor(video, list = channels()) {
  const a = video.approval?.channel; if (!list.length) throw new UserError('You aren\'t signed in to YouTube yet. Open Setup and press Sign in to YouTube.', 'not_signed_in');
  if (!a?.id) { if (list.length === 1) return list[0]; throw new UserError(`You approved "${video.title}" before you picked a channel for it. Take your approval back and approve it again.`, 'wrong_state'); }
  const c = list.find((x) => x.id === a.id); if (c) return c;
  throw new UserError(`"${video.title}" is approved for ${a.name}, and that channel isn't signed in here. Nothing was sent. Sign in to ${a.name} in Setup, or take your approval back and pick another channel.`, 'not_signed_in');
}
// The channel you approve a video for. With one, it's that one. With more, somebody has to pick.
export function pickChannel(wanted) {
  const list = channels(); if (wanted === undefined || wanted === null || wanted === '') { if (list.length > 1) throw new UserError('Pick the channel this video goes to.', 'needs_answer'); return list[0]?.id ? list[0] : null; }
  const t = String(wanted).toLowerCase(); const hits = list.filter((c) => c.id === wanted || [c.name, c.handle].some((n) => n && n.toLowerCase() === t)); if (hits.length === 1) return hits[0];
  throw new UserError(hits.length ? `More than one of your channels is called "${wanted}". Use its id: ${hits.map((c) => c.id).join(' or ')}` : 'That channel isn\'t signed in here anymore. Reload the page and pick again.', 'needs_answer');
}
// Before a second channel comes in, what was approved until then is written down as the first one's.
export function settle(db) {
  const list = channels(); const first = list.find((c) => c.file === FIRST) ?? list[0]; if (!first?.id) return 0; let n = 0;
  for (const v of db.videos()) if (v.approval && !v.approval.channel) { db.update(v.id, { approval: { ...v.approval, channel: { id: first.id, name: first.name } } }); n += 1; } return n;
}
export const aboutChannels = () => channels().map((c) => ({ id: c.id, name: c.name, handle: c.handle, picture: Boolean(c.picture), main: c.main, lost: Boolean(c.lostAt) }));
