// What the Trends page can do. It fills a list, and one press starts a draft. It can't approve or upload anything.
import express from 'express';
import { loadSettings, saveSettings } from './config.js';
import { checkPages, checkSubject, checkTake, cleanTopics, findTrends, forgetNames, forgetOld, FRESH, listTrends, MAX_TOPICS, suggestFromChannel } from './trends.js';
import { canMake } from './trend-make.js';
import { findRow, listTop, lookTop } from './top-videos.js';
import { checkEdits, dropTranscript, keepTranscript, readFormat, readTranscript } from './viral-format.js';
import { isLook } from './looks.js';
import { FACES } from './faces.js';
import { withVoice } from './tts.js';
import { getAuth } from './youtube-auth.js';
import { UserError } from './logger.js';
import { checkLength } from './lengths.js';
import { soundArgs } from './sound-choices.js';
import { MOST, ownerOf, saveOwner } from './owner.js';
import { channelArgs } from './made-for.js';

export function trendsRoutes({ db, jobs, youtube, analytics, fetchImpl, pick, voiceReady = null, now = Date.now, auth = getAuth }) {
  const r = express.Router(); forgetOld(db, now()); const list = () => listTrends({ db, now: now() }); const net = fetchImpl ? { fetchImpl } : {};
  const signIn = () => { if (youtube) return null; try { auth(); return null; } catch (error) { if (error instanceof UserError) return { text: error.message, setup: true }; throw error; } };
  const make = () => canMake({ ...net, voiceReady }); const send = async (res, more = {}) => { res.json({ ...list(), notes: [], problem: null, ...more, make: await make() }); };
  r.get('/', async (req, res) => { await send(res, { problem: signIn() }); });
  // The two wider lists: top videos on broad subjects, and what people search for on Google.
  r.get('/top', async (req, res) => { res.json({ ...listTop({ db, now: now() }), notes: [], problem: signIn(), make: await make() }); });
  r.post('/top/look', async (req, res) => { const what = req.body?.what ?? 'top'; if (!['top', 'google'].includes(what)) throw new UserError('Pick a list first.'); const found = await lookTop({ db, what, again: req.body?.again === true, now: now(), youtube, analytics, auth, ...net, wait: false, ...(pick ? { pick } : {}) }); res.json({ ...found, make: await make() }); });
  // How the video of one row is built. A transcript the owner copied makes it closer, and counts for that one video.
  const oneRow = (key) => { const row = typeof key === 'string' && key ? findRow(db, key, { now: now() }) ?? listTrends({ db, now: now(), full: true }).rows.find((x) => x.key === key) : null; const video = row?.examples?.find((v) => /^[\w-]{11}$/.test(v.id)); if (!video) throw new UserError(row ? 'There is no video behind that one.' : 'That one isn\'t on the list anymore. Look again and pick one.', 'not_found'); return { row, video }; };
  const cardOf = async ({ row, video }, again) => { const { card } = await readFormat({ db, row, video, now: now(), youtube, auth, ...net, ...(pick ? { pick } : {}), settings: loadSettings(), again }); return card; };
  r.post('/format', async (req, res) => { res.json({ card: await cardOf(oneRow(req.body?.key)) }); });
  r.post('/transcript', async (req, res) => { const one = oneRow(req.body?.key); const got = readTranscript(req.body?.text, { auto: req.body?.auto === true }); const say = { count: got.count, start: got.start }; if (req.body?.look === true) { res.json({ ...say, card: null }); return; } keepTranscript(db, one.video.id, got, now()); res.json({ ...say, card: await cardOf(one, true) }); });
  r.post('/transcript/drop', async (req, res) => { const one = oneRow(req.body?.key); dropTranscript(db, one.video.id); res.json({ card: await cardOf(one, true) }); });
  // { again: true } asks YouTube again. { names: true } asks YouTube nothing and only names rows that still go by a title.
  // The names come after the answer, so the list is there to use while they are on their way.
  r.post('/look', async (req, res) => { const found = await findTrends({ db, again: req.body?.again === true, names: req.body?.names === true, now: now(), youtube, ...net, wait: false, ...(pick ? { pick } : {}) }); res.json({ ...found, make: await make() }); });
  // Reads the keywords of the owner's own channel, once a week at most. They fill an untouched topic list.
  r.post('/suggest', async (req, res) => { let problem = signIn(); if (!problem) { const said = await suggestFromChannel({ db, now: now(), youtube }); if (said) problem = { text: said.message, setup: ['no_client', 'not_signed_in'].includes(said.code) }; } await send(res, { problem }); });
  r.post('/topics', async (req, res) => {
    const { add, remove, set } = req.body ?? {}; const had = cleanTopics(loadSettings().trendTopics); let next = had;
    if (set !== undefined) { if (!Array.isArray(set) || set.some((t) => typeof t !== 'string')) throw new UserError('Send the topics as a list.'); if (set.filter((t) => t.trim()).length > MAX_TOPICS) throw new UserError(`${MAX_TOPICS} topics is the most, because each one uses a search.`); next = cleanTopics(set); }
    else if (add !== undefined) { const [topic] = cleanTopics([add]); if (!topic) throw new UserError('Type a topic.'); if (had.some((t) => t.toLowerCase() === topic.toLowerCase())) throw new UserError('That topic is already there.'); if (had.length >= MAX_TOPICS) throw new UserError(`${MAX_TOPICS} topics is the most, because each one uses a search. Remove one first.`); next = [...had, topic]; } else if (had.includes(remove)) next = had.filter((t) => t !== remove); else throw new UserError('That topic isn\'t on the list.', 'not_found');
    saveSettings({ trendTopics: next, trendTopicsBy: 'you' }); await send(res);
  });
  // What the owner told the writer about the channel, for every AI script, also the ones from Make.
  const owner = () => ({ ...ownerOf(loadSettings()), most: MOST }); r.get('/owner', (req, res) => { res.json(owner()); });
  r.post('/owner', (req, res) => { const { about, views, talk } = req.body ?? {}; const { moved } = saveOwner({ about, views, talk }); if (moved) forgetNames(db); res.json({ ...owner(), moved }); });
  r.post('/daily', async (req, res) => {
    const { on, draft } = req.body ?? {}; if ((on === undefined && draft === undefined) || [on, draft].some((v) => v !== undefined && typeof v !== 'boolean')) throw new UserError('Say on or off.');
    saveSettings({ ...(on === undefined ? {} : { trendDaily: on }), ...(draft === undefined ? {} : { trendAutoDraft: draft }) }); await send(res);
  });
  r.post('/take', (req, res) => { const { key, ...take } = req.body ?? {}; const row = key ? list().rows.find((x) => x.key === key) : null; res.json(checkTake({ ...take, ideas: row?.takes ?? [] })); });
  // One press. With no key it picks by itself, and looks first when the list is empty or older than 3 hours.
  r.post('/make', async (req, res) => {
    const { key, take, subject, like, views, sources = [], length, format, theme, voice, face, footage, sound, channel } = req.body ?? {}; const one = (name, value, all) => { if (value !== undefined && value !== null && value !== '' && !all.includes(value)) throw new UserError(`Pick a ${name} from the list.`); };
    const edits = checkEdits(like); if ([key, take, subject].some((v) => v !== undefined && v !== null && typeof v !== 'string')) throw new UserError('Pick a row first.'); one('shape', format, ['wide', 'short']); if (length) checkLength(length, format || loadSettings().format); one('talking face', face, FACES); one('kind of clips', footage, ['on', 'off']); const heard = soundArgs(sound); if (theme && !isLook(theme)) throw new UserError('Pick a look from the list.'); if (voice) withVoice(loadSettings(), voice);
    const about = subject?.trim() ? checkSubject(subject) : ''; const pages = checkPages(sources); const ready = voice ? await canMake({ ...net, voiceReady: voiceReady ?? undefined, settings: withVoice(loadSettings(), voice) }) : await make(); if (!ready.ok) throw new UserError(ready.why);
    const l = list(); const row = key ? l.rows.find((x) => x.key === key) ?? findRow(db, key, { now: now() }) : l.fresh ? l.rows.find((x) => x.key === l.pick) : null; if (key && !row) throw new UserError('That one isn\'t on the list anymore. Look again and pick one.', 'not_found');
    if (!key && !about) { const settings = loadSettings(); if (!l.topics.length && settings.trendTopicsBy === 'you') throw new UserError('Add a topic first. Pick one from the ideas, or type your own.'); const old = !l.looked || now() - l.looked >= FRESH; const problem = old && signIn(); if (problem) throw new UserError(problem.text); }
    const args = ['make', `--trend=${key ?? ''}`]; if (about) args.push(`--subject=${about}`); if (take?.trim()) args.push(`--angle=${take.trim().slice(0, 2000)}`); for (const p of pages) args.push(`--source=${p}`); if (edits) args.push(`--like=${JSON.stringify(edits)}`); if (views === false) args.push('--no-views');
    for (const [name, value] of Object.entries({ length, format, theme, voice, face, footage })) if (value) args.push(`--${name}=${value}`); args.push(...heard, ...channelArgs(channel));
    res.status(202).json(jobs.start('Making a video', args, { title: about || row?.subject || 'Picking a trend', writing: true, trend: key ?? null, media: [], face: face && face !== 'off' ? face : null, format: format ?? null }));
  });
  return r;
}
