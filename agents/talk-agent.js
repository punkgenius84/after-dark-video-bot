// Makes a video out of a recording of you, or out of a script with "hey AI" in it. First it
// listens and gets what you asked for, then it waits for you. Only after your OK it makes the video.
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, writeJsonFile } from '../utils/config.js';
import { Logger, UserError } from '../utils/logger.js';
import { withLock } from '../utils/lock.js';
import { chooseEngine, withVoice } from '../utils/tts.js';
import { note, tell } from '../utils/live.js';
import { SHORT_LIMIT, clock } from '../utils/timeline.js';
import { formatScript } from '../utils/script-file.js';
import { touchyScenes } from '../utils/footage-rules.js';
import { AUTO, colorsOf, needLook, pickLook, recentLooks } from '../utils/looks.js';
import { variantOf } from '../utils/looks/vary.js';
import { soundFor } from '../utils/sound-choices.js';
import { installPack } from '../utils/packs.js';
import { checkFacts } from './fact-check-agent.js';
import { applyMode, factMode } from '../utils/fact-mode.js';
import { missingListeners, listen, closeEars } from '../utils/ask/hear.js';
import { bringIn, cutVideo, keepWords, talkSound, talkVideo, talkWords } from '../utils/ask/record.js';
import { change, cutsOf, heardList, layCards, loadList, needsYou, ready, saveList } from '../utils/ask/list.js';
import { takeOut, talkScript, titleFrom } from '../utils/ask/talk.js';
import { fill, sceneOf } from '../utils/ask/fill.js';
import { moved } from '../utils/ask/cut.js';
import { chartFacts } from '../utils/ask/prices.js';
import { requestsIn } from '../utils/ask/find.js';
import { placeCards } from '../utils/ask/place.js';
import { finish } from '../pipeline.js';

const log = new Logger('talk'); const BUSY = 'Another video is being made. Wait for it to finish.'; const lock = (work) => withLock(path.join(paths.data, 'making.lock'), BUSY, work);

// The look, its colors and its variant stay with the video from here on.
function dress({ plan, script, title, db, settings }) { if (plan.theme === AUTO) { const pick = pickLook({ script, recent: recentLooks(db.videos()), settings }); Object.assign(plan, { theme: pick.id, lookWhy: pick.why }); note(`Look: ${pick.why}`); } plan.colors ??= colorsOf({ ...settings, theme: plan.theme }); plan.variant ??= variantOf(title, new Date()); }
// What filling needs to know about the video.
export function contextOf(video, list, more = {}) { return { folder: video.folder, format: list.format, title: list.title, careful: Boolean(list.careful), film: list.kind === 'video', settings: loadSettings(), ...more }; }
// Gets everything on the list that isn't there yet. onEach: after every one, so the page can show it.
export async function fillAll(video, list, { onEach = () => {}, ...more } = {}) { const todo = list.asks.filter((a) => ['on', 'maybe'].includes(a.state) && !a.got); let n = 0; for (const a of todo) { onEach(n / todo.length, a); a.got = await fill(a, contextOf(video, list, more)); note(a.got.problem ? `Needs you: ${a.text}` : `Got: ${a.text}`); saveList(video.folder, list); n += 1; } return list; }

