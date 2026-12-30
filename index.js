// The dashboard. It answers this PC only, and every action needs the key that is
// built into the page when it loads, so another website can't press the buttons.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { Database } from './database/db.js';
import { canGoOn, clearStale, factsLine, openingsOf, canAgain } from './pipeline.js';
import { clearDeleted, deleteVideo } from './utils/delete-video.js';
import { iconAtStart } from './utils/desktop-icon.js';
import { homeMark, isRunning } from './utils/running.mjs';
import { extraFile, PublishingSchedulingAgent } from './agents/publishing-scheduling-agent.js';
import { EXTRAS, goodNews } from './utils/youtube-says.js';
import { AnalyticsOptimizationAgent } from './agents/analytics-optimization-agent.js';
import { DailyAutomation } from './schedules/daily-automation.js';
import { env, loadSettings, paths, saveSettings } from './utils/config.js';
import { doctor } from './utils/setup.js';
import { openScript, sentences, validateScript } from './utils/script-file.js';
import { folderFiles, partsChanged, scriptFiles } from './utils/plain-script.js';
import { scriptRoutes } from './utils/script-routes.js';
import { guessSeconds } from './utils/timeline.js';
import { KOKORO_VOICES, chooseEngine, kokoroReady, withVoice } from './utils/tts.js';
import { aboutLooks, AUTO, colorsFrom, isLook, LOOK_IDS, pickLook, recentLooks } from './utils/looks.js';
import { lookApi, lookFiles } from './utils/look-routes.js';
import { frameOf } from './utils/preview.js';
import { myVoiceKey, myVoiceProblem } from './utils/my-voice.js';
import { FACES, chooseFace, faceProblem } from './utils/faces.js';
import { signedIn } from './utils/youtube-auth.js';
import { aboutChannels, channels } from './utils/channels.js';
import { allOwn, channelArgs, madeFor, ownOf } from './utils/made-for.js';
import { setupRoutes } from './utils/setup-routes.js';
import { factMode } from './utils/fact-mode.js';
import { trendsRoutes } from './utils/trends-routes.js';
import { DailyTrends } from './schedules/daily-trends.js';
import { WeekRunner } from './schedules/week-runner.js';
import { weekRoutes } from './utils/week-routes.js';
import { weekLine } from './utils/week.js';
import { mediaRoutes } from './utils/media-routes.js';
import { soundRoutes } from './utils/sound-routes.js';
import { checkSound, soundArgs } from './utils/sound-choices.js';
import { thumbnailRoutes } from './utils/thumbnail-routes.js';
import { shortFrames, shortsRoutes } from './utils/shorts-routes.js';
import { openingRoutes } from './utils/opening-routes.js';
import { channelRoutes } from './utils/channel-routes.js';
import { forgetNumbers } from './utils/channel.js';
import { spanishRoutes } from './utils/spanish-routes.js';
import { footageApi, footageFiles } from './utils/footage-routes.js';
import { askParts } from './utils/ask-routes.js';
import { reactParts } from './utils/react-routes.js';
import { Sharer } from './utils/share.js';
import { shareRoutes } from './utils/share-routes.js';
import { planArgs } from './utils/media-plan.js';
import { changeRoutes, scriptAgain } from './utils/change-video.js';
import { LENGTHS } from './utils/lengths.js';
import { openPage } from './utils/open-window.mjs';
import { quitRoutes, unfinished } from './utils/quit.js';
import { dressed, skinApi, skinFiles } from './utils/skins.js';
import { releaseApi, ReleaseJobs, releasePages } from './utils/release-parts.js';
import { worked } from './utils/update-files.mjs';
import { Logger, UserError } from './utils/logger.js';

