// The skins of these pages (not of the videos). The list is dashboard/skins/skins.json.
import fs from 'node:fs'; import path from 'node:path'; import express from 'express';
import { loadSettings, saveSettings, paths } from './config.js';
import { markOf } from './desktop-icon.js'; import { UserError } from './logger.js';

const dir = () => path.join(paths.root, 'dashboard', 'skins');
const { first, categories } = JSON.parse(fs.readFileSync(path.join(dir(), 'skins.json'), 'utf8'));
const IDS = new Set(categories.flatMap((c) => c.skins.map((s) => s.id)));
export const FIRST_SKIN = first;
export const realSkin = (id) => (IDS.has(id) ? id : first); // a skin that is gone, or a typing mistake in the file
// Also names the icon by its content, so a browser that kept an older one asks again.
// Fills in <html data-cat="{{CAT}}" data-skin="{{SKIN}}">, so the page never flashes another color first.
export function dressed(html, id = loadSettings().skin) { const skin = realSkin(id); return html.replaceAll('{{SKIN}}', skin).replaceAll('{{ICON}}', markOf()).replaceAll('{{CAT}}', skin.replace(/-\d+$/, '')); }

export function skinFiles() {
  const r = express.Router(); const send = (where, name, ok, res) => { const file = path.join(dir(), where, name); if (!ok.test(name) || !fs.existsSync(file)) throw new UserError('No such file.', 'not_found'); res.set('Cache-Control', 'no-cache'); res.sendFile(file); };
  r.get('/art/:name', (req, res) => send('art', req.params.name, /^[a-z0-9-]+\.(?:svg|webp)$/, res)); r.get('/fonts/:name', (req, res) => send('fonts', req.params.name, /^[A-Za-z0-9-]+\.(?:woff2|otf)$/, res)); r.get('/all.css', (req, res) => send('', 'all.css', /^all\.css$/, res)); return r;
}
export function skinApi() {
  const r = express.Router(); r.get('/', (req, res) => { res.json({ skin: realSkin(loadSettings().skin), first, categories }); });
  r.post('/', (req, res) => { const id = req.body?.skin; if (typeof id !== 'string' || !IDS.has(id)) throw new UserError('Pick one of the skins on the page.', 'bad_request'); saveSettings({ skin: id }); res.json({ skin: id }); }); return r;
}
