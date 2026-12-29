// Takes one video off this PC: its folder in data/videos, and its row in the list. Nothing on
// YouTube is touched. Only a folder that lies right inside data/videos, under the video's own
// name, is ever deleted.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './config.js';
import { UserError } from './logger.js';
import { withLock } from './lock.js';

const home = () => path.join(paths.data, 'videos'); const GOING = '.deleting';
const drop = (folder) => { try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); return true; } catch { return false; } };

// The folder of this video, or null when there is none here. One that lies anywhere else is left alone.
export function folderOf(video) {
  const folder = path.join(home(), video.id); if (!/^[\w-]+$/.test(video.id) || path.dirname(path.resolve(folder)) !== path.resolve(home())) return null;
  try { return fs.lstatSync(folder).isDirectory() ? folder : null; } catch { return null; }
}

// jobs: what the page has running. A video that is being worked on stays.
export async function deleteVideo({ db, id, jobs = null }) {
  const video = db.video(id); if (!video) throw new UserError('That video is gone already.', 'not_found'); const busy = 'The bot is working on that video right now. Wait until it\'s done, or press Stop first.';
  if (video.status === 'making' || (jobs?.current && (jobs.current.video === id || jobs.args?.some((a) => String(a).includes(id))))) throw new UserError(busy, 'busy');
  const folder = folderOf(video); const away = folder && `${folder}${GOING}`;
  const work = async () => {
    // Moving it first is all or nothing: Windows refuses while a program has a file open, and then nothing is lost.
    if (folder) try { fs.renameSync(folder, away); } catch { throw new UserError('Another program has a file of that video open, like a player or a folder window. Close it, then press Delete again. Nothing was deleted.', 'busy'); }
    if (!db.deleteVideo(id)) { if (folder) fs.renameSync(away, folder); throw new UserError(busy, 'busy'); }
    return { deleted: id, left: folder ? !drop(away) : false };
  };
  return folder ? withLock(path.join(folder, 'uploading.lock'), 'This video is on its way to YouTube right now. Wait until it\'s done.', work) : work();
}
// What Windows didn't let go of at the time goes when the bot starts.
export function clearDeleted() { let names = []; try { names = fs.readdirSync(home()); } catch { return; } for (const n of names) if (n.endsWith(GOING)) drop(path.join(home(), n)); }