const log = new Logger('dashboard');
const VERSION = JSON.parse(fs.readFileSync(path.join(paths.root, 'package.json'), 'utf8')).version;
const MAKES = ['Making a video', 'Making the talking face', 'Making Shorts'];
const FONTS = ['Inter-Medium.otf', 'Inter-Bold.otf', 'ChakraPetch-SemiBold.woff2', 'ChakraPetch-Bold.woff2'];
const FILES = { 'making.jpg': 'image/jpeg', 'video.mp4': 'video/mp4', 'thumbnail.jpg': 'image/jpeg', 'thumbnail-1.jpg': 'image/jpeg', 'thumbnail-2.jpg': 'image/jpeg', 'thumbnail-3.jpg': 'image/jpeg', 'thumbnail-ai.jpg': 'image/jpeg', 'thumbnail-own.jpg': 'image/jpeg', 'wave.json': 'application/json', 'contact-sheet.jpg': 'image/jpeg', 'captions.srt': 'text/plain; charset=utf-8', 'captions.es.srt': 'text/plain; charset=utf-8', 'script.md': 'text/plain; charset=utf-8', 'sound-credits.txt': 'text/plain; charset=utf-8', 'paste-into-youtube.txt': 'text/plain; charset=utf-8' };

// A video that was stopped over its subject or its facts, and not because something is broken.
const overContent = (job) => ['no_research', 'needs_page'].includes(job.code) || (job.code === 'no_trend' && job.why === 'content');

// Making and uploading run in their own process, so the page stays quick and a
// crash in a render can't take the dashboard down.
export class Jobs {
  constructor(command = [process.execPath, path.join(paths.root, 'cli.js')]) { this.command = command; this.current = null; this.last = null; this.live = null; this.lastRun = null; }
  start(kind, args, about = {}) {
    if (this.current) throw new UserError(`Still busy: ${this.current.kind}. Wait for it to finish.`, 'busy');
    // The log and the waveform are long, so the page asks for them on their own.
    const job = { ...about, kind, did: {}, step: 'Starting', percent: 0, error: null, done: null, startedAt: Date.now() }; const live = { startedAt: job.startedAt, log: [], wave: [] }; this.live = live; this.current = job; this.args = args;
    const child = spawn(this.command[0], [...this.command.slice(1), ...args, '--json'], { windowsHide: true, cwd: paths.root, stdio: ['ignore', 'pipe', 'pipe'] }); this.child = child;
    child.stdout.setEncoding('utf8'); let rest = ''; let tail = '';
    child.stdout.on('data', (c) => { rest += c; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) if (l.startsWith('@@')) { try { const { log: said, wave, did, ...rest_ } = JSON.parse(l.slice(2)); if (said) { live.log.push({ at: Date.now(), text: said }); if (live.log.length > 300) live.log.shift(); } if (wave) live.wave.push(...wave); Object.assign(job.did, did); Object.assign(job, rest_); } catch { /* not ours */ } } });
    child.stderr.on('data', (c) => { tail = (tail + c).slice(-600); });
    const end = (error) => { if (this.current !== job) return; if (job.stopped) job.error = null; else if (error && !job.error) job.error = error; this.last = job; this.lastRun = { args, about }; this.current = null; this.child = null; };
    child.on('error', (e) => end(e.message)); child.on('close', (code) => end(code === 0 ? null : `It stopped (exit ${code}). ${tail.trim()}`));
    return job;
  }
  // The last video again, with every choice it had, after it was stopped over what it's about.
  again(startedAt) {
    if (this.current) throw new UserError(`Still busy: ${this.current.kind}. Wait for it to finish.`, 'busy'); const { last, lastRun } = this;
    if (!lastRun || !last?.error || last.kind !== MAKES[0] || (startedAt !== undefined && startedAt !== last.startedAt)) throw new UserError('That one can\'t be started again from here. The bot was opened again since, or something else ran after it. Start it again on Make, on Trends or on Week.', 'wrong_state');
    if (!overContent(last)) throw new UserError('That one didn\'t stop over the fact check, so turning it off won\'t help. Read what it says at the top.', 'wrong_state'); if (lastRun.about.weekDay) throw new UserError('That one is a day in your week. Open Week and press the button there.', 'wrong_state');
    return { args: lastRun.args.filter((a, i, all) => !/^--fact-check(?:=|$)/.test(a) && all[i - 1] !== '--fact-check'), about: lastRun.about };
  }
  // On Windows a kill ends one program only, so ask for the ones it started too.
  stop() { if (!this.current) return; this.current.stopped = true; if (process.platform === 'win32' && this.child?.pid) execFile('taskkill', ['/PID', String(this.child.pid), '/T', '/F'], { windowsHide: true }, () => {}); else this.child?.kill(); }
}

