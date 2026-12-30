// The whole run, used by the command line, the dashboard and the schedule alike.
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, writeJsonFile } from './utils/config.js';
import { Logger, UserError } from './utils/logger.js';
import { readScript, formatScript, openScript } from './utils/script-file.js';
import { readSources } from './utils/research.js';
import { checkFacts } from './agents/fact-check-agent.js';
import { ScriptWriterAgent } from './agents/script-writer-agent.js';
import { ProductionManagementAgent } from './agents/production-management-agent.js';
import { withVoice, chooseEngine, kokoroReady } from './utils/tts.js';
import { chooseFace } from './utils/faces.js';
import { checkCard } from './utils/musetalk.js';
import { SHORT_LIMIT, clock, guessSeconds } from './utils/timeline.js';
import { alive, withLock } from './utils/lock.js';
import { sentences } from './utils/script-file.js';
import { note, tell } from './utils/live.js';
import { AUTO, colorsOf, pickLook, recentLooks } from './utils/looks.js';
import { soundFor } from './utils/sound-choices.js';
import { variantOf } from './utils/looks/vary.js';
import { choicesOf, keepChoices } from './utils/change-video.js';
import { checkLength, lengthFor } from './utils/lengths.js';
import { applyMode, basisOf, factMode } from './utils/fact-mode.js';
import { prepareTrend } from './utils/trend-make.js';
import { checkAgain, ownOpening, withOpening } from './utils/openings.js';
import { listTrends } from './utils/trends.js';
import { findRow } from './utils/top-videos.js';
import { dropTranscript } from './utils/viral-format.js';
import { copiedRun } from './utils/trend-names.js';
import { checkVideo } from './utils/boring-check.js';
import { makeSpanish } from './utils/spanish.js';
import { addToFacts, keepVisuals, prepareVisuals } from './utils/visuals.js';
import { touchyScenes } from './utils/footage-rules.js';
import { dropCuts, footageFor, remember } from './utils/footage.js';
import { typedList } from './utils/ask/list.js';
import { checkPlan, keepMedia, overLength, placeMedia, wordsToScript } from './utils/media-plan.js';

const log = new Logger('agent');

// The voice a video starts with, by name, so it keeps that one when it waits and the settings change.
const voiceOf = (s) => (s.voiceEngine === 'kokoro' || (s.voiceEngine === 'auto' && kokoroReady()) ? s.voice : s.voiceEngine === 'auto' ? null : s.voiceEngine);

