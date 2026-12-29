// Talks to Buffer, a service that can put a video on X, TikTok, Instagram and others. It uses the
// owner's own free Buffer account and key. How it asks comes from developers.buffer.com, read on
// December 29, 2026. Nothing here decides anything: utils/share.js does, after the owner's press.
import fs from 'node:fs';
import { hideSecrets, UserError } from './logger.js';

// Buffer takes up to 100 MB in one request, and more in parts.
const API = 'https://api.buffer.com'; const FILES = 'https://uploads.buffer.com/uploads'; const WHOLE = 95 * 1024 * 1024; const PART = 48 * 1024 * 1024; const ID = /^[\w-]{1,80}$/;
export const KEYS_PAGE = 'https://publish.buffer.com/settings/api';
export function readKey(given) { const k = String(given ?? '').trim().replace(/^Bearer\s+/i, ''); if (!/^[\w.~+/=-]{20,600}$/.test(k)) throw new UserError('That isn\'t a Buffer key. In Buffer, press Copy key and paste all of it.'); return k; }
const saved = () => { try { return readKey(process.env.BUFFER_API_KEY); } catch { return null; } }; export const hasKey = () => saved() !== null;
const fail = (text, code, sent = 'no') => Object.assign(new UserError(text, code), { sent }); const idOf = (v) => { if (!ID.test(v ?? '')) throw fail('Buffer sent back something I can\'t read.', 'odd'); return v; };
const clean = (t) => hideSecrets(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
const OLD = 'Buffer doesn\'t take this key any more. Keys end after the time you picked, one year at most. Make a new one and paste it in Setup.'; const LESS = 'This key isn\'t allowed to do that. Make a new key in Buffer with every permission ticked, and paste it in Setup.';

// sent: "no" when nothing can have been posted, "maybe" when only a look can tell.
async function call(url, { key = saved(), fetchImpl, timeout = 30000, ...o }) {
  if (!key) throw fail('Add your Buffer key in Setup first.', 'no_key'); let r; try { r = await fetchImpl(url, { redirect: 'error', ...o, signal: AbortSignal.timeout(timeout), headers: { ...o.headers, Authorization: `Bearer ${key}` } }); } catch (error) { throw fail('Buffer didn\'t answer. Check your internet.', 'offline', ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(error.cause?.code) ? 'no' : 'maybe'); }
  if (r.status === 401) throw fail(OLD, 'old_key'); if (r.status === 403) throw fail(LESS, 'less'); if (r.status === 429) { const s = Number(r.headers.get('retry-after')); throw fail(`You used up what Buffer allows for now. Try it again in ${s > 5400 ? `${Math.ceil(s / 3600)} hours` : s > 90 ? `${Math.ceil(s / 60)} minutes` : 'a minute'}.`, 'slow'); } if (r.status >= 500) throw fail('Buffer has a problem right now. Try it again later.', 'offline', 'maybe'); return r;
}
async function ask(query, { variables, ...o }) {
  const r = await call(API, { ...o, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, ...(variables ? { variables } : {}) }) }); let said; try { said = JSON.parse((await r.text()).slice(0, 2_000_000)); } catch { throw fail('Buffer sent back something I can\'t read.', 'odd', 'maybe'); }
  const wrong = said.errors?.[0]; if (wrong) { const code = wrong.extensions?.code; if (code === 'UNAUTHORIZED') throw fail(OLD, 'old_key'); if (code === 'FORBIDDEN') throw fail(LESS, 'less'); if (code === 'RATE_LIMIT_EXCEEDED') throw fail('You used up what Buffer allows for now. Try it again later.', 'slow'); if (code === 'UNEXPECTED') throw fail('Buffer has a problem right now. Try it again later.', 'offline', 'maybe'); throw fail(`Buffer said no: ${clean(wrong.message)}`, 'refused'); }
  if (!r.ok || !said.data) throw fail(`Buffer didn't take that (${r.status}).`, 'refused'); return said.data;
}

// Every account that is linked there: X, TikTok and so on. With this the key is tested too. It posts nothing.
export async function listAccounts({ key, fetchImpl = fetch } = {}) {
  const { account } = await ask('query { account { organizations { id name } } }', { key, fetchImpl }); const out = [];
  for (const org of account?.organizations ?? []) { const { channels } = await ask(`query { channels(input: { organizationId: ${JSON.stringify(idOf(org.id))} }) { id name displayName service type isDisconnected isLocked } }`, { key, fetchImpl }); for (const c of channels ?? []) out.push({ id: idOf(c.id), org: org.id, service: String(c.service).slice(0, 40), name: clean(c.displayName || c.name).slice(0, 80), off: Boolean(c.isDisconnected || c.isLocked) }); }
  return out;
}

