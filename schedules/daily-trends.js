// One look at your topics a day, off until you tick the box on the Trends page. It only fills
// the list there. With the second box it also makes one draft a day from it. A draft waits for
// your yes like any other: nothing here can approve or upload. It checks each hour, so a PC that
// is turned on late still gets its look.
import cron from 'node-cron';
import { env, loadSettings } from '../utils/config.js';
import { draftedAt, findTrends, listTrends, markDrafted } from '../utils/trends.js';
import { canMake } from '../utils/trend-make.js';
import { signedIn } from '../utils/youtube-auth.js';
import { Logger } from '../utils/logger.js';

const log = new Logger('schedule');

export class DailyTrends {
  constructor({ db, jobs = null, find = findTrends, isSignedIn = signedIn, ready = canMake }) { Object.assign(this, { db, jobs, find, isSignedIn, ready }); this.tried = null; }
  start() { this.task = cron.schedule('5 * * * *', async () => { try { const at = new Date(); await this.look(at); await this.draft(at); } catch (error) { log.error(`Today's look at your topics failed: ${error.message}`, error); } }); return this; }
  async look(at = new Date()) {
    const day = at.toDateString(); if (loadSettings().trendDaily !== true || at.getHours() < 7 || this.tried === day || !this.isSignedIn()) return null; const { looked, busy } = listTrends({ db: this.db, now: at.getTime() }); if (busy || (looked && new Date(looked).toDateString() === day)) return null;
    this.tried = day; const result = await this.find({ db: this.db, now: at.getTime() }); if (!result.problem) log.ok(`Trends: ${result.rows.length} subjects on the list`); return result; // one try a day
  }
  // One draft a day, and only with free tools: a paid writer or voice runs when you press a button, never by itself.
  async draft(at = new Date()) {
    const s = loadSettings(); const day = at.toDateString(); const had = draftedAt(this.db); if (s.trendDaily !== true || s.trendAutoDraft !== true || !this.jobs || this.jobs.current || (had && new Date(had).toDateString() === day)) return null;
    const { looked, pick, busy } = listTrends({ db: this.db, now: at.getTime() }); if (busy || !pick || !looked || new Date(looked).toDateString() !== day) return null; const paid = env.writer === 'openai' ? 'writer' : s.voiceEngine === 'elevenlabs' ? 'voice' : null; const { ok, why } = await this.ready({ free: true });
    markDrafted(this.db, at.getTime()); if (paid || !ok) { log.info(`No draft by itself today: ${paid ? `your ${paid} is a paid one, and that runs only when you press a button.` : why}`); return null; }
    return this.jobs.start('Making a video', ['make', `--trend=${pick}`, '--or-next', ...(s.face === 'heygen' ? ['--face=off'] : [])], { title: 'Today\'s trend', writing: true, trend: pick, media: [], face: null, format: null });
  }
  stop() { this.task?.stop(); }
}