// "openings" lets the owner pick the first line: it writes, stops there and waits.
export async function makeVideo({ db, scriptFile, topic, trend, angle, views = true, length, sourceUrls, format, theme, colors, voice, face, sound, footage, media, mediaRoot, openings: choose = false, again = null, factCheck: check, onProgress = () => {}, speakWith, faceMaker, fetchImpl, readOptions, youtube, now, capture }) {
  const own = checkPlan(media, mediaRoot); const words = own?.over?.words; if (own?.over && (topic || trend)) throw new UserError('Type the words for your video, or pick a script. A topic can\'t be used there.');
  if ([scriptFile, topic, trend, words].filter(Boolean).length !== 1) throw new UserError('Give me either a script file or a topic.');
  if (![undefined, null, 'on', 'off'].includes(footage)) throw new UserError('Real footage can be on or off.');
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    const settings = { ...withVoice(loadSettings(), voice), ...(check ? { factCheck: factMode(check) } : {}) }; if (views === false) settings.owner = { ...settings.owner, views: [] }; // your own views stay out of this one
    const mode = factMode(settings.factCheck); let basis = null; const off = mode === 'off'; const clips = own?.over ? 'off' : footage ?? settings.footage; let script; let facts; let writtenBy; let simpler = null; let over = null; let sources = []; let picked = null; let openings = null; let asks = []; const typed = () => { const t = typedList(script); asks = t.asks; script = t.script; }; const writer = () => new ScriptWriterAgent({ settings, fetchImpl, readOptions });
    if (!speakWith) chooseEngine(settings); // find out now, not after the writing
    const withFace = own?.over ? 'off' : chooseFace(face ?? settings.face); if (withFace === 'local' && !faceMaker) await checkCard();
    const heard = soundFor(settings, sound); // a song that is gone is found out now too
    const shape = format ?? settings.format; const speed = settings.voiceEngine === 'kokoro' || settings.voiceEngine === 'auto' ? settings.speed || 1 : 1;
    // Before the writing and the voice, which take minutes and free requests.
    if (topic || trend) checkLength(length, shape); let lengthNote = null;
    const longest = (voice) => (own?.over ? overLength(voice, { ...own.over, seconds: own.over.end - own.over.start }).seconds : voice);
    const fits = () => { if (own) placeMedia(script, own, { format: shape, root: mediaRoot }); if (shape === 'short' && longest(guessSeconds(script, 0.28 / speed)) > SHORT_LIMIT) throw new UserError(`This ${own?.over ? 'video' : 'script'} runs about ${clock(longest(guessSeconds(script, 0.3 / speed)))}, and a YouTube Short can be 3 minutes at most. Pick Wide, or cut the ${own?.over ? 'video' : 'script'}. Nothing was made yet.`, 'too_long'); };
    if (words) {
      script = wordsToScript(words, own.over.title); typed(); writtenBy = 'you'; fits(); facts = checkFacts(script, []);
    } else if (scriptFile) {
      script = readScript(path.resolve(scriptFile)); typed(); writtenBy = 'you'; fits();
      onProgress('Reading the sources', 0);
      sources = await readSources(script.sources, { fetchImpl, ...readOptions }); facts = checkFacts(script, sources);
      // One question to the free writer. Your script is fine without it, so it never stops the video.
      if (choose && !own?.over && !asks.length) { onProgress('Writing openings', 0); try { openings = await writer().openings(script, sources); } catch (error) { note(`No other openings this time: ${error.message}`); } }
    } else if (trend) {
      // When it picks by itself and the writer says a subject can't be written honestly, the next one gets its turn.
      // A subject without a page is passed over, and so is one that would make a dull video. Twice at most
      // for a dull one, because each costs free requests. The third is made, and the video's page says it is thin.
      const skip = new Set(); const passed = new Map(); let dull = 0; let pageless = 0; let refused = 0; let open; const DULL = 2;
      for (;;) {
        try { picked = await prepareTrend({ db, ...trend, take: angle, sources: sourceUrls, length, shape, settings, fetchImpl, readOptions, youtube, now, onProgress, skip, passed }); } catch (error) { if (!dull || !['no_research', 'no_trend'].includes(error.code)) throw error; throw Object.assign(new UserError('Nothing on your list would make a video worth watching right now, so I made none. Look again later, add a topic, or press Change it first on a subject and add your own take or a page.', 'no_trend'), { why: 'content' }); } onProgress('Researching and writing', 0); const mayDrop = !off && picked.more && dull < DULL && !sourceUrls?.length;
        try { ({ script, facts, writtenBy, simpler, sources, openings, open, lengthNote } = await writer().write({ ...picked, shape, mayDrop })); if (picked.video) dropTranscript(db, picked.video); break; } catch (error) {
          if (!['needs_page', 'dull', 'ai_refused'].includes(error.code) || !picked.more) throw error; if (error.code === 'ai_refused') { refused += 1; if (refused > 2) throw error; note(`The AI service said no to "${picked.topic}", so I'm going on to the next one`); passed.set(picked.topic, 'the AI service itself said no to it'); skip.add(picked.trend.key); continue; } if (error.code === 'dull') { dull += 1; note(`${error.message}. I'm going on to the next one`); passed.set(picked.topic, 'it would have made a dull video'); }
          else { pageless += 1; if (pageless > 3) throw new UserError('The AI writer said about four subjects in a row that they can\'t be written honestly without a page, so I stopped there. Press Change it first on a subject and paste the address of an article, or add another topic.', 'needs_page'); note(`"${picked.topic}" needs a page, so I'm going on to the next one`); passed.set(picked.topic, 'the pages found weren\'t enough to write it honestly'); } skip.add(picked.trend.key);
        }
      }
      passed.delete(picked.topic); if (passed.size) over = `Passed over before this one: ${[...passed].slice(0, 4).map(([s, why]) => `"${s}" (${why})`).join(', ')}${passed.size > 4 ? `, and ${passed.size - 4} more` : ''}.`;
      fits(); basis = basisOf({ loose: picked.loose, open, sources });
      if (picked.said) facts = { ...facts, sourceNote: picked.said, summary: `${facts.summary} ${picked.said}` };
    } else {
      onProgress('Researching and writing', 0);
      let loose; let open; ({ script, facts, writtenBy, simpler, sources, openings, loose, open, lengthNote } = await writer().write({ topic, angle, length: lengthFor(length, shape).id, shape, sourceUrls })); fits(); basis = basisOf({ loose, open, sources });
    }
    // The real pages and numbers for [source] and [chart] scenes, before anything is spoken.
    const visuals = own?.over ? null : await prepareVisuals(script, { sources, folder: scriptFile ? path.dirname(path.resolve(scriptFile)) : null, format: shape, settings, byOwner: Boolean(scriptFile), fetchImpl, capture, onProgress: (name) => onProgress(name, 0) });
    if (visuals && visuals.script !== script) { script = visuals.script; facts = { ...facts, ...addToFacts(checkFacts(script, [...sources, ...visuals.extra], facts.own), visuals), ...(facts.sourceNote ? { sourceNote: facts.sourceNote } : {}) }; if (picked?.said) facts.summary += ` ${picked.said}`; }
    facts = applyMode(facts, mode, { basis }); if (basis) note(basis);
    const lines = script.scenes.reduce((n, s) => n + sentences(s.narration).length, 0); tell({ title: script.title, lines, face: withFace === 'off' ? null : withFace, clips: clips === 'on', did: { script: `${lines} lines`, facts: factsLine(facts) } });
    note(`Script: ${script.scenes.length} scenes, ${lines} lines`); for (const t of [simpler, over, lengthNote]) if (t) note(t); for (const s of sources) note(s.text ? `Read source: ${s.name}` : `Couldn't read source: ${s.name}`); if (facts.readAloud) note(facts.readAloud); note(`Fact check: ${facts.summary}`); for (const n of visuals?.notes ?? []) { note(n); log.info(n); }
    // The look is picked now that the words are known. It stays with the video, like its variant.
    const asked = theme ?? picked?.look ?? settings.theme; const pick = asked === AUTO ? pickLook({ script, topic: topic ?? picked?.topic, style: picked?.style, recent: recentLooks(db.videos()), settings, lean: picked?.lean }) : null; const look = pick?.id ?? asked; if (pick) note(`Look: ${pick.why}`); const variant = variantOf(script.title, now?.() ?? new Date()); const paint = colors ?? colorsOf({ ...settings, theme: look });
    // Made again from an older one with its words: what it was about, and who wrote it, stays with it.
    const before = again ? db.video(again) : null; if (before) writtenBy = before.written_by; const had = before && choicesOf(before); const inScripts = scriptFile && path.dirname(path.resolve(scriptFile)) === path.resolve(paths.scripts);
    const video = db.createVideo({ title: script.title, writtenBy });
    keepChoices(video, { ...(had ?? {}), ...(words ? { from: 'over' } : scriptFile ? { from: had?.from ?? (before && before.written_by !== 'you' ? 'topic' : 'script'), script: inScripts ? path.basename(scriptFile) : had?.script } : { from: trend ? 'trend' : 'topic', topic: topic ?? picked?.topic, take: angle, pages: sourceUrls?.length ? sourceUrls : null, length: lengthFor(length ?? picked?.length, shape).id }), format: shape, voice: voice ?? voiceOf(settings), sound: heard, media: own });
    // Everything needed to carry on later, if a paid face has to wait for a yes.
    const wait = Boolean(choose && openings); const plan = { script, voice: voice ?? (openings ? voiceOf(settings) : null), format: format ?? settings.format, theme: look, colors: paint, variant, ...(pick ? { lookWhy: pick.why } : {}), face: withFace, sound: heard, ...(picked ? { trend: picked.trend } : {}), footage: clips, ...(scriptFile ? { footagePlan: path.resolve(scriptFile) } : {}), ...(own ? { media: own } : {}), ...(openings ? { openings } : {}), ...(simpler || over || lengthNote || visuals?.notes.length ? { pages: [...[simpler, over, lengthNote].filter(Boolean), ...(visuals?.notes ?? [])] } : {}) };
    db.update(video.id, { facts, details: { pid: process.pid, ...howOf(plan), ...(picked ? { trend: picked.trend } : {}) } });
    const keepAll = () => {
      fs.mkdirSync(video.folder, { recursive: true }); if (own) keepMedia(own, video.folder, mediaRoot); keepVisuals(script, video.folder);
      // Keep the script and what the sources said at the time, so a fact can be traced later.
      fs.writeFileSync(path.join(video.folder, 'script.md'), scriptFile && !asks.length ? openScript(scriptFile).text : formatScript(words ? { ...script, scenes: script.scenes.map((s, i) => ({ ...s, heading: `Part ${i + 1}` })) } : script));
      for (const [i, s] of sources.entries()) if (s.text) { fs.mkdirSync(path.join(video.folder, 'sources'), { recursive: true }); fs.writeFileSync(path.join(video.folder, 'sources', `${i + 1}.txt`), `${s.name}\n${s.url}\n\n${s.text}`); }
    };
    // "hey AI" typed in the script: it gets all of it, then you look it over before anything is spoken.
    if (asks.length) { const { startTyped } = await import('./agents/talk-agent.js'); plan.asks = 'typed'; plan.voice ??= voiceOf(settings); try { tell({ video: video.id }); keepAll(); await startTyped({ video, script, asks, format: shape, careful: touchyScenes(script).every(Boolean), more: { ...(fetchImpl ? { fetchImpl } : {}), ...readOptions, ...(capture ? { capture } : {}) }, onProgress }); } catch (error) { db.update(video.id, { status: 'failed', error: error.message }); throw error; } note('Waiting for you to look over what you asked for'); return db.update(video.id, { status: 'waiting', details: { plan, choose: 'asks' } }); }
    if (choose && !wait) note('No other opening passed the checks, so it goes on with the one it has');
    if (wait) { try { keepAll(); } catch (error) { db.update(video.id, { status: 'failed', error: error.message }); throw error; } tell({ video: video.id }); note('Waiting for you to pick the opening'); return db.update(video.id, { status: 'waiting', details: { plan, choose: 'opening', ...(picked ? { trend: picked.trend } : {}) } }); }
    return finish({ db, video, plan, settings, onProgress, speakWith, faceMaker, fetchImpl, readOptions }, keepAll);
  });
}

