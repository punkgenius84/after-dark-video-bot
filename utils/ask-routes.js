// The page's side of "hey AI": your recording comes in, and the list of what you asked for is
// shown, changed and sent on. index.js checks the key before anything gets to askApi. Nothing
// here can approve, upload or spend.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { loadSettings, paths } from './config.js';
import { Logger, UserError } from './logger.js';
import { isLook } from './looks.js';
import { touchyScenes } from './footage-rules.js';
import { mediaItem } from './media.js';
import { soundArgs } from './sound-choices.js';
import { contextOf } from '../agents/talk-agent.js';
import { add, change, drop, linesOfTalk, loadList, needsYou, saveList, sayAsk, anew } from './ask/list.js';
import { fill, optionThumb, pickLine, pickOther } from './ask/fill.js';
import { previewOf, whereIs } from './ask/preview.js';
import { aboutRecording, mustHear, takesHome, talkWords, tidyTakes } from './ask/record.js';
import { listenerSize, missingListeners } from './ask/hear.js';
import { addOwn, forgetOwn, ownPrices } from './ask/old-prices.js';
import { channelArgs } from './made-for.js';

const log = new Logger('ask'); const MOST = 4 * 1024 ** 3; const NAME = /^[0-9a-f]{16}\.rec$/;
export function askParts({ db, jobs, more = {} }) {
  const api = express.Router(); const files = express.Router(); const busy = new Map(); tidyTakes(); let line = Promise.resolve();
  const video = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; }; const listOf = (v) => { const l = loadList(v.folder); if (!l) throw new UserError('That video has no "hey AI" list.', 'not_found'); return l; };
  const open = (id) => { const v = video(id); if (v.details?.choose !== 'asks' || !['waiting', 'failed'].includes(v.status)) throw new UserError('Press Change this list first.', 'wrong_state'); if (jobs.current?.video === v.id) throw new UserError('That video is being made right now.', 'busy'); return { v, list: listOf(v) }; };
  const one = (list, aid) => { const a = list.asks.find((x) => x.id === aid); if (!a) throw new UserError('That one is gone from the list. Reload the page.', 'not_found'); return a; };
  // Gets one thing at a time, in the background. If you change it meanwhile, the old answer is dropped.
  const key = (v, a) => `${v.id}/${a.id}`; const get = (v, a, work = fill) => {
    const k = key(v, a); const turn = Symbol(k); busy.set(k, turn); line = line.then(async () => { if (busy.get(k) !== turn) return; const l = loadList(v.folder); const now = l?.asks.find((x) => x.id === a.id); if (!now) { busy.delete(k); return; } const got = await work(now, contextOf(v, l, more)); if (busy.get(k) !== turn) return; busy.delete(k); const latest = loadList(v.folder); const mine = latest?.asks.find((x) => x.id === a.id); if (mine) { mine.got = got; saveList(v.folder, latest); } }).catch((error) => { log.error(error.message, error); if (busy.get(k) === turn) busy.delete(k); const l = loadList(v.folder); const mine = l?.asks.find((x) => x.id === a.id); if (mine && !mine.got) { mine.got = { problem: 'That didn\'t work this time. Try it again.' }; saveList(v.folder, l); } });
  };
  const lines = (v, list) => (list.kind === 'typed' ? v.details?.plan?.script?.scenes.flatMap((s, scene) => { let word = 0; return s.narration.split(/(?<=[.!?]["”]?)\s+/).map((text) => { word += text.split(/\s+/).filter(Boolean).length; return { after: { scene, word }, text, ...(word === text.split(/\s+/).length ? { heading: s.heading } : {}) }; }); }) ?? [] : linesOfTalk(talkWords(v.folder)?.words ?? [], list.asks));
  function show(v, list) {
    const words = list.kind === 'typed' ? null : talkWords(v.folder)?.words ?? []; const can = v.details?.choose === 'asks' && ['waiting', 'failed'].includes(v.status); if (can) for (const a of list.asks) if (['on', 'maybe'].includes(a.state) && !a.got && !busy.has(key(v, a))) get(v, a);
    const pick = ({ scene, options, ...g }) => ({ ...g, thumb: Boolean(g.thumb), look: scene ? crypto.createHash('sha256').update(JSON.stringify(scene)).digest('hex').slice(0, 12) : null, options: options?.map((o) => ({ title: o.title, by: o.by, page: o.page, site: o.site })) ?? null, kind: scene?.kind ?? null });
    const spotOf = (a) => (a.spot ? a.spot.scene * 1e5 + a.spot.word : a.by === 'said' && !a.moved ? a.from : a.after + 0.5);
    return { kind: list.kind, format: list.format, title: list.title, extra: list.extra ?? 0, careful: list.careful, can, again: !can && v.status === 'draft' && fs.existsSync(path.join(v.folder, 'plan.json')), finished: Boolean(v.details?.finished), lines: can ? lines(v, list) : [], needs: needsYou(list), own: ownPrices(),
      asks: list.asks.filter((a) => a.state !== 'cut').sort((a, b) => spotOf(a) - spotOf(b)).map((a) => ({ id: a.id, by: a.by, state: a.state, text: a.text, heard: a.heard, line: a.line, says: sayAsk(a.want), want: a.want, full: a.full, side: a.side ?? null, size: a.size ?? null, put: list.kind === 'video' && a.got?.scene && a.full !== true ? whereIs(v.folder, a) : null, seconds: a.seconds, why: a.why, unclear: a.unclear ?? false, ok: a.ok ?? false, at: words?.[a.by === 'said' ? a.from : a.after]?.start ?? null, spot: a.spot ?? null, after: a.after ?? null, getting: busy.has(key(v, a)), got: a.got ? pick(a.got) : null, ...(a.by === 'said' && words && (a.unclear || can) ? { words: words.slice(a.first, Math.min(words.length, a.to + 14)).map((w) => w.text), end: a.to - a.first, first: a.first } : {}) })) };
  }
  const answer = (res, v) => res.json(show(v, listOf(v)));

  /* a recording comes in */
  api.get('/talk', (req, res) => { const missing = missingListeners(); res.json({ missing: missing.length, megabytes: missing.length ? listenerSize() : 0, prices: ownPrices() }); });
  api.post('/talk/take', async (req, res) => {
    if (req.get('Content-Type') !== 'application/octet-stream') throw new UserError('Send the file as it is.'); const length = Number(req.get('Content-Length') ?? 0); const name = `${crypto.randomBytes(8).toString('hex')}.rec`; const file = path.join(takesHome(), name); fs.mkdirSync(takesHome(), { recursive: true }); const big = () => new UserError('That file is over 4 GB. Cut it in parts first.', 'too_big');
    try { if (length > MOST) throw big(); const { bavail, bsize } = fs.statfsSync(takesHome()); if (length * 2.5 > bavail * bsize) throw new UserError('There isn\'t enough room on this PC for that file. Free some space first.', 'no_space'); let bytes = 0; await pipeline(req.iterator({ destroyOnReturn: false }), async function* watch(chunks) { for await (const c of chunks) { bytes += c.length; if (bytes > MOST) throw big(); yield c; } }, fs.createWriteStream(file)); if (!bytes) throw new UserError('That file is empty.', 'bad_media'); const about = await aboutRecording(file); await mustHear(file, about.kind); res.json({ take: name, video: about.video, seconds: about.seconds }); }
    catch (error) { fs.rmSync(file, { force: true }); if (req.destroyed && !req.complete) return; if (!req.complete) { if (length > 0 && length <= MOST) { req.resume(); await once(req, 'end').catch(() => {}); } else res.set('Connection', 'close'); } throw error; }
  });
  api.post('/talk', (req, res) => {
    const { take, title, name, format, theme, footage, sound, channel } = req.body ?? {}; if (!NAME.test(take ?? '') || !fs.existsSync(path.join(takesHome(), take))) throw new UserError('Record something or pick a file first.'); if (format && !['wide', 'short'].includes(format)) throw new UserError('Pick a shape first.'); if (theme && !isLook(theme)) throw new UserError('Pick a look first.'); const called = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const args = ['talk', path.join(takesHome(), take), ...(called ? [`--title=${called}`] : []), ...(name ? [`--name=${String(name).slice(0, 120)}`] : []), ...(format ? [`--format=${format}`] : []), ...(theme ? [`--theme=${theme}`] : []), ...(footage ? [`--footage=${footage === 'off' ? 'off' : 'on'}`] : []), ...soundArgs(sound), ...channelArgs(channel)]; res.status(202).json(jobs.start('Making a video', args, { title: called || 'Your recording', talk: true, format: format ?? null }));
  });

  /* the list */
  api.get('/videos/:id/asks', (req, res) => { const v = video(req.params.id); answer(res, v); });
  api.post('/videos/:id/asks', (req, res) => { const { v, list } = open(req.params.id); const a = add(list, { text: req.body?.text, after: req.body?.after }, { words: list.kind === 'typed' ? null : talkWords(v.folder)?.words }); saveList(v.folder, list); get(v, a); answer(res, v); });
  api.post('/videos/:id/asks/title', (req, res) => { const { v, list } = open(req.params.id); const t = String(req.body?.title ?? '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 100) throw new UserError('Type a title of 100 letters at most.'); list.title = t; saveList(v.folder, list); db.update(v.id, { title: t }); answer(res, v); });
  api.post('/videos/:id/asks/make', (req, res) => { const { v, list } = open(req.params.id); if ([...busy.keys()].some((k) => k.startsWith(`${v.id}/`))) throw new UserError('It is still getting something. Give it a moment.', 'busy'); const left = needsYou(list); if (left.length) throw new UserError(`${left.length === 1 ? 'One thing still needs' : `${left.length} things still need`} you. ${left[0].why}`, 'needs_answer'); const { plan } = v.details; res.status(202).json(jobs.start('Making a video', ['asked', v.id], { title: list.title, video: v.id, written: true, talk: plan.asks !== 'typed', face: plan.face && plan.face !== 'off' ? plan.face : null, format: list.format })); });
  // A finished draft goes back to its list. The finished file stays until the new one is made.
  api.post('/videos/:id/asks/reopen', (req, res) => { const v = video(req.params.id); let plan; try { plan = JSON.parse(fs.readFileSync(path.join(v.folder, 'plan.json'), 'utf8')); } catch { throw new UserError('That video can\'t be changed any more.', 'wrong_state'); } if (jobs.current?.video === v.id) throw new UserError('That video is being worked on right now.', 'busy'); if (v.status !== 'draft' || !db.move(v.id, 'draft', 'waiting')) throw new UserError('Only a draft can be changed. This one is approved or on YouTube already.', 'wrong_state'); if (!loadList(v.folder)) { plan.asks = 'typed'; saveList(v.folder, { version: 1, kind: 'typed', format: plan.format, title: plan.script.title, careful: touchyScenes(plan.script).every(Boolean), scenes: plan.script.scenes.map((s) => ({ heading: s.heading, words: s.narration.split(/\s+/).filter(Boolean).length })), asks: [] }); } answer(res, db.update(v.id, { details: { ...v.details, plan, choose: 'asks', finished: true } })); });
  api.post('/videos/:id/asks/close', (req, res) => { const { v } = open(req.params.id); if (!v.details.finished || !fs.existsSync(path.join(v.folder, 'video.mp4'))) throw new UserError('There is no finished video to go back to.', 'wrong_state'); const { plan: _, choose: __, finished: ___, ...details } = v.details; db.update(v.id, { status: 'draft', details, error: null }); res.json({ ok: true }); });
  api.post('/videos/:id/asks/:aid', async (req, res) => {
    const { v, list } = open(req.params.id); const a = one(list, req.params.aid); const b = req.body ?? {}; const ctx = contextOf(v, list, more); const words = list.kind === 'typed' ? null : talkWords(v.folder)?.words; const save = () => { const l = loadList(v.folder); const i = l.asks.findIndex((x) => x.id === a.id); if (i < 0) return; l.asks[i] = a; saveList(v.folder, l); };
    if (b.other !== undefined) { a.got = await pickOther(a, Number(b.other), ctx); save(); } else if (b.words !== undefined) { a.got = await pickLine(a, String(b.words), ctx); delete a.ok; save(); } else if (b.again === true) { anew(a); saveList(v.folder, list); get(v, a); } else if (b.drop === true) { drop(list, a.id); busy.delete(key(v, a)); saveList(v.folder, list); }
    else if (b.url !== undefined) { if (a.want.kind !== 'page' || !URL.canParse(String(b.url)) || !/^https?:$/.test(new URL(String(b.url)).protocol)) throw new UserError('Paste the whole address of the page, starting with https://'); a.want = { ...a.want, url: new URL(String(b.url)).href }; delete a.want.open; a.got = null; saveList(v.folder, list); get(v, a); }
    else if (b.own !== undefined) { const m = mediaItem(String(b.own)); if (!m) throw new UserError('That file is gone.', 'not_found'); a.want = { kind: 'own', about: m.name, type: m.kind, id: m.id }; a.got = null; saveList(v.folder, list); get(v, a); }
    else { const again = change(list, a.id, b, { words }); saveList(v.folder, list); if (again) get(v, again); } answer(res, v);
  });

  /* your own price list */
  api.post('/talk/prices', (req, res) => { const { coin, text, from } = req.body ?? {}; addOwn({ coin, text: String(text ?? ''), from }); res.json({ prices: ownPrices() }); }); api.post('/talk/prices/forget', (req, res) => { forgetOwn(req.body?.coin); res.json({ prices: ownPrices() }); });

  /* pictures, without the key like every other picture of the page */
  const mine = (req) => { const v = video(req.params.id); return { v, a: one(listOf(v), req.params.aid) }; }; const still = (res, buffer) => { res.type(buffer[0] === 0x89 ? 'png' : buffer[0] === 0x52 ? 'webp' : 'jpeg').send(buffer); };
  files.get('/asks/:id/:aid/thumb', (req, res) => { const { v, a } = mine(req); const t = a.got?.thumb; if (!t || !/^asks\/a\d+\/[\w-]+\.\w+$/.test(t)) throw new UserError('No such picture.', 'not_found'); res.sendFile(t, { root: v.folder, dotfiles: 'allow' }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That file isn\'t there.' }); }); });
  files.get('/asks/:id/:aid/look', async (req, res) => { const { v, a } = mine(req); still(res, await previewOf(v, listOf(v), a, v.details?.plan)); });
  files.get('/asks/:id/:aid/option/:n', async (req, res) => { const { v, a } = mine(req); still(res, Buffer.from(await optionThumb(a, Number(req.params.n), contextOf(v, listOf(v), more)))); });
  for (const f of ['ask.js', 'ask.css']) files.get(`/${f}`, (req, res) => { res.sendFile(path.join(paths.root, 'dashboard', f)); });
  return { api, files };
}
