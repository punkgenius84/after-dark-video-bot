// What runs by itself: drafts from the topic list (off until you set a time) and
// reading your numbers. Uploads are never on a schedule here. For a timed release,
// approve with a publish time and YouTube does it, even with this PC off.
import cron from 'node-cron';
import { AnalyticsOptimizationAgent } from '../agents/analytics-optimization-agent.js';
import { forgetNumbers, readNumbers } from '../utils/channel.js';
import { signedIn } from '../utils/youtube-auth.js';
import { Logger } from '../utils/logger.js';

const log = new Logger('schedule');

export class DailyAutomation {
  constructor({ db, jobs, analytics = new AnalyticsOptimizationAgent({ db }), isSignedIn = signedIn, channel = readNumbers }) { Object.assign(this, { db, jobs, analytics, isSignedIn, channel }); this.tasks = []; }

  start({ autoDraftCron, statsCron }) {
    this.#add('Drafts from the topic list', autoDraftCron, () => this.draft());
    this.#add('Reading your numbers', statsCron, () => this.collect());
  }
  #add(name, when, work) {
    if (!when) return;
    if (!cron.validate(when)) { log.error(`${name}: "${when}" in config/settings.json isn't a valid schedule, so it is off.`); return; }
    this.tasks.push(cron.schedule(when, async () => { try { await work(); } catch (error) { log.error(`${name} failed: ${error.message}`, error); } }));
    log.info(`${name}: on, ${when}`);
  }
  draft() {
    if (!this.db.topics().some((t) => t.status === 'waiting')) { log.info('The topic list is empty, so no draft today.'); return false; }
    this.jobs.start('Making a video', ['next']); return true;
  }
  async collect() {
    if (!this.isSignedIn()) { forgetNumbers(this.db); return null; }
    const result = await this.analytics.collect(); if (!result.available) log.warn(`Your numbers aren't available: ${result.reason}`); else if (result.videos.length) await this.channel({ db: this.db }); return result;
  }
  stop() { for (const t of this.tasks) t.stop(); this.tasks = []; }
}
