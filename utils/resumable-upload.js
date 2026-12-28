// Google's resumable upload. The file goes up in pieces, and after a dropped
// connection or a restart it carries on from the last piece Google has.
import fs from 'node:fs/promises';
import { plain } from './youtube-says.js';

const CHUNK = 8 * 1024 * 1024; // must be a multiple of 256 KB
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function reason(response) {
  const text = await response.text();
  try { const e = JSON.parse(text).error; return `${plain(e.message)}${e.errors?.[0]?.reason ? ` (${e.errors[0].reason})` : ''}`; } catch { return plain(text).slice(0, 200); }
}
const failure = async (response) => Object.assign(new Error(`YouTube answered ${response.status}: ${await reason(response)}`), { status: response.status });

export async function startUpload({ url, body, size, token, fetchImpl = fetch }) {
  const response = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw await failure(response);
  const session = response.headers.get('location');
  if (!session) throw new Error('YouTube accepted the upload but gave no address to send it to.');
  return session;
}

export async function sendFile({ session, file, token, fetchImpl = fetch, chunk = CHUNK, pause = wait, onProgress = () => {} }) {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat(); let tries = 0;
    // Always ask first how much Google already has. For a new upload that is 0.
    let offset = null;
    for (;;) {
      let response;
      try {
        const authorization = { Authorization: `Bearer ${await token()}` };
        if (offset === null) response = await fetchImpl(session, { method: 'PUT', redirect: 'manual', headers: { ...authorization, 'Content-Range': `bytes */${size}` }, signal: AbortSignal.timeout(60000) });
        else {
          const length = Math.min(chunk, size - offset); const buffer = Buffer.alloc(length);
          const { bytesRead } = await handle.read(buffer, 0, length, offset);
          if (bytesRead !== length) throw Object.assign(new Error('The video file changed while it was uploading.'), { final: true });
          response = await fetchImpl(session, { method: 'PUT', redirect: 'manual', headers: { ...authorization, 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${offset}-${offset + length - 1}/${size}` }, body: buffer, signal: AbortSignal.timeout(600000) });
        }
        if (response.status === 200 || response.status === 201) { onProgress(1); return await response.json(); }
        if (response.status === 308) {
          const next = Number(/bytes=0-(\d+)/.exec(response.headers.get('range') ?? '')?.[1] ?? -1) + 1;
          if (offset === null || next > offset) tries = 0; else tries += 1;
          await response.arrayBuffer(); offset = next; onProgress(offset / size);
          if (tries <= 6) continue;
          throw Object.assign(new Error('YouTube stopped accepting the file.'), { final: true });
        }
        const error = await failure(response);
        if (response.status < 500 && response.status !== 429 && response.status !== 408) throw Object.assign(error, { final: true });
        throw error;
      } catch (error) {
        if (error.final || (tries += 1) > 6) throw error;
        await pause(Math.min(60000, 1000 * 2 ** tries) + Math.random() * 500);
        offset = null; // ask again what arrived
      }
    }
  } finally { await handle.close(); }
}