// What the page shows about each script, read again only when the file changes.
const known = new Map();
function aboutScript(name) {
  const file = path.join(paths.scripts, name); const { mtimeMs: version, size } = fs.statSync(file); const had = known.get(name); if (had?.saved === version && had.size === size) return had;
  let about = { file: name, version, saved: version, size, title: name, seconds: null, scenes: 0, lines: 0, sources: 0, notes: 0, plain: false, left: 0, problem: null };
  try { const { script: s, plain, left, bytes } = openScript(file); about = { ...about, title: s.title || name, scenes: s.scenes.length, lines: s.scenes.reduce((n, x) => n + sentences(x.narration).length, 0), sources: s.sources.length, notes: s.notes?.length ?? 0, seconds: Math.round(guessSeconds(s)), plain, left: left.length, version: Math.max(version, plain ? partsChanged(bytes) : 0) }; validateScript(s); } catch (error) { about.problem = error.message; }
  known.set(name, about); return about;
}
// Every file in the folder that could be a script, also one that can't be used, with the reason.
const aboutFiles = () => folderFiles().map((f) => (f.why ? { file: f.name, version: f.version, title: f.name, seconds: null, scenes: 0, lines: 0, sources: 0, notes: 0, plain: false, left: 0, problem: f.why } : aboutScript(f.name)));
// What "Let the bot pick" would take for a script right now, or without one. Kept, because the page asks often.
const taken = new Map();
function botLook(db, settings, name = null) {
  const about = name ? aboutScript(name) : null; const recent = recentLooks(db.videos()); const key = `${about?.version}|${recent}|${settings.looksOff ?? ''}`; const had = taken.get(name); if (had?.key === key) return had.look;
  let script = null; if (about && !about.problem) try { script = openScript(path.join(paths.scripts, name)).script; } catch { /* it changed just now */ } const look = pickLook({ script, recent, settings }); taken.set(name, { key, look }); return look;
}

// One short line in each voice, or an opening. Spoken in its own process the first time, then kept.
async function voiceSample(voice, say = null) {
  const settings = withVoice(loadSettings(), voice); const engine = chooseEngine(settings); const name = `${engine === 'mine' ? `mine-${myVoiceKey()}-${settings.voicePitch ?? 0}` : `${voice}-${settings.speed ?? 1}`}${say ? `-${crypto.createHash('sha256').update(say).digest('hex').slice(0, 16)}` : ''}.wav`;
  // Your own goes with your voice's other files, so "forget" removes it too.
  const folder = path.join(paths.data, 'voice-cache', ...(engine === 'mine' ? ['mine'] : ['samples'])); const file = path.join(folder, name);
  if (!fs.existsSync(file)) { fs.mkdirSync(folder, { recursive: true }); const temp = `${file}.${crypto.randomBytes(3).toString('hex')}`; try { await promisify(execFile)(process.execPath, [path.join(paths.root, 'cli.js'), 'sample', voice, temp, ...(say ? [`--say=${say}`] : [])], { windowsHide: true, timeout: 240000 }); } catch (error) { const why = /ERROR\s+agent\s+([\s\S]*)$/.exec(String(error.stdout ?? ''))?.[1] ?? ''; throw new UserError(`That voice couldn't be played. ${why.trim().slice(0, 400)}`, 'no_voice'); } fs.renameSync(temp, file); }
  return file;
}