// Your recording comes in. It ends as a video that waits for you to look at the list.
export async function startTalk({ db, file, name = '', title = '', format, theme, colors, sound, footage, onProgress = () => {}, hear = null, ...more }) {
  return lock(async () => {
    const settings = loadSettings(); if (theme && theme !== AUTO) needLook(theme); const heard = soundFor(settings, sound); for (const pack of hear ? [] : missingListeners()) await installPack(pack, { onProgress }); // once, about 250 MB
    const video = db.createVideo({ title: title || 'Your recording', writtenBy: 'you' }); db.update(video.id, { details: { pid: process.pid } }); tell({ video: video.id }); let step = 'Reading your recording';
    try {
      onProgress(step, 0); const got = await bringIn(file, video.folder, (p) => onProgress(step, p)); note(`Your recording: ${clock(got.seconds)}, ${got.video ? 'a video' : 'voice only'}`); const shape = format ?? (got.video ? (got.h > got.w ? 'short' : 'wide') : settings.format);
      step = 'Listening to you'; onProgress(step, 0); const said = listen(got.samples, { hear, onProgress: (p) => onProgress(step, p) }); closeEars(); if (said.words.length < 4) throw new UserError('I couldn\'t make out any words in that recording. Check the microphone, and try a quieter room.', 'nothing_said'); keepWords(video.folder, said);
      const asks = heardList(said); const gone = new Set(cutsOf(asks).flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i))); const kept = said.words.filter((_, i) => !gone.has(i)); if (kept.length < 3) throw new UserError('I only heard requests in that recording. Talk about your topic too, and say "hey AI" in between.', 'nothing_said'); const called = (title || titleFrom(kept, name) || 'My video').slice(0, 100); const careful = touchyScenes({ title: called, description: '', scenes: [{ heading: '', items: [], narration: kept.map((w) => w.text).join(' ') }] })[0];
      const list = saveList(video.folder, { version: 1, kind: got.video ? 'video' : 'voice', format: shape, title: called, careful, seconds: got.seconds, extra: Math.max(0, requestsIn(said).length - asks.length), ...(got.video ? { w: got.w, h: got.h } : {}), asks }); note(asks.length ? `Heard ${asks.filter((a) => a.state !== 'cut').length} things you asked for` : 'Heard no "hey AI" in it');
      const plan = { script: { title: called, scenes: [] }, voice: null, format: shape, theme: theme ?? settings.theme, colors: colors ?? null, variant: null, face: 'off', sound: heard, footage: got.video ? 'off' : footage ?? settings.footage, asks: got.video ? 'video' : 'voice' };
      // The look is picked now that the words are known, so what you look over is in it.
      const { script } = talkScript(takeOut({ samples: got.samples, words: said.words, requests: cutsOf(asks) }), { title: called }); dress({ plan, script, title: called, db, settings }); db.update(video.id, { title: called }); tell({ title: called }); step = 'Getting what you asked for'; onProgress(step, 0); await fillAll(video, list, { ...more, onEach: (p) => onProgress(step, p) }); return db.update(video.id, { status: 'waiting', details: { plan, choose: 'asks' }, error: null });
    } catch (error) { db.update(video.id, { status: 'failed', details: { step }, error: error instanceof UserError ? error.message : `It stopped while ${step.toLowerCase()}. See data/logs/agent.log.` }); if (!(error instanceof UserError)) log.error(error.message, error); throw error; }
  });
}

// The recording without the requests, as a script with its timing, and a card for each thing you
// asked for. Nothing is spoken and nobody is asked.
export async function layTalk(video, list, { onProgress = () => {} } = {}) {
  const said = talkWords(video.folder); if (!said) throw new UserError('What I heard in this recording isn\'t in its folder any more. Add the recording again.', 'not_found'); const samples = talkSound(video.folder); const film = list.kind === 'video' ? talkVideo(video.folder) : null; if (list.kind === 'video' && !film) throw new UserError('Your video isn\'t in its folder any more. Add it again.', 'not_found'); const cuts = cutsOf(list.asks); const on = ready(list);
  const spotOf = (cut) => (a) => (a.by === 'said' && !a.moved ? cut.spots[cuts.findIndex((c) => c.from === a.from)] ?? 0 : a.after < 0 ? 0 : moved(said.words[a.after].end, cut.pieces) + 0.05); let cut = takeOut({ samples, words: said.words, requests: cuts, fps: film ? 30 : null });
  // Something you asked for at the very end needs a moment to be seen.
  if (!film && on.length) { const tail = Math.max(...on.map((a) => spotOf(cut)(a) + Math.min(a.seconds ?? 5, a.want.kind === 'law' ? 6 : 4.5))) - cut.words.at(-1).end; if (tail > 1.4) cut = takeOut({ samples, words: said.words, requests: cuts, tail: Math.min(tail, 9) }); }
  const { script, timeline } = talkScript(cut, { title: list.title }); if (list.format === 'short' && timeline.seconds > SHORT_LIMIT) throw new UserError(`Without your requests this is ${clock(timeline.seconds)}, and a YouTube Short can be 3 minutes at most. Pick Wide.`, 'too_long');
  const cards = layCards(on.map((ask) => ({ ask, at: spotOf(cut)(ask) })), { ends: timeline.scenes.flatMap((s) => s.sentences.map((x) => x.end)), seconds: timeline.seconds }).map((c) => ({ ...c, scene: sceneOf(c.ask, video.folder, list.format) }));
  const sources = on.map((a) => a.got.source).filter(Boolean).filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i); const credits = [...new Set(on.flatMap((a) => a.got.credit ?? []))]; const out = { ...script, sources, talk: { timeline }, asks: { cards: async () => cards, credits } }; if (!film) return out;
  onProgress('Cutting your video', 0); const to = path.join(video.folder, 'recording', 'cut.mp4'); const { w, h } = await cutVideo(film, cut.pieces, to, { w: list.w, h: list.h, onProgress: (p) => onProgress('Cutting your video', p) }); const placed = await placeCards(cards, { file: to, w, h, format: list.format, seconds: timeline.seconds, sentences: timeline.scenes.flatMap((x) => x.sentences), onProgress: (p) => onProgress('Finding a spot beside you', p) });
  return { ...out, asks: { cards: async () => placed.cards, shift: placed.shift, credits }, over: { file: to, seconds: timeline.seconds, own: { start: 0, end: timeline.seconds, whole: placed.whole, sides: 'blur', slow: 1, loop: false, sound: 'off', bare: true }, captions: true, voiceLonger: 'freeze', videoLonger: 'play' } };
}

