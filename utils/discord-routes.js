// The Discord part of Setup. The address goes in and never comes back out.
import express from 'express';
import { loadSettings, saveSettings } from './config.js';
import { askWebhook, hasWebhook, readWebhook, sendTest } from './discord.js';
import { setEnvLine } from './setup-routes.js';
import { UserError } from './logger.js';

export function discordRoutes({ poster, fetchImpl = fetch, writeEnv = setEnvLine }) {
  const r = express.Router(); const now = () => ({ saved: hasWebhook(), on: hasWebhook() && loadSettings().discordPosts === true, name: loadSettings().discordName || null, problem: poster.problem?.text ?? null, posts: poster.rows().map((p) => ({ id: p.youtube_id, title: p.title, state: p.state, note: p.note, at: p.at })) });
  r.get('/', (req, res) => { res.json(now()); });
  r.post('/save', async (req, res) => { const url = readWebhook(req.body?.url); const { name } = await askWebhook(url, { fetchImpl }); writeEnv('DISCORD_WEBHOOK', url); process.env.DISCORD_WEBHOOK = url; poster.problem = null; saveSettings({ discordName: name }); await poster.turnOn(); res.json(now()); });
  r.post('/switch', async (req, res) => { if (req.body?.on === true) await poster.turnOn(); else if (req.body?.on === false) saveSettings({ discordPosts: false }); else throw new UserError('Say on or off.'); res.json(now()); });
  let last = 0; r.post('/test', async (req, res) => { if (Date.now() - last < 5000) throw new UserError('Wait a few seconds between tests.', 'busy'); last = Date.now(); await sendTest({ fetchImpl }); res.json(now()); });
  r.post('/settle', async (req, res) => { if (typeof req.body?.arrived !== 'boolean') throw new UserError('Look in the channel first, then say if it is there.'); await poster.settle(String(req.body.id ?? ''), req.body.arrived); res.json(now()); });
  r.post('/remove', (req, res) => { saveSettings({ discordPosts: false, discordName: '' }); writeEnv('DISCORD_WEBHOOK', ''); process.env.DISCORD_WEBHOOK = ''; poster.problem = null; res.json(now()); });
  return r;
}