// "9 of 9 backed", short enough for one step of the page.
export function factsLine(facts) { if (facts.off) return 'Off'; if (facts.basis && !facts.sourcesRead?.length && !facts.figures.length) return 'No page'; const n = facts.figures.length; return n ? `${facts.figures.filter((f) => ['in source', 'your note'].includes(f.status)).length} of ${n} backed` : 'No figures'; }

// What became of your own pictures and videos, in a few words.
function filesLine({ over, talk, placed, unused }) { if (over?.react) return 'you, reacting to a video'; if (over) return talk ? 'a video of you' : 'your voice over your video'; if (!placed) return null; return `${placed.length} of your files${unused.length ? `, and ${unused.length} not used because there were no more scenes` : ''}`; }

// What it takes to make one again that didn't finish, from the script in its folder. Not for a voice
// over a video, a recording, or a paid face, which carry on their own way.
const howOf = (plan) => (plan.media?.over || plan.react || plan.asks || plan.openings || plan.face === 'heygen' ? {} : { how: { format: plan.format, theme: plan.theme, voice: plan.voice, face: plan.face, footage: plan.footage === 'on' ? 'on' : 'off' } });
export const canAgain = (v) => v.status === 'failed' && Boolean(v.details?.how) && !v.details.plan && !v.details.from && fs.existsSync(path.join(v.folder, 'script.md'));

