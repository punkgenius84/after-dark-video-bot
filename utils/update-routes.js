// The page's side of updates: what is new, putting it in by itself, the one button, and going back.
import express from 'express';
import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, saveSettings, writeJsonFile } from './config.js';
import { alive } from './lock.js';
import { look, newer, releaseConfig } from './update.js';
import { askToGoBack, canGoBack, clearResult, readResult, readState } from './update-files.mjs';
import { currentWeek, uploadsAsked } from './week.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('update'); const SECOND = 1000; const MINUTE = 60 * SECOND; const HOUR = 60 * MINUTE; const DAY = 24 * HOUR; const KIND = 'Getting the update';
export const looksItself = (s = loadSettings()) => s.updateCheck !== false; export const goesItself = (s = loadSettings()) => looksItself(s) && s.updateAuto !== false;

// Looks when the bot starts, and every hour when new versions go in by themselves (once a day when they don't). It only looks.
export class UpdateWatcher {
  constructor({ current, find = look, config = releaseConfig() }) { Object.assign(this, { current, find, config, latest: null, problem: null, lookedAt: null, looking: null, told: null }); }
  start() { const go = () => { try { if (looksItself() && this.config.repo && (goesItself() || !this.lookedAt || Date.now() - this.lookedAt > DAY - MINUTE)) this.look({ quiet: true }).catch(() => {}); } catch (error) { log.error(error.message, error); } }; setTimeout(go, 3000).unref(); this.timer = setInterval(go, HOUR); this.timer.unref(); return this; }
  stop() { clearInterval(this.timer); }
  // quiet: nobody asked for this look, so no internet is nothing to talk about.
  look({ quiet = false } = {}) { this.looking ??= this.#look(quiet).finally(() => { this.looking = null; }); return this.looking; }
  async #look(quiet) {
    try { this.latest = await this.find({ current: this.current, config: this.config }); this.problem = null; if (this.latest.newer && this.told !== this.latest.version) { this.told = this.latest.version; log.info(`Version ${this.latest.version} is out. You have ${this.current}.`); } } catch (error) { this.problem = quiet && error.code === 'offline' ? null : { text: error instanceof UserError ? error.message : 'Looking for updates didn\'t work.', code: error.code }; if (error.code === 'bad_signature') this.latest = null; if (!(error instanceof UserError)) log.error(error.message, error); throw error; } finally { this.lookedAt = Date.now(); }
    return this.latest;
  }
}

// What became of each version on this PC, so none is put in by itself twice. It is kept in the
// .update folder, which stays when a version goes in or comes back.
const bookOf = (root) => path.join(root, '.update', 'by-itself.json');
export function tried(root) { try { const t = JSON.parse(fs.readFileSync(bookOf(root), 'utf8')).tried; return t && typeof t === 'object' ? t : {}; } catch { return {}; } }
function note(root, version, step, more = {}) { const t = tried(root); delete t[version]; writeJsonFile(bookOf(root), { tried: Object.fromEntries([...Object.entries(t), [version, { step, at: Date.now(), ...more }]].slice(-20)) }); }
const dueSoon = () => [...cron.getTasks().values()].some((t) => { const at = t.getNextRun?.()?.getTime(); return at && at - Date.now() < 3 * MINUTE; });

