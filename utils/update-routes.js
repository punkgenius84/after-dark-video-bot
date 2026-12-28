// The page's side of updates: what is new, the one button, and going back.
import express from 'express';
import path from 'node:path';
import { loadSettings, paths, saveSettings } from './config.js';
import { look, releaseConfig } from './update.js';
import { askToGoBack, canGoBack, clearResult, readResult, readState } from './update-files.mjs';
import { Logger, UserError } from './logger.js';

const log = new Logger('update'); const DAY = 24 * 3600 * 1000;

// Looks when the bot starts and once a day, unless you turn that off. It only looks.
export class UpdateWatcher {
  constructor({ current, find = look, config = releaseConfig() }) { Object.assign(this, { current, find, config, latest: null, problem: null, lookedAt: null, looking: null }); }
  start() { const go = () => { if (loadSettings().updateCheck !== false && this.config.repo) this.look().catch(() => {}); }; setTimeout(go, 3000).unref(); this.timer = setInterval(go, DAY); this.timer.unref(); return this; }
  stop() { clearInterval(this.timer); }
  look() { this.looking ??= this.#look().finally(() => { this.looking = null; }); return this.looking; }
  async #look() {
    try { this.latest = await this.find({ current: this.current, config: this.config }); this.problem = null; if (this.latest.newer) log.info(`Version ${this.latest.version} is out. The Update button is on the page.`); } catch (error) { this.problem = { text: error instanceof UserError ? error.message : 'Looking for updates didn\'t work.', code: error.code }; if (error.code === 'bad_signature') this.latest = null; if (!(error instanceof UserError)) log.error(error.message, error); throw error; } finally { this.lookedAt = Date.now(); }
    return this.latest;
  }
}

export function updateRoutes({ jobs, updates, restart = null, root = paths.root }) {
  const r = express.Router(); const idle = () => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish, or stop it first.`, 'busy'); };
  const now = () => { const { raw, ...latest } = updates.latest ?? {}; const s = readState(root); return { current: updates.current, on: Boolean(updates.config.repo && updates.config.keys.length), daily: loadSettings().updateCheck !== false, latest: updates.latest && latest, problem: updates.problem, lookedAt: updates.lookedAt, looking: Boolean(updates.looking), ready: s?.step === 'ready' ? s.to : null, back: canGoBack(root), result: readResult(root), page: updates.config.page, site: updates.config.site, contact: updates.config.contact, folder: root, yours: path.join(root, '.update', 'changed-by-you') }; };
  r.get('/', (req, res) => { res.json(now()); });
  r.post('/look', async (req, res) => { try { await updates.look(); } catch (error) { if (!(error instanceof UserError)) throw error; } res.json(now()); });
  r.post('/daily', (req, res) => { if (typeof req.body?.on !== 'boolean') throw new UserError('Say on or off.'); saveSettings({ updateCheck: req.body.on }); res.json(now()); });
  // The press names the version the page showed, so you get what you read about.
  r.post('/get', (req, res) => { const { version } = req.body ?? {}; if (!updates.latest?.newer || version !== updates.latest.version) throw new UserError('Reload the page and read what\'s new first.', 'wrong_state'); clearResult(root); res.status(202).json(jobs.start('Getting the update', ['update', 'get', version], { update: version })); });
  const again = (res, text) => { if (!restart) { res.json({ restarting: false, text }); return; } res.json({ restarting: true }); setTimeout(restart, 300); };
  r.post('/install', (req, res) => { idle(); if (readState(root)?.step !== 'ready') throw new UserError('There is no update waiting. Press Update first.', 'wrong_state'); again(res, 'The new version is ready. Close the black window and open EZSetup.bat. It goes in by itself.'); });
  r.post('/back', (req, res) => { idle(); if (!askToGoBack(root)) throw new UserError('There is no earlier version on this PC to go back to.', 'wrong_state'); again(res, 'Close the black window and open EZSetup.bat. The earlier version comes back by itself.'); });
  r.post('/seen', (req, res) => { clearResult(root); res.json(now()); });
  return r;
}