// A finished video with other openings keeps its plan, so another one can be tried later.
// asked: the script of a recording, or what puts the things you asked for on a typed one (agents/talk-agent.js).
export async function finish({ db, video, plan, settings, allowed = 0, asked = null, onProgress, speakWith, faceMaker, fetchImpl, readOptions }, before = () => {}) {
  const from = plan.trend ? { trend: plan.trend } : {}; const keep = { ...(plan.asks ? { plan, choose: 'asks' } : plan.face === 'heygen' || plan.openings ? { plan } : {}), ...howOf(plan), ...from }; const later = plan.openings ? { plan } : {}; let step = null; const watch = (name, part) => { step = name; onProgress(name, part); };
  try {
    tell({ video: video.id }); before(); if (!plan.asks && plan.face !== 'heygen') writeJsonFile(nowFile(video), plan); if (plan.asks === 'typed') asked = (await import('./agents/talk-agent.js')).typedCards(video, plan); if (plan.react) asked = await (await import('./agents/react-agent.js')).layReact(video, plan, watch);
    const { script, format, theme, colors, face, variant = null, lookWhy } = plan; const placed = typeof asked === 'object' && asked ? asked : placeMedia(script, plan.media, { format, root: path.join(video.folder, 'media') }); const shown = typeof asked === 'function' ? asked(placed) : placed; const files = filesLine(shown); if (files) note(`Your files: ${files}`);
    // Real clips, before the voice: a site that is slow or down shows up in the first minute.
    const kept = path.join(video.folder, 'script.md'); const film = plan.footage === 'on' ? await footageFor({ script: shown, planFor: plan.footagePlan ?? kept, keepFor: kept, format, video: video.id, ai: video.written_by !== 'you' || settings.footageAi, onProgress: watch, ...(fetchImpl ? { fetchImpl } : {}), ...readOptions }) : null;
    const details = await new ProductionManagementAgent({ settings, speakWith, ...(faceMaker ? { faceMaker } : {}) }).produce(film ? { ...shown, footage: film } : shown, video.folder, { format, theme, colors, variant, face, sound: plan.sound, seed: video.id, allowed, facts: db.video(video.id).facts, onProgress: watch });
    const done = db.update(video.id, { status: 'draft', details: { ...details, ...(lookWhy ? { lookWhy } : {}), ...(files ? { files } : {}), ...(plan.pages ? { pages: plan.pages } : {}), ...from, ...later }, error: null });
    // Advice only, so a check that can't run never costs you the video.
    try { const { spots } = await checkVideo(done); note(`Boring check: ${spots.length ? `${spots.length} spots to look at` : 'nothing stood out'}`); } catch (error) { log.warn(`The boring check didn't run: ${error.message}`, error); }
    if (settings.spanish && settings.spanish !== 'off') try { await makeSpanish(done, { settings, fetchImpl, onProgress: watch }); note('Spanish subtitles: ready for you to read'); } catch (error) { log.warn(`The Spanish subtitles aren't written: ${error.message}`, error); note('The Spanish subtitles aren\'t written yet. You can try again on the video\'s page'); }
    if (plan.face !== 'heygen') writeJsonFile(path.join(video.folder, 'plan.json'), plan); fs.rmSync(nowFile(video), { force: true }); if (plan.react) fs.rmSync(path.join(video.folder, 'recording', 'merged.mp4'), { force: true }); // it is in the finished file remember(video.id, details.footage?.keys ?? []); log.ok(`Ready to review: ${path.join(video.folder, 'video.mp4')}`);
    return done;
  } catch (error) {
    fs.rmSync(nowFile(video), { force: true });
    if (error.code === 'needs_spending') { log.info(error.message); return db.update(video.id, { status: 'waiting', details: { ...keep, choose: undefined, quote: error.quote }, error: null }); }
    // A paid order that didn't finish can be picked up again for the amount already approved.
    db.update(video.id, { status: 'failed', details: { ...keep, ...(allowed ? { choose: undefined } : {}), step, ...(allowed && plan.face === 'heygen' ? { allowed } : {}) }, error: error.message });
    throw error;
  } finally { dropCuts(video.folder); }
}