// The video itself, in parts, so a slow line never has to send it all in one go. Answers its id at Buffer.
export async function sendFile(file, { org, fetchImpl = fetch, onProgress = () => {}, pause = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) {
  const { size } = fs.statSync(file); const b64 = (t) => Buffer.from(t).toString('base64'); const fd = fs.openSync(file, 'r'); const base = { 'Tus-Resumable': '1.0.0', 'Content-Type': 'application/offset+octet-stream' }; let to = null; let at = 0;
  // Its name on Buffer is ours. The real one may say more than you want.
  const read = () => { const b = Buffer.alloc(size <= WHOLE ? size : Math.min(PART, size - at)); let n = 0; while (n < b.length) { const got = fs.readSync(fd, b, n, b.length - n, at + n); if (!got) break; n += got; } return b.subarray(0, n); };
  try {
    for (let tries = 0; ;) {
      const body = read(); let r;
      try { r = to ? await call(to, { method: 'PATCH', fetchImpl, timeout: 900000, headers: { ...base, 'Upload-Offset': String(at) }, body }) : await call(FILES, { method: 'POST', fetchImpl, timeout: 900000, headers: { ...base, 'Upload-Length': String(size), 'Upload-Metadata': `filename ${b64('video.mp4')},organizationId ${b64(org)}` }, body }); } catch (error) {
        // Nothing is posted by sending a file, so trying again is safe. Buffer says how much it has.
        if (!to || error.code !== 'offline' || tries > 3) throw Object.assign(error, { sent: 'no' }); tries += 1; await pause(2000 * tries); const now = await call(to, { method: 'HEAD', fetchImpl, headers: { 'Tus-Resumable': '1.0.0' } }).catch(() => null); const has = Number(now?.headers.get('upload-offset')); if (now?.ok && Number.isInteger(has) && has >= 0 && has <= size) at = has; continue;
      }
      if (!r.ok) { const why = clean((await r.text().catch(() => '')).slice(0, 2000)); throw fail(r.status === 413 ? 'The video is too big for Buffer.' : r.status === 415 || r.status === 422 ? 'Buffer couldn\'t read the video.' : `Buffer didn't take the video (${r.status}${why && !/[<{]/.test(why) ? `: ${why}` : ''}).`, 'refused'); }
      at += body.length; onProgress(at / size); if (!to && at < size) { const next = r.headers.get('location'); const u = next && URL.canParse(next, FILES) ? new URL(next, FILES) : null; if (u?.protocol !== 'https:' || !/(^|\.)buffer\.com$/.test(u.hostname)) throw fail('Buffer sent back something I can\'t read.', 'odd'); to = u.href; } if (at < size) continue;
      let got; try { got = JSON.parse(await r.text()); } catch { throw fail('Buffer took the video but didn\'t say where it is. Nothing was posted. Try it again.', 'odd'); } if (got.status === 'failed') throw fail('Buffer couldn\'t read the video.', 'refused'); if (got.status === 'processing') await fileReady(got.id, { org, fetchImpl, pause }); return idOf(got.id);
    }
  } finally { fs.closeSync(fd); }
}
async function fileReady(id, { org, fetchImpl, pause }) {
  for (let wait = 5000, n = 0; n < 10; n += 1, wait = Math.min(60000, wait * 2)) { await pause(wait); const { assets } = await ask(`query { assets(input: { organizationId: ${JSON.stringify(idOf(org))}, ids: [${JSON.stringify(idOf(id))}] }) { edges { node { id status } } } }`, { fetchImpl }); const s = assets?.edges?.[0]?.node?.status; if (s === 'ready') return; if (s === 'failed') break; } throw fail('Buffer couldn\'t get the video ready. Nothing was posted. Try it again.', 'refused');
}
// The post itself, now. Only this can put something in public.
export async function post({ account, text, file, metadata, fetchImpl = fetch }) {
  const input = { channelId: idOf(account), text, schedulingType: 'automatic', mode: 'shareNow', assets: [{ video: { id: idOf(file) } }], ...(metadata ? { metadata } : {}) }; const { createPost: got } = await ask('mutation Send($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }', { variables: { input }, fetchImpl });
  if (!got?.post?.id) throw fail(got?.message ? `Buffer said no: ${clean(got.message)}` : 'Buffer didn\'t say if it took the post.', 'refused', got?.message ? 'no' : 'maybe'); return idOf(got.post.id);
}
export async function howIsIt(id, { fetchImpl = fetch } = {}) { const { post: p } = await ask(`query { post(input: { id: ${JSON.stringify(idOf(id))} }) { id status externalLink error { message } } }`, { fetchImpl }); return { status: p?.status ?? null, link: URL.canParse(p?.externalLink ?? '') && new URL(p.externalLink).protocol === 'https:' ? new URL(p.externalLink).href : null, why: clean(p?.error?.message) }; }
