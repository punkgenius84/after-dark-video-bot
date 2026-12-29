// Your own scripts: how a file without marks is cut into parts, pasting one in, and the folder itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import express from 'express';
import { headingOf } from './ask/talk.js';
import { paths } from './config.js';
import { UserError } from './logger.js';
import { inFolder, keepParts } from './plain-script.js';
import { formatScript, openScript, parseScript, sentences, validateScript } from './script-file.js';

const BULLET = /^(?:[-*\u2022]|\d{1,2}[.)])\s+/; const squeeze = (t) => t.replace(/\s+/g, ' ').trim();
const shownText = (s) => (s.items.length && !s.items.every((i) => s.narration.includes(i)) ? `${s.items.map((i) => `- ${i}`).join('\n')}\n${s.narration}` : s.narration);
export const partsOf = (script) => script.scenes.map((s) => ({ heading: s.heading, text: shownText(s) }));

// parts: [{ heading, text, was }] from the page. was: which part it came from, so what it shows stays with it.
export function withParts(script, parts) {
  if (!Array.isArray(parts) || !parts.length || parts.length > 300) throw new UserError('Keep at least one part.'); const used = new Set(); const scenes = [];
  for (const p of parts) for (const [k, block] of String(p?.text ?? '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).entries()) {
    const old = k === 0 && Number.isInteger(p.was) ? script.scenes[p.was] : null; const text = squeeze(block.split('\n').map((l) => l.trim().replace(BULLET, '')).join(' ')).replace(/\[[^\]]*\]/g, ' ').trim(); if (!text) continue;
    const heading = (k === 0 ? squeeze(String(p.heading ?? '')) : '').slice(0, 90) || headingOf(sentences(text).map((t) => ({ text: t })), { used }); used.add(heading.toLowerCase()); if (old && block === shownText(old)) { scenes.push({ ...old, heading }); continue; }
    const items = old?.items.length && old.items.every((i) => text.includes(i)) ? { items: old.items, marks: old.marks, kind: old.kind } : { items: [], marks: [], kind: scenes.length ? 'statement' : 'title' };
    scenes.push({ narration: text, heading, icon: old?.icon ?? '', big: '', label: '', image: '', clip: '', face: false, columns: [], ...items, ...(old?.big && text.includes(old.big) ? { kind: 'number', big: old.big, label: old.label } : {}) });
  }
  return { ...script, scenes };
}
const slug = (t) => t.normalize('NFKD').replace(/[^\w\s-]+/g, '').trim().replace(/[\s_]+/g, '-').toLowerCase().slice(0, 60).replace(/^-+|-+$/g, '') || 'my-script';

export function scriptRoutes({ openFolder = showFolder, onChange = () => {} } = {}) {
  const r = express.Router(); r.use(express.json({ limit: '1mb' })); const at = (name) => { if (!inFolder(name)) throw new UserError('That script file isn\'t in the scripts folder any more.', 'not_found'); return path.join(paths.scripts, name); };
  const view = (name) => { const { script, plain, left, changed } = openScript(at(name)); return { file: name, plain, changed, title: script.title, left, parts: partsOf(script) }; };
  r.post('/folder', async (req, res) => { fs.mkdirSync(paths.scripts, { recursive: true }); await openFolder(paths.scripts); res.json({ ok: true }); });
  // Pasted words become a file in the folder, exactly as they were pasted.
  r.post('/paste', (req, res) => {
    const text = String(req.body?.text ?? '').replace(/\r\n?/g, '\n'); const name = squeeze(String(req.body?.name ?? '')).slice(0, 100); if (!/[\p{L}\p{N}]/u.test(text)) throw new UserError('Paste the words first.'); if (text.length > 80000) throw new UserError('That is too long for one video. Paste the part you want.'); fs.mkdirSync(paths.scripts, { recursive: true });
    for (let n = 1; n < 200; n += 1) { const file = `${slug(name || text.trim().split('\n')[0].slice(0, 50))}${n > 1 ? `-${n}` : ''}.txt`; const to = path.join(paths.scripts, file); try { fs.writeFileSync(to, text, { flag: 'wx' }); } catch (error) { if (error.code === 'EEXIST') continue; throw error; } try { const { bytes, script, plain } = openScript(to); if (plain && name && name !== script.title) keepParts(bytes, formatScript({ ...script, title: name })); res.json({ file }); } catch (error) { fs.rmSync(to, { force: true }); throw error; } return; }
    throw new UserError('There are many scripts with that name. Give it another one.');
  });
  r.get('/:name', (req, res) => { res.json(view(req.params.name)); });
  r.post('/:name/parts', (req, res) => {
    const { bytes, plain, script } = openScript(at(req.params.name)); if (!plain) throw new UserError('This file says itself where its parts begin. Change the "## " lines in Notepad.', 'wrong_state'); if (req.body?.again === true) { keepParts(bytes, null); onChange(req.params.name); res.json(view(req.params.name)); return; }
    const title = squeeze(String(req.body?.title ?? script.title)).replace(/[<>]/g, '').slice(0, 100); const text = formatScript({ ...withParts(script, req.body?.parts), title: title || script.title }); validateScript(parseScript(text, req.params.name)); keepParts(bytes, text); onChange(req.params.name); res.json(view(req.params.name));
  });
  return r;
}
function showFolder(folder) {
  const [program, args] = process.platform === 'win32' ? ['explorer.exe', [folder]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [folder]]; return new Promise((done, fail) => { const c = spawn(program, args, { detached: true, stdio: 'ignore' }); c.on('error', () => fail(new UserError(`Windows didn't open the folder. It is here: ${folder}`))); c.on('spawn', () => { c.unref(); done(); }); });
}
