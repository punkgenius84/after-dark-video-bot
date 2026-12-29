// "Change it": what a video was made with goes back onto the Make page, so its choices can be
// changed and it can be made again. The choices lie beside the video, in choices.json. A new video
// comes out of it, and the old one stays until its owner deletes it. A recording with a "hey AI"
// list is the exception: there the list opens again, dressed the new way.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, writeJsonFile } from './config.js';
import { UserError } from './logger.js';
import { AUTO, colorsOf, isLook } from './looks.js';
import { variantOf } from './looks/vary.js';
import { parseScript } from './script-file.js';
import { guessSeconds } from './timeline.js';
import { checkSound, soundFor } from './sound-choices.js';
import { paceOf } from './pace.js';
import { mediaItem } from './media.js';
import { withVoice } from './tts.js';
import { loadList, saveList } from './ask/list.js';
import { talkWords } from './ask/record.js';
import { mainFile, mineFile, reactOf } from './react.js';

const FILE = 'choices.json'; const EDITED = 'script-changed.md'; const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const choicesOf = (video) => read(path.join(video.folder, FILE));
export function keepChoices(video, choices) { fs.mkdirSync(video.folder, { recursive: true }); writeJsonFile(path.join(video.folder, FILE), Object.fromEntries(Object.entries(choices).filter(([, v]) => v !== undefined && v !== null && v !== ''))); }
const wordsFile = (v) => { const f = path.join(v.folder, 'script.md'); return fs.existsSync(f) ? f : null; };

// Everything the Make page needs to fill itself in. "no" says why it can't be changed, in one sentence.
export function aboutChange(v, { settings = loadSettings() } = {}) {
  const d = v.details ?? {}; const no = (text, more = {}) => ({ id: v.id, title: v.title, no: text, ...more });
  if (d.from) return no('This Short is cut out of a longer video. Open that one to cut it another way.', { open: d.from.id });
  const react = reactOf(v.folder); const plan = d.plan ?? read(path.join(v.folder, 'plan.json')); const made = choicesOf(v) ?? {}; const list = loadList(v.folder); const h = plan ?? d.how ?? d;
  const heard = made.sound ?? plan?.sound; let sound; try { sound = soundFor(settings, heard); } catch { sound = soundFor(settings, { ...heard, music: 'auto' }); } // a song that was deleted
  const look = { format: h.format ?? made.format ?? settings.format, theme: isLook(h.theme) ? h.theme : settings.theme, voice: plan?.voice ?? made.voice ?? d.how?.voice ?? null, face: h.face && h.face !== 'off' ? h.face : 'off', footage: h.footage === 'off' || (h.footage === undefined && !d.footage) ? 'off' : 'on', sound };
  const base = { id: v.id, title: v.title, status: v.status, ...look, topic: made.topic ?? d.trend?.subject ?? '', take: made.take ?? '', pages: made.pages ?? [], length: made.length ?? null };
  if (v.status === 'failed' && !list && !react && !wordsFile(v)) return no(/recording/i.test(d.step ?? '') || d.step === 'Listening to you' ? 'It stopped before it had listened to all of your recording, so there is nothing to change yet. Pick the recording again.' : 'It stopped before there was anything to change. Start it again on Make.');
  if (list) { if (list.kind !== 'typed' && !talkWords(v.folder)) return no('Your recording isn\'t in this video\'s folder any more. Pick the recording again.'); if (['approved', 'uploading', 'uploaded'].includes(v.status)) return no(v.status === 'approved' ? 'You approved this one. Press "Take my approval back" first, then change it.' : 'This one is made from your recording and it\'s on YouTube already, so it stays as it is. Record it again for a new one.'); if (!plan) return no('What this video was made with is gone, so it can\'t be changed any more.'); return { ...base, kind: 'talk', film: list.kind === 'video', typed: list.kind === 'typed', seconds: list.seconds ?? null }; }
  if (react) { if (!fs.existsSync(mainFile(v.folder)) || !fs.existsSync(mineFile(v.folder))) return no('The two videos of this reaction aren\'t both in its folder any more. Make it again on Make.'); return { ...base, kind: 'react', format: react.format, title: v.title, react, seconds: react.me.seconds }; }
  const over = plan?.media?.over ?? made.media?.over; if (over) { const here = Boolean(over.id && mediaItem(over.id)); return { ...base, kind: 'over', over, gone: !here, script: made.script ?? null, title: over.title ?? v.title }; }
  const file = wordsFile(v); if (!file) return no('The script of this video is gone, so it can\'t be made again.'); const text = fs.readFileSync(file, 'utf8'); let script; try { script = parseScript(text, 'script.md'); } catch { return no('The script of this video can\'t be read any more.'); }
  const own = made.from === 'script' || (!made.from && v.written_by === 'you'); const there = made.script && fs.existsSync(path.join(paths.scripts, made.script)) ? made.script : null;
  return { ...base, kind: own ? 'script' : 'topic', script: there, text, scenes: script.scenes.length, seconds: Math.round(guessSeconds(script, paceOf(settings))) };
}

