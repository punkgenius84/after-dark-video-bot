// Stops two windows from working on the same thing. A lock left behind by a crash
// is ignored, because its process is gone.
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './logger.js';

export function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

export async function withLock(file, busy, work) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; ; attempt += 1) {
    try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); break; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let owner = 0; try { owner = Number(fs.readFileSync(file, 'utf8')); } catch { /* just removed */ }
      if (attempt > 0 || !owner || alive(owner)) throw new UserError(busy, 'busy');
      fs.rmSync(file, { force: true });
    }
  }
  try { return await work(); } finally { fs.rmSync(file, { force: true }); }
}
