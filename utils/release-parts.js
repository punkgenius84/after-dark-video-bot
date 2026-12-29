// Ties together what a public version needs: updates, the Discord post, and YouTube's consent rules.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { channels } from './channels.js';
import { paths } from './config.js';
import { checkPermission, consentRoutes } from './youtube-consent.js';
import { DiscordPoster } from './discord.js';
import { discordRoutes } from './discord-routes.js';
import { plainPage } from './plain-page.js';
import { dressed } from './skins.js';
import { AutoUpdate, UpdateWatcher, updateRoutes } from './update-routes.js';

// Nothing here goes online before start().
export class ReleaseJobs {
  constructor({ db, current, restart = null, updates = new UpdateWatcher({ current }), poster = new DiscordPoster({ db }) }) { Object.assign(this, { db, restart, updates, poster, auto: null }); }
  start() { this.updates.start(); this.auto?.start(); this.poster.start(); const ask = () => checkPermission({ db: this.db }).catch(() => {}); setTimeout(ask, 60000).unref(); this.daily = setInterval(ask, 86400000); this.daily.unref(); return this; }
  stop() { this.updates.stop(); this.auto?.stop(); this.poster.stop(); clearInterval(this.daily); }
}

export function releaseApi({ db, jobs, release, sharer = null, fetchImpl, writeEnv, root }) {
  const r = express.Router(); const { updates, restart } = release; release.auto = new AutoUpdate({ db, jobs, sharer, updates, restart, root }); r.use('/update', updateRoutes({ jobs, updates, restart, root, auto: release.auto }));
  r.use('/discord', discordRoutes({ poster: release.poster, fetchImpl, writeEnv })); r.use('/youtube-consent', consentRoutes({ db, jobs, fetchImpl })); return r;
}

export function releasePages() {
  const r = express.Router(); const page = path.join(paths.root, 'dashboard'); for (const f of ['release.js', 'release.css']) r.get(`/${f}`, (req, res) => { res.sendFile(path.join(page, f)); });
  // The channels' small pictures, saved at sign-in.
  r.get('/channel-picture/:id', (req, res) => { const c = channels().find((x) => x.id && x.id === req.params.id); if (!c?.picture) { res.status(404).end(); return; } res.sendFile(path.join(paths.config, c.picture)); });
  r.get('/privacy', (req, res) => { res.type('html').send(dressed(plainPage(fs.readFileSync(path.join(paths.root, 'PRIVACY.md'), 'utf8'), { head: '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/release.css"><link rel="stylesheet" href="/skins/all.css">', bodyClass: 'paper', back: '<p><a href="/#setup">Back to Setup</a></p>' }).replace('<html lang="en">', '<html lang="en" data-cat="{{CAT}}" data-skin="{{SKIN}}">'))); });
  return r;
}