// The words of that video, as they are or as you changed them just now.
export function scriptAgain(v, text) {
  const file = wordsFile(v); if (!file) throw new UserError('The script of this video is gone, so it can\'t be made again.', 'not_found'); if (typeof text !== 'string' || text.replace(/\r\n/g, '\n').trim() === fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()) return file;
  if (text.length > 80000) throw new UserError('That is too long for one video.'); parseScript(text, 'your words'); /* says what is wrong with it */ const to = path.join(v.folder, EDITED); fs.writeFileSync(to, text); return to;
}

export function changeRoutes({ db, jobs }) {
  const r = express.Router(); const need = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
  const idle = (v) => { if (v.status === 'making' || jobs.current?.video === v.id) throw new UserError(jobs.current?.kind === 'Uploading' ? 'It\'s on its way to YouTube right now. Wait until that is done.' : 'The bot is working on that video. Press Stop first.', 'busy'); return v; };
  r.get('/videos/:id/choices', (req, res) => { res.json(aboutChange(idle(need(req.params.id)))); });
  // A recording, or a script with "hey AI" in it: what you asked for stays, only the look and the sound change.
  r.post('/videos/:id/choices', (req, res) => {
    const v = idle(need(req.params.id)); const now = aboutChange(v); if (now.no) throw new UserError(now.no, 'wrong_state'); if (now.kind !== 'talk') throw new UserError('Change that one on Make.', 'wrong_state');
    const { theme, footage, sound, format, voice } = req.body ?? {}; const settings = loadSettings(); if (theme !== undefined && !isLook(theme)) throw new UserError('Pick a look from the list.'); if (format !== undefined && !['wide', 'short'].includes(format)) throw new UserError('Pick a shape first.'); if (now.typed && voice) withVoice(settings, voice);
    const plan = v.details?.plan ?? read(path.join(v.folder, 'plan.json')); const heard = soundFor(settings, { ...plan.sound, ...checkSound(sound) }); const next = { ...plan, sound: heard, ...(format ? { format } : {}), ...(footage && !now.film ? { footage: footage === 'off' ? 'off' : 'on' } : {}), ...(now.typed && voice ? { voice } : {}) };
    if (theme && theme !== AUTO && theme !== plan.theme) Object.assign(next, { theme, colors: colorsOf({ ...settings, theme }), variant: variantOf(v.title, new Date()), lookWhy: undefined });
    const list = loadList(v.folder); if (format && list.format !== format) { list.format = format; saveList(v.folder, list); }
    if (v.status === 'draft') { const { plan: _, choose: __, ...details } = v.details; if (!db.move(v.id, 'draft', 'waiting')) throw new UserError('That video changed a moment ago. Look at it again.', 'wrong_state'); db.update(v.id, { details: { ...details, plan: next, choose: 'asks', finished: true }, error: null }); } else db.update(v.id, { details: { ...v.details, plan: next, choose: 'asks' } });
    res.json({ ok: true });
  });
  return r;
}