// Gets a new version and puts it in without a press. It starts the same job the button starts, so
// every check of the button is made here too: the signature, the size, the hash and the trial start.
// The bot starts again by itself only in the first minutes after it was opened, with nothing running
// or due, and when each open page says that nobody typed, recorded or pressed something. At any other
// time the version waits, and EZSetup.bat puts it in the next time the bot is opened.
export class AutoUpdate {
  constructor({ updates, jobs, db = null, sharer = null, restart = null, root = paths.root, now = Date.now, settings = loadSettings, due = dueSoon, making = path.join(paths.data, 'making.lock') }) { Object.assign(this, { updates, jobs, db, sharer, restart, root, now, settings, due, making, pages: new Map(), began: null, done: null, left: null, waits: null, off: false, going: false }); }
  start(every = 2 * SECOND) { this.began = this.now(); this.#safely(() => this.#learn()); this.timer = setInterval(() => this.tick(), every); this.timer.unref?.(); return this; }
  stop() { clearInterval(this.timer); this.off = true; }
  // Without its notes it could go round in circles, so when something breaks here it stops for this time.
  #safely(work) { try { return work(); } catch (error) { if (error.code === 'busy') return null; this.off = true; log.error(`Updates don't go in by themselves this time: ${error.message}`, error); return null; } }

  tick() {
    if (this.off || this.going || this.began === null) return; this.#safely(() => {
      this.#settle(); if (!this.able()) return; const version = this.#wants(); if (version) { if (!this.pages.size && this.now() - this.began >= 20 * SECOND) { this.#go(version); this.restart(); } return; }
      const got = this.ready(); if (got && this.waits !== got && !this.early()) { this.waits = got; log.info(`Version ${got} is ready. It goes in the next time you open the bot, or press the button on its page.`); } this.#get();
    });
  }
  able() { const { config } = this.updates; return Boolean(goesItself(this.settings()) && config.repo && config.keys.length && !fs.existsSync(path.join(this.root, '.git'))); }
  ready() { const s = readState(this.root); return s?.step === 'ready' ? s.to : null; }
  early() { return this.began !== null && Boolean(this.restart) && this.now() - this.began < 10 * MINUTE; }
  // One try for each version. A download that was cut off because you closed the bot may start over, three times at most.
  #may(version) { const t = tried(this.root)[version]; return !t || (t.step === 'getting' && t.times < 3); }
  // Went wrong, or you went back from it: then only your press puts that version in.
  #learn() { const r = readResult(this.root); if (r?.to && ['failed', 'undone'].includes(r.what)) note(this.root, r.to, r.what === 'undone' ? 'back' : 'failed', { why: String(r.text ?? '').slice(0, 300) }); }
  #settle() {
    const l = this.jobs.last; if (!l || l === this.done || l.kind !== KIND || !l.update) return; this.done = l;
    if (l.error) { note(this.root, l.update, 'failed', { why: String(l.error).slice(0, 300) }); if (l.auto) log.warn(`Version ${l.update} wasn't put in, and you still have ${this.updates.current}. ${l.error} I won't try that version again by myself. The Update button on the page still can.`); } else if (l.stopped) this.left = l.update; else note(this.root, l.update, 'ready');
  }
  #get() {
    const u = this.updates.latest; if (!u?.newer || !u.nodeOk || this.left === u.version || this.ready() === u.version || readState(this.root)?.asked || !this.#may(u.version)) return;
    // A video that stopped keeps its line and its buttons at the top, and a recording gets the whole PC.
    if (this.jobs.current || this.sharer?.busy() || this.#makingElsewhere() || (this.jobs.last?.error && this.jobs.last.kind !== KIND) || [...this.pages.values()].some((p) => p.recording)) return;
    note(this.root, u.version, 'getting', { times: (tried(this.root)[u.version]?.times ?? 0) + 1 }); this.jobs.start(KIND, ['update', 'get', u.version], { update: u.version, auto: true });
    log.info(`Getting version ${u.version} and checking it. ${this.early() ? 'Then the bot starts again by itself. That takes a minute or two.' : 'You can go on working.'}`);
  }
  #makingElsewhere() { try { return alive(Number(fs.readFileSync(this.making, 'utf8'))); } catch { return false; } }
  // What a restart would get in the way of.
  held() { return Boolean(this.jobs.current || this.sharer?.busy() || this.#makingElsewhere() || (this.db && (currentWeek(this.db)?.state === 'making' || uploadsAsked(this.db).length)) || this.due()); }
  #wants() {
    if (!this.early() || !this.able()) return null; const version = this.ready(); if (!version || !newer(version, this.updates.current) || ['put', 'failed', 'back'].includes(tried(this.root)[version]?.step)) return null;
    const u = this.updates.latest; if (u?.newer && newer(u.version, version) && this.#may(u.version)) return null; return this.held() ? null : version;
  }
  // Written down before it happens, so it can't happen twice.
  #go(version) { note(this.root, version, 'put'); this.going = true; log.info(`Putting in version ${version}. The bot starts again by itself.`); }

  // Each open page says every few seconds if somebody is in the middle of something. One that went silent
  // without saying goodbye counts as busy. Returns the version when that page's bot is about to start again.
  hear(id, { busy = true, recording = false, bye = false } = {}) {
    if (bye) { this.pages.delete(id); return null; } this.pages.set(id, { at: this.now(), busy: busy !== false, recording: recording === true }); if (this.off || this.going) return null;
    return this.#safely(() => { this.#settle(); const version = [...this.pages.values()].every((p) => !p.busy && this.now() - p.at <= 15 * SECOND) ? this.#wants() : null; if (version) this.#go(version); return version; });
  }
  // For the page: what happens next, and what became of this version before.
  about() {
    const u = this.updates.latest; const t = u?.newer ? tried(this.root)[u.version] : null; const on = this.began !== null && !this.off && this.able();
    return { soon: on && this.early(), next: Boolean(on && u?.newer && u.nodeOk && this.left !== u.version && this.ready() !== u.version && this.#may(u.version)), was: ['failed', 'back'].includes(t?.step) ? t.step : null, why: t?.step === 'failed' ? t.why ?? '' : '' };
  }
}

export function updateRoutes({ jobs, updates, restart = null, root = paths.root, auto = new AutoUpdate({ jobs, updates, restart, root }) }) {
  const r = express.Router(); const idle = () => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish, or stop it first.`, 'busy'); };
  const now = () => { const { raw, ...latest } = updates.latest ?? {}; const s = readState(root); return { current: updates.current, on: Boolean(updates.config.repo && updates.config.keys.length), daily: looksItself(), auto: goesItself(), restarts: Boolean(restart), itself: auto.about(), latest: updates.latest && latest, problem: updates.problem, lookedAt: updates.lookedAt, looking: Boolean(updates.looking), ready: s?.step === 'ready' ? s.to : null, back: canGoBack(root), result: readResult(root), page: updates.config.page, site: updates.config.site, contact: updates.config.contact, folder: root, yours: path.join(root, '.update', 'changed-by-you') }; };
  r.get('/', (req, res) => { res.json(now()); });
  r.post('/look', async (req, res) => { try { await updates.look(); } catch (error) { if (!(error instanceof UserError)) throw error; } res.json(now()); });
  r.post('/daily', (req, res) => { if (typeof req.body?.on !== 'boolean') throw new UserError('Say on or off.'); saveSettings({ updateCheck: req.body.on }); res.json(now()); });
  r.post('/auto', (req, res) => { if (typeof req.body?.on !== 'boolean') throw new UserError('Say on or off.'); saveSettings({ updateAuto: req.body.on }); res.json(now()); });
  // An open page says if somebody is busy on it. When a version goes in, that page hears it first.
  r.post('/here', (req, res) => { const { id, ...said } = req.body ?? {}; if (typeof id !== 'string' || !/^[\w-]{8,40}$/.test(id)) throw new UserError('Reload the page.'); const going = auto.hear(id, said); if (going) res.once('close', restart); res.json({ going, ready: auto.ready() }); });
  // The press names the version the page showed, so you get what you read about.
  r.post('/get', (req, res) => { const { version } = req.body ?? {}; if (!updates.latest?.newer || version !== updates.latest.version) throw new UserError('Reload the page and read what\'s new first.', 'wrong_state'); clearResult(root); res.status(202).json(jobs.start(KIND, ['update', 'get', version], { update: version })); });
  const again = (res, text) => { if (!restart) { res.json({ restarting: false, text }); return; } res.json({ restarting: true }); setTimeout(restart, 300); };
  r.post('/install', (req, res) => { idle(); if (readState(root)?.step !== 'ready') throw new UserError('There is no update waiting. Press Update first.', 'wrong_state'); again(res, 'The new version is ready. Close the black window and open EZSetup.bat. It goes in by itself.'); });
  r.post('/back', (req, res) => { idle(); if (!askToGoBack(root)) throw new UserError('There is no earlier version on this PC to go back to.', 'wrong_state'); note(root, updates.current, 'back'); again(res, 'Close the black window and open EZSetup.bat. The earlier version comes back by itself.'); });
  r.post('/seen', (req, res) => { clearResult(root); res.json(now()); });
  return r;
}