// Your OK. Makes the video from the list as it stands.
export async function goOn({ db, id, onProgress = () => {}, speakWith, faceMaker }) {
  const video = db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found'); const list = loadList(video.folder); const { plan, choose } = video.details ?? {}; if (!list || !plan?.asks || choose !== 'asks' || !['waiting', 'failed'].includes(video.status)) throw new UserError(`"${video.title}" isn't waiting for a look at its list.`, 'wrong_state'); const open = needsYou(list); if (open.length) throw new UserError(`${open.length === 1 ? 'One thing still needs' : `${open.length} things still need`} you: ${open[0].why}`, 'needs_answer');
  return lock(async () => {
    if (plan.asks === 'typed' && !speakWith) chooseEngine(withVoice(loadSettings(), plan.voice)); if (!db.move(id, video.status, 'making')) throw new UserError('That video changed a moment ago. Look at it again.', 'wrong_state'); const settings = withVoice(loadSettings(), plan.voice); const next = { ...plan }; db.update(id, { title: list.title, details: { plan, choose: 'asks', pid: process.pid }, error: null }); tell({ video: id, title: list.title }); let shown;
    try {
      if (plan.asks !== 'typed') {
        shown = await layTalk(video, list, { onProgress }); const script = { ...shown }; for (const k of ['talk', 'asks', 'over']) delete script[k];
        fs.writeFileSync(path.join(video.folder, 'script.md'), formatScript(script)); if (shown.over) writeJsonFile(path.join(video.folder, 'media.json'), { over: { talk: true } }); const read = sourcesOf(video, list); keepRead(video, script.sources, read); db.update(id, { facts: applyMode(checkAsked(script, read, list), factMode(settings.factCheck)) });
        tell({ lines: shown.talk.timeline.scenes.reduce((n, s) => n + s.sentences.length, 0), face: null, clips: next.footage === 'on', did: { script: 'Your own words', voice: clock(shown.talk.timeline.seconds) } });
      } else { const facts = checkAsked(plan.script, [...typedSources(video, plan), ...sourcesOf(video, list)], list); db.update(id, { facts: applyMode(facts, factMode(settings.factCheck), { basis: video.facts?.basis ?? null }) }); }
    } catch (error) { db.update(id, { status: 'failed', details: { plan, choose: 'asks' }, error: error.message }); throw error; }
    return finish({ db, video: db.video(id), plan: next, settings, onProgress, speakWith, faceMaker, asked: shown ?? null });
  });
}
// A figure you only asked to see on screen is checked like one that is said. And somebody who
// talks for real may speak from experience, which the bot's own voice can't.
export function checkAsked(script, sources, list) {
  const extra = ready(list).filter((a) => ['number', 'words'].includes(a.want.kind)).map(({ got: { scene } }) => ({ heading: scene.heading ?? '', big: scene.big ?? '', label: scene.label ?? '', items: scene.items ?? [], narration: '' })); const facts = checkFacts({ ...script, scenes: [...script.scenes, ...extra] }, sources); const last = script.scenes.length;
  for (const x of [...facts.figures, ...facts.warnings]) if (Number(/^scene (\d+)$/.exec(x.where)?.[1]) > last) x.where = 'what you asked for on screen';
  if (list.kind === 'typed') return facts; const warnings = facts.warnings.filter((w) => !/synthetic voice/.test(w.why)); return { ...facts, warnings, needsReview: warnings.length > 0 || facts.figures.some((f) => ['not found', 'not checked'].includes(f.status)), summary: facts.summary.replace(/, \d+ wording warnings?/, warnings.length ? `, ${warnings.length} wording warning${warnings.length > 1 ? 's' : ''}` : '') };
}
// What the script's own sources said when it was made.
function typedSources(video, { script }) { return script.sources.map((s, i) => { try { return { ...s, text: fs.readFileSync(path.join(video.folder, 'sources', `${i + 1}.txt`), 'utf8').split('\n').slice(3).join('\n') }; } catch { return { ...s, error: 'it couldn\'t be read when this was made' }; } }); }
// The pages and numbers it was given, so a figure you said can be checked against them.
export function sourcesOf(video, list) { return ready(list).filter((a) => a.got.source).map((a) => { let text = ''; try { text = fs.readFileSync(path.join(video.folder, 'asks', a.id, 'page.txt'), 'utf8').split('\n').slice(3).join('\n'); } catch { const { scene } = a.got; text = scene?.kind === 'chart' && scene.data?.series ? chartFacts(scene.data) : a.got.says ?? ''; } return { name: a.got.source.name, url: a.got.source.url, text, ...(text ? {} : { error: 'nothing was read' }) }; }); }
// They stay with the video, in the order the script names them, so a Short that is cut out of it later has them too.
function keepRead(video, sources, read) { const to = path.join(video.folder, 'sources'); for (const [i, s] of sources.entries()) { const file = path.join(to, `${i + 1}.txt`); const text = read.filter((r) => r.url === s.url && r.text).map((r) => r.text).join('\n\n'); fs.rmSync(file, { force: true }); if (!text) continue; fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(file, `${s.name}\n${s.url}\n\n${text}`); } }
// For a script that the bot's voice reads: where each request goes is only known once it is spoken.
export function typedCards(video, plan) {
  const list = loadList(video.folder); const on = list ? ready(list) : []; if (!on.length) return null; const sources = on.map((a) => a.got.source).filter(Boolean); const credits = [...new Set(on.flatMap((a) => a.got.credit ?? []))]; const cards = async (timeline) => layCards(on.map((ask) => ({ ask, at: spotIn(timeline, ask.spot) })), { ends: timeline.scenes.flatMap((s) => s.sentences.map((x) => x.end)), seconds: timeline.seconds }).map((c) => ({ ...c, scene: sceneOf(c.ask, video.folder, plan.format) }));
  return (script) => ({ ...script, sources: [...script.sources, ...sources.filter((s, i) => !script.sources.some((x) => x.url === s.url) && sources.findIndex((x) => x.url === s.url) === i)], asks: { cards, credits } });
}
// A script of yours with "hey AI" typed in it: it gets everything, and waits for you.
export async function startTyped({ video, script, asks, format, careful, more = {}, onProgress = () => {} }) { const list = saveList(video.folder, { version: 1, kind: 'typed', format, title: script.title, careful, scenes: script.scenes.map((s) => ({ heading: s.heading, words: s.narration.split(/\s+/).filter(Boolean).length })), asks }); const step = 'Getting what you asked for'; onProgress(step, 0); await fillAll(video, list, { ...more, onEach: (p) => onProgress(step, p) }); return list; }
// The moment after word number "word" of a scene.
export function spotIn(timeline, { scene, word }) {
  const s = timeline.scenes[scene]; if (!s) return timeline.seconds; if (word <= 0) return Math.max(0, s.start); let left = word; for (const line of s.sentences) { const words = line.text.split(/\s+/); if (left > words.length) { left -= words.length; continue; } if (left === words.length) return line.end + 0.05; const w = line.words?.[left - 1]; return w ? w.end : line.start + (line.end - line.start) * left / words.length; } return s.end - 0.05;
}