export function createApp({ db, jobs, token, port, sample = voiceSample, setup = {}, trends = {}, week = {}, footage = {}, sound = {}, shorts = {}, channel = {}, openings = {}, asks = {}, quit = () => {}, openFolder, share = {}, sharer = new Sharer({ db }), release = new ReleaseJobs({ db, current: VERSION }), publisher = new PublishingSchedulingAgent({ db }), analytics = new AnalyticsOptimizationAgent({ db }) }) {
  const app = express(); app.disable('x-powered-by');
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  app.use((req, res, next) => {
    // A web page that points its own name at 127.0.0.1 arrives with that name here.
    if (!hosts.has(req.headers.host)) { res.status(403).json({ error: 'Open the dashboard at http://localhost' }); return; }
    // Browsers say where a request comes from. No other site has any business here.
    if (['cross-site', 'same-site'].includes(req.get('Sec-Fetch-Site')) && req.path !== '/') { res.status(403).json({ error: 'Not for other websites' }); return; }
    res.set({ 'Content-Security-Policy': "default-src 'none'; font-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store' });
    next();
  });
  const page = path.join(paths.root, 'dashboard');
  app.get('/', (req, res) => { res.set('X-Bot-Home', homeMark(paths.root)); res.type('html').send(dressed(fs.readFileSync(path.join(page, 'index.html'), 'utf8').replace('{{TOKEN}}', token))); });
  app.get('/app.js', (req, res) => { res.sendFile(path.join(page, 'app.js')); });
  app.get('/favicon.ico', (req, res) => { res.set('Cache-Control', 'max-age=86400'); res.sendFile(path.join(page, 'icon.ico')); });
  app.get('/style.css', (req, res) => { res.sendFile(path.join(page, 'style.css')); });
  for (const f of ['facts.js', 'howto.js', 'howto.css', 'look-picker.js', 'look-picker.css', 'trends.js', 'trends.css', 'week.js', 'week.css', 'thumbnail.js', 'thumbnail.css', 'footage.js', 'footage.css', 'sound.js', 'sound.css', 'shorts.js', 'boring.js', 'shorts.css', 'openings.js', 'openings.css', 'channel.js', 'channel.css', 'channels.js', 'channels.css', 'make.css', 'skin-picker.js', 'player.js', 'quit.js', 'scripts.js', 'change.js', 'mics.js', 'spanish.js', 'spanish.css', 'react-layout.js', 'react.js', 'react.css', 'share.js', 'share.css']) app.get(`/${f}`, (req, res) => { res.sendFile(path.join(page, f)); });

  app.use(releasePages());
  app.get('/captions/:name', (req, res) => { if (!/^(?:pop|marker|big|sing|clean)\.(?:jpg|webp)$/.test(req.params.name)) throw new UserError('No such file.', 'not_found'); res.set('Cache-Control', 'max-age=86400'); res.sendFile(path.join(page, 'captions', req.params.name)); });
  app.use('/skins', skinFiles());
  app.get('/fonts/:name', (req, res) => { if (!FONTS.includes(req.params.name)) throw new UserError('No such file.', 'not_found'); res.set('Cache-Control', 'max-age=86400'); res.sendFile(path.join(paths.fonts, req.params.name)); });

  const api = express.Router(); const secret = Buffer.from(token);
  api.use((req, res, next) => {
    const given = Buffer.from(req.get('X-Agent-Key') ?? '');
    if (given.length !== secret.length || !crypto.timingSafeEqual(given, secret)) { res.status(403).json({ error: 'Reload the dashboard page.' }); return; } next();
  });
  const json = express.json({ limit: '100kb' }); const long = express.json({ limit: '6mb' }); api.use('/talk/prices', long); api.use('/trends/transcript', long); api.use((req, res, next) => (req.path === '/setup/take' ? next() : json(req, res, next))); // a recording comes as it is
  api.use('/setup', setupRoutes({ jobs, ...setup })); api.use('/looks', lookApi()); api.use('/skins', skinApi());
  api.use('/sound', soundRoutes({ jobs, ...sound }));
  api.use('/trends', trendsRoutes({ db, jobs, ...trends })); api.use('/week', weekRoutes({ db, jobs, ...week })); api.use(thumbnailRoutes({ db })); const film = { db, jobs, plans: new Map(), pictures: new Map(), ...footage }; api.use('/footage', footageApi(film)); app.use('/footage', footageFiles(film)); api.use(shortsRoutes({ db, jobs, ...shorts })); api.use(openingRoutes({ db, jobs, sample, ...openings })); api.use('/channel', channelRoutes({ db, ...channel }));
  api.use(releaseApi({ db, jobs, release, sharer })); api.use(spanishRoutes({ db, jobs })); const heyAi = askParts({ db, jobs, more: asks }); api.use(heyAi.api); const reacting = reactParts({ db, jobs }); api.use(reacting.api); api.use(shareRoutes({ db, sharer, ...share })); api.use(changeRoutes({ db, jobs })); api.use('/scripts', scriptRoutes({ onChange: (name) => { known.delete(name); }, ...(openFolder ? { openFolder } : {}) })); api.use(quitRoutes({ db, jobs, sharer, end: quit })); app.use(heyAi.files); app.use(reacting.files);
  const need = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };

  api.get('/state', (req, res) => {
    clearStale(db); const s = loadSettings(); const many = channels().length > 1;
    const scripts = scriptFiles();
    res.json({ version: VERSION, unfinished: jobs.current ? null : unfinished({ db }), window: loadSettings().window === 'tab' ? 'tab' : 'window', week: weekLine(db), youtube: signedIn(), channels: aboutChannels(), videos: db.videos().map(({ upload_url: _, facts, details, ...v }) => ({ ...v, news: goodNews(v.missing), goOn: canGoOn({ ...v, details }), madeFor: many ? madeFor(v.folder) : null, face: details?.face ?? null, seconds: details?.seconds ?? null, format: details?.format ?? null, step: details?.step ?? null, choose: details?.choose ?? null, voice: details?.voice ?? null, factsLine: facts?.figures ? factsLine(facts) : null, needsReview: Boolean(facts?.needsReview) })), topics: db.topics(), lengths: LENGTHS, scripts, about: aboutFiles().map((a) => (a.problem ? a : { ...a, look: botLook(db, s, a.file) })), autoLook: botLook(db, s), themes: LOOK_IDS, looks: aboutLooks(s), faces: FACES.map((kind) => ({ kind, problem: faceProblem(kind) })), job: jobs.current, sharing: sharer.busy(), lastJob: jobs.last, voices: [...(myVoiceProblem() ? [] : ['mine']), ...(kokoroReady() ? Object.keys(KOKORO_VOICES) : []), ...(process.platform === 'win32' ? ['windows'] : [])], settings: { voice: s.voiceEngine === 'auto' || s.voiceEngine === 'kokoro' ? s.voice : s.voiceEngine, face: s.face, theme: s.theme, format: s.format, channelName: s.channelName, madeForKids: s.declareMadeForKids, paidPromotion: s.declarePaidPromotion, own: many ? allOwn() : null, autoDraftCron: s.autoDraftCron, factCheck: factMode(s.factCheck) } });
  });
  api.get('/doctor', async (req, res) => { res.json(await doctor()); });
  api.get('/videos/:id', (req, res) => {
    const v = need(req.params.id); const file = path.join(v.folder, 'youtube.json');
    const { plan, ...details } = v.details ?? {}; // the plan is long, and script.md has it
    const seen = v.status === 'uploaded' ? Object.fromEntries(Object.keys(EXTRAS).map((k) => [k, extraFile(v, k)?.seen ?? null])) : null; // names the exact files the page shows
    res.json({ ...v, details, madeFor: channels().length > 1 ? madeFor(v.folder) : null, again: canAgain(v), goOn: canGoOn(v), openings: openingsOf(v), asks: { list: fs.existsSync(path.join(v.folder, 'asks.json')), again: v.status === 'draft' && fs.existsSync(path.join(v.folder, 'plan.json')) }, news: goodNews(v.missing), seen, upload_url: undefined, youtube: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null, stats: v.youtube_id ? db.stats(v.youtube_id) : [] });
  });
  api.post('/make', (req, res) => {
    const { script, topic, angle = '', sources = [], format, theme, length, voice, face, footage: clips, media, pickOpening, sound, again, channel } = req.body ?? {}; const old = again ? need(String(again.id)) : null; const own = planArgs(media); const args = ['make', ...own.args, ...soundArgs(sound)];
    if (old) args.push(`--script=${scriptAgain(old, again.text)}`, `--remake=${old.id}`, ...(!own.args.length && fs.existsSync(path.join(old.folder, 'media.json')) ? [`--media=${path.join(old.folder, 'media.json')}`] : []));
    else if (script) { if (!scriptFiles().includes(script)) throw new UserError('That script file isn\'t in the scripts folder.'); args.push(`--script=${path.join(paths.scripts, script)}`); }
    else if (typeof topic === 'string' && topic.trim()) { args.push(`--topic=${topic.trim().slice(0, 300)}`); if (angle) args.push(`--angle=${String(angle).slice(0, 2000)}`); for (const s of sources) { if (!URL.canParse(String(s))) throw new UserError(`"${String(s).slice(0, 100)}" isn't a full web address. Start it with https://`); args.push(`--source=${new URL(String(s)).href}`); } if (length) args.push(`--length=${length}`); }
    else if (!own.words) throw new UserError(own.over ? 'Type the words your voice should say, or pick a script.' : 'Pick a script or type a topic.');
    if (format) args.push(`--format=${format}`); if (theme) args.push(`--theme=${theme}`); if (voice) args.push(`--voice=${voice}`); if (face) args.push(`--face=${face}`); if (clips) args.push(`--footage=${clips === 'off' ? 'off' : 'on'}`); if (pickOpening === true && !own.over) args.push('--pick-opening'); args.push(...channelArgs(channel));
    res.status(202).json(jobs.start('Making a video', args, { title: old?.title ?? own.title ?? (script ? aboutScript(script).title : topic.trim().slice(0, 300)), writing: !old && !script && !own.words, media: own.ids, music: sound?.music ?? null, face: face && face !== 'off' ? face : null, format: format ?? null }));
  });
  api.post('/topics', (req, res) => { const topic = String(req.body?.topic ?? '').trim(); if (!topic) throw new UserError('Type a topic.'); res.json({ added: db.addTopic(topic.slice(0, 300), String(req.body.angle ?? '').slice(0, 2000)) }); });
  api.post('/videos/:id/approve', async (req, res) => { const { privacy, publishAt, madeForKids, paidPromotion, realisticAi, factsReviewed, channel } = req.body ?? {}; need(req.params.id); await publisher.approve(req.params.id, { channel, privacy, publishAt, madeForKids, paidPromotion, realisticAi, factsReviewed: factsReviewed === true }); res.json({ ok: true }); });
  api.post('/videos/:id/spend', (req, res) => {
    const v = need(req.params.id); const dollars = Number(req.body?.dollars); if (!v.details?.plan || v.details.choose || (v.details.plan.openings && v.details.plan.face !== 'heygen') || !['waiting', 'failed'].includes(v.status)) throw new UserError('That video isn\'t waiting for a paid face.', 'wrong_state');
    if (!(dollars > 0 && dollars <= 500)) throw new UserError('Say the most it may cost, in dollars.'); res.status(202).json(jobs.start('Making the talking face', ['spend', v.id, dollars.toFixed(2)], { title: v.title, video: v.id, face: 'heygen', format: v.details.plan.format }));
  });
  api.post('/videos/:id/upload', (req, res) => { const v = need(req.params.id); if (!['approved', 'uploading'].includes(v.status)) throw new UserError('Approve it first.', 'wrong_state'); res.status(202).json(jobs.start('Uploading', ['upload', v.id], { title: v.title, video: v.id })); });
  // The small files only, onto the video that is already there. The press is the OK for the file shown beside the button.
  api.post('/videos/:id/resend', (req, res) => {
    const v = need(req.params.id); const { step, seen } = req.body ?? {}; if (typeof seen !== 'string') throw new UserError('Reload the page, so you can see what is sent.'); publisher.canResend(v, step, seen);
    res.status(202).json(jobs.start(`Sending the ${EXTRAS[step].name}`, ['resend', v.id, step, `--seen=${seen}`], { title: v.title, video: v.id }));
  });
  api.post('/videos/:id/unapprove', (req, res) => { need(req.params.id); publisher.takeBack(req.params.id); res.json({ ok: true }); });
  // One that is being made is stopped first. One on its way to YouTube isn't: that would leave half a video there.
  api.post('/videos/:id/delete', async (req, res) => {
    if (jobs.current?.video === req.params.id && MAKES.includes(jobs.current.kind)) { jobs.stop(); for (let i = 0; i < 100 && jobs.current; i += 1) await new Promise((done) => { setTimeout(done, 100); }); }
    if (sharer.rows(req.params.id).some((r) => ['waiting', 'sending', 'posting'].includes(r.state))) throw new UserError('This Short is on its way to another place right now. Wait until that\'s done.', 'busy');
    clearStale(db); res.json(await deleteVideo({ db, id: req.params.id, jobs })); sharer.drop(req.params.id);
  });
  // One that didn't finish, with the script and the choices it had.
  api.post('/videos/:id/again', (req, res) => {
    const v = need(req.params.id); if (!canAgain(v)) throw new UserError('Start this one again on Make.', 'wrong_state'); const h = v.details.how; const media = path.join(v.folder, 'media.json');
    res.status(202).json(jobs.start('Making a video', ['make', `--script=${path.join(v.folder, 'script.md')}`, `--format=${h.format}`, `--theme=${h.theme}`, `--face=${h.face}`, `--footage=${h.footage}`, ...(h.voice ? [`--voice=${h.voice}`] : []), ...(fs.existsSync(media) ? [`--media=${media}`] : [])], { title: v.title, face: h.face === 'off' ? null : h.face, format: h.format }));
  });
  api.get('/job', (req, res) => { res.json(jobs.live ?? { startedAt: null, log: [], wave: [] }); });
  api.post('/job/stop', (req, res) => { if (!jobs.current) throw new UserError('Nothing is running.', 'wrong_state'); const { topicId } = jobs.current; jobs.stop(); if (topicId) db.returnTopic(topicId); res.json({ ok: true }); });
  // One switch for every video. The Make page and the Trends page both show it.
  api.post('/fact-check', (req, res) => { saveSettings({ factCheck: factMode(req.body?.mode ?? 'none') }); res.json({ ok: true }); });
  // One press: the check goes off, and the video it stopped is started again with the same choices.
  api.post('/make-anyway', (req, res) => { const { args, about } = jobs.again(req.body?.startedAt); saveSettings({ factCheck: 'off' }); res.status(202).json(jobs.start(MAKES[0], args, about)); });
  api.post('/window', (req, res) => { const { window: how } = req.body ?? {}; if (!['window', 'tab'].includes(how)) throw new UserError('Pick a window or a tab.'); saveSettings({ window: how }); res.json({ ok: true }); });
  api.post('/defaults', (req, res) => {
    const { voice, theme, format, face, footage: clips } = req.body ?? {}; if (!isLook(theme) || !['wide', 'short'].includes(format)) throw new UserError('Pick a look and a shape first.');
    const { voiceEngine, voice: name } = withVoice(loadSettings(), voice); chooseFace(face); saveSettings({ theme, format, face, voiceEngine, voice: name, ...(['on', 'off'].includes(clips) ? { footage: clips } : {}) }); res.json({ ok: true });
  });
  api.post('/sample', async (req, res) => { const voice = String(req.body?.voice ?? ''); res.set('Content-Type', 'audio/wav'); res.send(fs.readFileSync(await sample(voice))); });
  api.post('/stats', async (req, res) => { res.json(await analytics.collect()); });
  app.use('/api', api); app.use(mediaRoutes({ jobs, token })); app.use(shortFrames({ db })); app.use(lookFiles());

  // A real frame of a script that isn't made yet. "sample" is a stand-in for no script.
  app.get('/preview/:theme/:format/:scene/:script', async (req, res) => {
    const { format, script } = req.params; let { theme } = req.params; const scene = Number(req.params.scene); if (!isLook(theme) || !['wide', 'short'].includes(format) || !Number.isInteger(scene) || scene < 0 || scene > 500 || (script !== 'sample' && !script.startsWith('video~') && !scriptFiles().includes(script))) throw new UserError('No such preview.', 'not_found');
    const kept = script.startsWith('video~') ? path.join(need(script.slice(6)).folder, 'script.md') : null; if (kept && !fs.existsSync(kept)) throw new UserError('No such preview.', 'not_found'); const about = script === 'sample' || kept ? null : aboutScript(script); if (theme === AUTO) theme = botLook(db, loadSettings(), about && script).id; const jpeg = await frameOf({ file: kept ?? (about && path.join(paths.scripts, script)), version: kept ? fs.statSync(kept).mtimeMs : about?.version, theme, format, scene, settings: { ...loadSettings(), ...(req.query.ch ? ownOf(String(req.query.ch)) : {}), ...checkSound({ captions: req.query.captions }), ...(req.query.c === undefined ? {} : { lookColors: { [theme]: colorsFrom(req.query.c) } }) } }); res.type('jpeg').send(jpeg);
  });

  // Video and picture tags can't send the key, so these read-only files go without it.
  // The headers above keep other sites from loading them.
  app.get('/files/:id/:name', (req, res) => {
    const v = need(req.params.id); if (!Object.hasOwn(FILES, req.params.name)) throw new UserError('No such file.', 'not_found');
    res.sendFile(req.params.name, { root: v.folder, dotfiles: 'allow', headers: { 'Content-Type': FILES[req.params.name] } }, (error) => { if (error && !res.headersSent) res.status(404).json({ error: 'That file isn\'t there.' }); });
  });
  app.use((req, res) => { res.status(404).json({ error: 'Not found' }); });
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    const known = error instanceof UserError; if (!known) log.error(error.message, error);
    if (res.headersSent) { res.end(); return; }
    res.status(known ? ({ not_found: 404, busy: 409, wrong_state: 409 }[error.code] ?? 400) : error.status ?? 500).json({ error: known ? error.message : 'Something broke. See data/logs/agent.log.' });
  });
  return app;
}