// The plan of a video while it is being made. It is gone when the video is done or didn't work, so one
// that is still there means that it was stopped halfway. Then it goes on with the same words, and the
// spoken lines and the clips that were found already are taken from where they lie.
const nowFile = (video) => path.join(video.folder, 'plan-now.json');
export const canGoOn = (v) => v.status === 'failed' && !v.details?.choose && fs.existsSync(nowFile(v));
export async function goOnWith({ db, id, onProgress = () => {}, speakWith, faceMaker, fetchImpl, readOptions }) {
  clearStale(db); const video = db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found'); if (!canGoOn(video)) throw new UserError(`"${video.title}" wasn't stopped halfway, so there is nothing to go on with.`, 'wrong_state');
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    const plan = JSON.parse(fs.readFileSync(nowFile(video), 'utf8')); const settings = withVoice(loadSettings(), plan.voice); if (!speakWith && !plan.react) chooseEngine(settings); if (!db.move(id, 'failed', 'making')) throw new UserError('That video changed a moment ago. Look at it again.', 'wrong_state');
    db.update(id, { details: { ...video.details, pid: process.pid }, error: null }); tell({ title: video.title, did: { script: 'Kept from before' } }); note('Going on with the words it had'); return finish({ db, video, plan, settings, onProgress, speakWith, faceMaker, fetchImpl, readOptions });
  });
}

// The owner's yes to a paid talking face, with the most it may cost.
export async function carryOn({ db, id, dollars, onProgress = () => {}, speakWith, faceMaker }) {
  const video = db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found'); const plan = video.details?.plan;
  if (!plan || video.details.choose || (plan.openings && plan.face !== 'heygen') || !['waiting', 'failed'].includes(video.status)) throw new UserError(`"${video.title}" isn't waiting for a paid face.`, 'wrong_state');
  if (!(Number.isFinite(dollars) && dollars > 0 && dollars <= 500)) throw new UserError('Say the most it may cost, in dollars, like 1.25');
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    chooseFace(plan.face); const settings = withVoice(loadSettings(), plan.voice); if (!speakWith) chooseEngine(settings);
    if (!db.move(id, video.status, 'making')) throw new UserError('That video changed a moment ago. Look at it again.', 'wrong_state');
    db.update(id, { details: { ...video.details, allowed: dollars, pid: process.pid }, error: null });
    return finish({ db, video, plan, settings, allowed: dollars, onProgress, speakWith, faceMaker });
  });
}

