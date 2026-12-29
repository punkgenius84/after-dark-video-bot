// EZSetup.bat asks this first: is the bot of this folder open already? Then its page is opened and
// nothing else starts. Uses nothing but Node, because the parts may not be here yet.
// Ends with 0 when it was open, and with 1 when it wasn't.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from './open-window.mjs';

// Which folder a bot runs from, without saying where that is.
export const homeMark = (root) => crypto.createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 16);
export function portOf(root) { let text = ''; try { text = fs.readFileSync(path.join(root, '.env'), 'utf8'); } catch { /* the usual one */ } const n = Number(process.env.PORT || /^PORT=["']?(\d+)/m.exec(text)?.[1] || 3456); return n > 0 && n < 65536 ? n : 3456; }
export async function isRunning(root, { port = portOf(root), wait = 1500 } = {}) {
  try { const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(wait), redirect: 'error' }); await r.body?.cancel(); return r.headers.get('x-bot-home') === homeMark(root) ? port : 0; } catch { return 0; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = await isRunning(path.dirname(path.dirname(fileURLToPath(import.meta.url)))); if (!port) process.exit(1);
  console.log('The bot is open already, so this shows its page.'); openPage(`http://localhost:${port}`, { root: path.dirname(path.dirname(fileURLToPath(import.meta.url))) }); process.exitCode = 0;
}
