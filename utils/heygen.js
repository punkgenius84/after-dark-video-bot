// The paid talking face. Checked against developers.heygen.com on December 27, 2026.
// Nothing here is called until the owner has approved a price (see utils/faces.js).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UserError } from './logger.js';

// US dollars for each minute of finished video, from HeyGen's own price list.
export const PRICES = {
  avatar_iii: { digital_twin: 0.6, studio_avatar: 0.99, photo_avatar: 0.99 },
  avatar_iv: { photo: 2.31, photo_avatar: 2.31, digital_twin: 4.83, studio_avatar: 4.83 },
  avatar_v: { digital_twin: 7.2 },
  'heygen-avatar-6-turbo': { photo: 3, photo_avatar: 3, digital_twin: 3, studio_avatar: 3 },
  'heygen-avatar-6': { photo: 6, photo_avatar: 6, digital_twin: 6, studio_avatar: 6 },
};
export const PRICES_READ = 'December 27, 2026';

// Always name the engine. Left out, HeyGen picks one itself, and on January 1, 2027
// that pick changes to one that costs more than twice as much.
export function pickEngine(kind, supported, wanted) {
  const priced = Object.keys(PRICES).filter((e) => PRICES[e][kind] !== undefined && (!supported || supported.includes(e)));
  if (wanted) { if (!priced.includes(wanted)) throw new UserError(`HEYGEN_ENGINE "${wanted}" can't be used with this face. Use one of: ${priced.join(', ')}`, 'no_face'); return wanted; }
  if (!priced.length) throw new UserError('HeyGen lists no engine with a known price for this avatar.', 'no_face');
  return priced.sort((a, b) => PRICES[a][kind] - PRICES[b][kind])[0];
}

export class HeyGen {
  constructor({ key, fetchImpl = fetch, base = 'https://api.heygen.com', pause = (ms) => new Promise((r) => { setTimeout(r, ms); }), patience = 40 * 60000 }) { Object.assign(this, { key, fetchImpl, base, pause, patience }); }

  // The same call may be sent again after a lost connection. The idempotency key makes
  // HeyGen answer with the first result, so a retry can't start (and charge) twice.
  async call(method, route, { json, form, once } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      let response; let text = '';
      try {
        response = await this.fetchImpl(this.base + route, { method, headers: { 'x-api-key': this.key, ...(once ? { 'Idempotency-Key': once } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : form?.(), signal: AbortSignal.timeout(120000) }); text = await response.text();
      } catch (error) { if (attempt < 3) { await this.pause(2000 * 2 ** attempt); continue; } throw new UserError(`HeyGen didn't answer (${error.cause?.code ?? error.message}). Try again later. What was already paid for is kept.`, 'face_failed'); }
      let data = {}; try { data = JSON.parse(text); } catch { /* not JSON */ }
      if (response.ok) return data.data ?? {};
      const again = response.status === 429 || response.status >= 500 || (response.status === 409 && data.error?.code === 'request_in_progress');
      if (again && attempt < 5) { const wait = Number(response.headers.get('retry-after')); await this.pause(Math.min(60000, wait > 0 ? wait * 1000 : 3000 * 2 ** attempt)); continue; }
      if (response.status === 401) throw new UserError('HeyGen refused the key. Check HEYGEN_API_KEY in .env.', 'face_failed');
      throw new UserError(`HeyGen answered ${response.status}: ${String(data.error?.message ?? text).slice(0, 300)}`, 'face_failed');
    }
  }

  look(id) { return this.call('GET', `/v3/avatars/looks/${encodeURIComponent(id)}`); }
  async upload(file, type) {
    const bytes = fs.readFileSync(file); const name = path.basename(file); const once = crypto.randomUUID();
    const { asset_id: id } = await this.call('POST', '/v3/assets', { once, form: () => { const f = new FormData(); f.append('file', new Blob([bytes], { type }), name); return f; } });
    if (!id) throw new UserError('HeyGen took the file but gave no id for it.', 'face_failed'); return id;
  }
  forget(assetId) { return this.call('DELETE', `/v3/assets/${encodeURIComponent(assetId)}`); }

  async create({ photo, avatarId, audio, engine, shape, resolution, once }) {
    const face = avatarId ? { type: 'avatar', avatar_id: avatarId } : { type: 'image', image: { type: 'asset_id', asset_id: photo } };
    const { video_id: id } = await this.call('POST', '/v3/videos', { once, json: { ...face, audio_asset_id: audio, engine: { type: engine }, aspect_ratio: shape, resolution, fit: 'cover' } });
    if (!id) throw new UserError('HeyGen took the order but gave no video id.', 'face_failed'); return id;
  }

  async wait(id) {
    const until = Date.now() + this.patience;
    for (;;) {
      const video = await this.call('GET', `/v3/videos/${encodeURIComponent(id)}`);
      if (video.status === 'completed' && video.video_url) return video;
      if (video.status === 'failed') throw Object.assign(new UserError(`HeyGen couldn't make the face: ${video.failure_message ?? video.failure_code ?? 'no reason given'}. HeyGen says it doesn't charge for failed videos.`, 'face_failed'), { ended: true });
      if (Date.now() > until) throw new UserError('HeyGen is still working on the face. Press Carry on later. It picks up the same order, so you don\'t pay twice.', 'face_failed');
      await this.pause(10000);
    }
  }

  // The file sits on another server, so the key isn't sent with this one.
  async download(url, target) {
    if (new URL(url).protocol !== 'https:') throw new UserError('HeyGen gave a download address that isn\'t secure, so I didn\'t open it.', 'face_failed');
    const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(600000) }); if (!response.ok) throw new UserError(`The face was made but its download answered ${response.status}. Press Carry on to try again. You don't pay twice.`, 'face_failed');
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(target));
  }
}