const noTitles = (db, plan, { say, show }) => { const key = plan.trend?.key; if (!key) return; const row = findRow(db, key) ?? listTrends({ db, full: true }).rows.find((r) => r.key === key || r.more?.ids.includes(key)); const run = [say, show].map((t) => copiedRun(t, row?.more?.titles ?? [])).find(Boolean); if (run) throw new UserError(`"${run}" comes from the title of a trending video. Say it in your own words.`); };

// The owner's pick for the first line. A video that waits carries on with it. With "another", a finished
// one stays as it is, and a new draft is made from the same plan. It never spends: a paid face asks for
// its own yes after this.
export async function pickOpening({ db, id, n, own, another = false, onProgress = () => {}, speakWith, faceMaker }) {
  const video = db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found'); const plan = checkPick(video, { n, another });
  const mine = own ? ownOpening(own) : null; if (mine) noTitles(db, plan, mine); const list = mine ? [...plan.openings.list.filter((o) => !o.own), mine] : plan.openings.list; const openings = { ...plan.openings, list, now: mine ? list.length - 1 : n }; const script = withOpening(plan.script, openings, openings.now);
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    const settings = withVoice(loadSettings(), plan.voice); if (!speakWith) chooseEngine(settings); const facts = checkAgain(script, video.folder, video.facts); let now = video;
    const next = { ...plan, script, openings, ...(another && plan.trend ? { trend: { subject: plan.trend.subject, style: plan.trend.style } } : {}) }; const trend = next.trend ? { trend: next.trend } : {};
    if (another) now = db.createVideo({ title: script.title, writtenBy: video.written_by }); else if (!db.move(id, video.status, 'making')) throw new UserError('That video changed a moment ago. Look at it again.', 'wrong_state');
    db.update(now.id, { facts, details: { plan: next, pid: process.pid, ...trend }, error: null }); tell({ title: script.title, lines: script.scenes.reduce((k, s) => k + sentences(s.narration).length, 0), face: next.face === 'off' ? null : next.face, did: { script: 'Your opening', facts: factsLine(facts) } }); note(`Opening: ${openings.list[openings.now].say}`);
    return finish({ db, video: now, plan: next, settings, onProgress, speakWith, faceMaker }, () => {
      if (another) { fs.mkdirSync(now.folder, { recursive: true }); for (const part of ['sources', 'media']) if (fs.existsSync(path.join(video.folder, part))) fs.cpSync(path.join(video.folder, part), path.join(now.folder, part), { recursive: true }); }
      if (another || openings.now !== plan.openings.now || mine) fs.writeFileSync(path.join(now.folder, 'script.md'), formatScript(script));
    });
  });
}
// Whether this pick can be made now. The page asks this before it starts anything.
export function checkPick(video, { n, another = false }) {
  const { plan, choose, allowed } = video.details ?? {}; const waiting = (video.status === 'waiting' && choose === 'opening') || (video.status === 'failed' && !allowed);
  if (!plan?.openings) throw new UserError(`"${video.title}" has no other openings.`, 'wrong_state'); if (another ? !['draft', 'approved', 'uploading', 'uploaded'].includes(video.status) : !waiting) throw new UserError(another ? 'That video isn\'t finished yet.' : 'That video isn\'t waiting for an opening.', 'wrong_state');
  if (n !== undefined && !(Number.isInteger(n) && n >= 0 && n < plan.openings.list.length)) throw new UserError('Pick one of the openings on the list.'); if (another && n === plan.openings.now) throw new UserError('That is the opening it already has. Pick another one.'); return plan;
}
// What the page shows of it.
export const openingsOf = ({ status, details }) => { const { plan, choose, allowed } = details ?? {}; return plan?.openings ? { now: plan.openings.now, list: plan.openings.list, waiting: status === 'waiting' && choose === 'opening', again: status === 'failed' && !allowed, another: ['draft', 'approved', 'uploading', 'uploaded'].includes(status) } : null; };