if (import.meta.main ?? (process.argv[1] && path.resolve(process.argv[1]) === path.join(paths.root, 'index.js'))) {
  const db = new Database(); clearStale(db); clearDeleted(); forgetNumbers(db); const jobs = new Jobs(); const { port } = env;
  const release = new ReleaseJobs({ db, current: VERSION, restart: process.env.AGENT_LAUNCHER ? () => stop(75) : null }); // 75 tells EZSetup.bat to put an update in and start again
  // 4 tells EZSetup.bat that you pressed Quit, so its window closes too.
  const sharer = new Sharer({ db }).start();
  const app = createApp({ db, jobs, release, sharer, quit: () => stop(process.env.AGENT_LAUNCHER ? 4 : 0), token: crypto.randomBytes(32).toString('base64url'), port });
  const server = app.listen(port, '127.0.0.1', async (error) => {
    worked(paths.root); // it got this far, so a new version isn't on trial anymore
    // Two quick double-clicks: the first one is running by now, so this one only shows its window.
    if (error?.code === 'EADDRINUSE' && await isRunning(paths.root, { port })) { if (process.env.OPEN_PAGE) openPage(`http://localhost:${port}`, { root: paths.root }); process.exit(process.env.AGENT_LAUNCHER ? 4 : 0); }
    if (error) { log.error(error.code === 'EADDRINUSE' ? `Port ${port} is used by another program. Close it, or put another number behind PORT= in the .env file of this folder.` : error.message); process.exit(error.code === 'EADDRINUSE' ? 2 : 1); }
    log.ok(`Dashboard: http://localhost:${port}   (Ctrl+C stops it)`); if (process.env.OPEN_PAGE) openPage(`http://localhost:${port}`, { root: paths.root }); if (process.env.AGENT_LAUNCHER) iconAtStart();
  });
  const automation = new DailyAutomation({ db, jobs }); automation.start(loadSettings()); const daily = new DailyTrends({ db, jobs }).start(); const weekly = new WeekRunner({ db, jobs }).start();
  release.start();
  let over = false; const stop = (code = 0) => { if (over) return; over = true; release.stop(); sharer.stop(); automation.stop(); daily.stop(); weekly.stop(); jobs.stop(); server.close(() => { db.close(); process.exit(code); }); server.closeAllConnections(); };
  process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
}