// A crash or a closed window leaves "making" behind. Say so, don't leave it spinning.
export function clearStale(db) {
  for (const v of db.videos()) if (v.status === 'making' && !(v.details?.pid && alive(v.details.pid))) {
    for (const f of ['unfinished.mp4', 'narration.wav', 'narration.wav.mix.wav', 'narration.wav.done.wav', 'sound-voice.pcm', 'sound-music.pcm', 'sound-effects.pcm', 'sound-mix.pcm', 'making.jpg', 'making.tmp']) try { fs.rmSync(path.join(v.folder, f), { force: true }); } catch { /* next time */ }
    dropCuts(v.folder); db.update(v.id, { status: 'failed', error: v.details?.choose === 'asks' ? 'It was stopped before it finished. Your recording and your list are kept. Open it and press Make the video.' : v.details?.plan?.openings && !v.details.allowed ? 'It was stopped before it finished. Press Carry on.' : v.details?.plan ? 'It was stopped before it finished. Press Carry on. A face that was already ordered isn\'t charged twice.' : canGoOn({ ...v, status: 'failed' }) ? 'It was stopped before it finished. Its script and its voice are kept, so press Go on with it.' : 'It was stopped before it finished. Make it again.' });
  }
}

export async function draftFromTopicList(db, options = {}) {
  const topic = db.takeTopic(); if (!topic) { log.info('The topic list is empty, so there is nothing to draft.'); return null; } tell({ topicId: topic.id });
  try { return await makeVideo({ db, topic: topic.topic, angle: topic.angle, ...options }); } catch (error) { db.returnTopic(topic.id); throw error; }
}
