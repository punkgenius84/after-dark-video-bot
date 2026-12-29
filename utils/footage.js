// Real footage for a script: finds a clip for every shot, keeps the choice so it can be
// changed, and cuts the clips to the voice. It never stops a video from being made: what
// can't be found or reached is left out, and it says so.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { writeJsonFile } from './config.js';
import { Logger, UserError } from './logger.js';
import { mediaItem } from './media.js';
import { note } from './live.js';
import { askPicture, footageHome, SourceBusy, tidyAnswers } from './footage-net.js';
import { LOOSE, SITES, creditLines, ready, search } from './footage-sources.js';
import { nasaFits, refuse, refuseSeen, touchyScenes } from './footage-rules.js';
import { MODES, aiWords, cutShots, searchWords, shotTimes } from './footage-words.js';
import { clipId, clipOf, cutScene, lightOf, getClip, sourceOf, tidyClips } from './footage-clips.js';
import { canSee, lookAt } from './footage-eyes.js';
import { PANE } from './footage-look.js';

const log = new Logger('footage');
const SHOWN = 8; // how many other clips a shot keeps for the page
const say = (error) => (error.cause?.code ?? error.message);

/* the plan: what each shot shows, kept beside the other data and found again by its script */
const planFile = (script, format) => path.join(footageHome(), 'plans', `${crypto.createHash('sha256').update(`${path.resolve(script)}|${format}`).digest('hex').slice(0, 24)}.json`);
export function loadPlan(script, format) { try { const p = JSON.parse(fs.readFileSync(planFile(script, format), 'utf8')); return p.version === 1 ? p : null; } catch { return null; } }
export function savePlan(script, format, plan) { writeJsonFile(planFile(script, format), plan); return plan; }

// Clips of the last videos, so the next one doesn't show them again.
const usedFile = () => path.join(footageHome(), 'used.json');
function recent(leaveOut) { try { return new Set(JSON.parse(fs.readFileSync(usedFile(), 'utf8')).filter((v) => v.video !== leaveOut).slice(-10).flatMap((v) => v.keys)); } catch { return new Set(); } }
export function remember(video, keys) { if (!keys.length) return; let all = []; try { all = JSON.parse(fs.readFileSync(usedFile(), 'utf8')); } catch { /* the first */ } writeJsonFile(usedFile(), [...all.filter((v) => v.video !== video), { video, keys }].slice(-60)); }

/* choosing */
const stem = (w) => w.replace(/^(.{3,}?)(?:ing|ies|es|ed|s)$/, '$1').replace(/^(.{3,})[ey]$/, '$1');
// Words that mean the same thing on these sites, and words that only say how something is filmed.
const SAME = ['phone smartphone telephone mobile cellphone iphone', 'cash money dollar bill banknote currency', 'lock padlock', 'computer laptop pc notebook', 'code coding programming programmer', 'court courthouse courtroom', 'house home', 'photo picture photograph', 'crypto cryptocurrency bitcoin', 'stock trading market', 'lab laboratory', 'writing write handwriting', 'typing type', 'car vehicle automobile', 'sea ocean', 'road highway street', 'jail prison', 'paper paperwork document', 'space universe galaxy'];
const FILMED = new Set(['old', 'hands', 'hand', 'screen', 'animation', 'aerial', 'timelapse', 'glowing', 'quiet', 'slow', 'motion', 'table', 'desk', 'ringing', 'vibrating']); const same = new Map(SAME.flatMap((g) => g.split(' ').map((w) => [stem(w), stem(g.split(' ')[0])]))); const root = (w) => same.get(stem(w)) ?? stem(w);
// How much of what was asked for the clip's own words name, from 0 to 1.
export function match(words, c) { const all = words.toLowerCase().split(/\s+/).filter((w) => w && !LOOSE.has(w)); const main = all.filter((w) => !FILMED.has(w)); const want = [...new Set((main.length ? main : all).map(root))]; if (!want.length) return 0; const has = new Set((c.words ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(root)); return want.filter((w) => has.has(w)).length / want.length; }
// Good enough to go in by itself. The clip's words have to name the thing, or Gemini has to say
// it clearly shows it. Anything less stays in the list for the owner to press, and the scene is drawn.
const NAMED = 0.6; export function fitsWell(c, seen, typed = false) { const m = match(c.asked ?? '', c); if (seen?.fits === 0) return false; return m >= (typed ? 0.5 : NAMED) || (seen?.fits === 2 && m > 0.3); }
export function score(c, { words, rank, turn = 0, tall, sharp, seconds, seen, used }) {
  const paid = ['pexels', 'pixabay'].includes(c.source); const named = match(words, c); let n = named * 1.4 + (named >= NAMED ? 1 : 0) - turn * 0.3 + (paid ? 0.7 : 0.2) + (1 - Math.min(rank, 24) / 24) * 0.6 - (c.old ? 0.3 : 0);
  if (c.w) n += ((c.h > c.w) === tall ? 0.35 : 0) + (Math.min(c.w, c.h) >= sharp * 0.95 ? 0.25 : -0.2); if (c.seconds) n += c.seconds >= seconds ? 0.25 : -0.5; if (seen) n += [-3, 0, 1.2][seen.fits] - (seen.face ? 0.2 : 0); return n - (used.has(c.key) ? 1.6 : 0);
}
const enough = (c, seconds) => (!c.seconds || (c.seconds >= Math.max(3, seconds * 0.7) && c.seconds <= 1500)) && (!c.w || Math.min(c.w, c.h) >= 360);
const sharpFor = (mode) => (mode === 'full' ? 1080 : 720);

// Runs a few things side by side, and keeps their order.
async function some(list, width, work) { let at = 0; const out = new Array(list.length); await Promise.all(Array.from({ length: Math.min(width, list.length) }, async () => { while (at < list.length) { const i = at; at += 1; out[i] = await work(list[i], i); } })); return out; }

class Finder {
  constructor({ script, tall, how }) { Object.assign(this, { script, tall, how }); this.down = new Map(); this.failed = new Map(); this.left = { people: 0, brand: 0 }; this.scriptText = `${script.title} ${script.description} ${script.scenes.map((s) => s.narration).join(' ')}`; }
  async ask(source, words, page = 1) {
    if (this.down.has(source) || !ready(source)) return [];
    try { const found = await search(source, words, { tall: this.tall, page, ...this.how }); this.failed.delete(source); return found; } catch (error) {
      this.how.signal?.throwIfAborted(); const n = (this.failed.get(source) ?? 0) + 1; this.failed.set(source, n);
      // One hiccup is a hiccup. After two, or a clear no, this site is left alone for the rest of the run.
      if (error instanceof SourceBusy || error.code === 'bad_key' || n > 1) { this.down.set(source, error.code === 'bad_key' ? `${SITES[source]} didn't accept its key. Paste it again in Setup.` : `${SITES[source]} couldn't be used: ${say(error)}.`); note(this.down.get(source)); } return [];
    }
  }
  // Pexels and Pixabay first, when there is a key. The open collections fill in, or do it alone.
  async forShot(shot, words, careful) {
    const all = new Map(); const eyes = canSee(); const add = (list, w) => { const turn = words.indexOf(w); let good = 0; for (const [rank, c] of list.entries()) { const had = all.get(c.key); if (had) { if (match(w, c) > match(had.asked, c)) Object.assign(had, { asked: w, turn, rank }); continue; } if (!enough(c, shot.seconds)) continue; const no = refuse(c, { careful, eyes }); if (no) { if (no in this.left) this.left[no] += 1; continue; } const open = !['pexels', 'pixabay'].includes(c.source); if (open && match(w, c) < 0.5) continue; all.set(c.key, { ...c, rank, turn, asked: w }); good += match(w, c) >= NAMED ? 1 : 0; } return good; };
    const shop = ['pixabay', 'pexels'].filter((s) => ready(s)); const space = nasaFits(shot.text, this.scriptText); let good = 0;
    for (const w of words) {
      if (space) good += add(await this.ask('nasa', w), w); if (shop.length) for (const list of await Promise.all(shop.map((s) => this.ask(s, w)))) good += add(list, w);
      if (good < 3) { good += add(await this.ask('commons', w), w); if (good < 3) good += add(await this.ask('archive', w), w); } if (good >= 6) break;
    } return [...all.values()];
  }
}

const pictureOf = async (c, how) => { const file = path.join(footageHome(), 'thumbs', `${clipId(c.key)}.img`); try { return fs.readFileSync(file); } catch { /* not here yet */ } const b = await askPicture(c.source, c.thumb, how); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); return b; };
export const thumbOf = pictureOf;
const slim = ({ rank, turn, ...c }) => c;

// Cuts the script into shots, and gives the ones whose words didn't change what they had before.
function carryOver(script, format, old, modes) {
  const shots = cutShots(script, { tall: format === 'short', modes }); const careful = touchyScenes(script); const before = new Map((old?.shots ?? []).map((s) => [s.text, s])); const ask = searchWords(shots, script); const clips = {};
  for (const [i, s] of shots.entries()) {
    const b = before.get(s.text); before.delete(s.text); Object.assign(s, { careful: careful[s.scene], words: b?.typed ? b.words : ask[i], typed: Boolean(b?.typed), none: Boolean(b?.none), pick: null, others: [] }); if (!b) continue;
    // A plan made before clips had to fit (2.5.0) keeps only the ones that do.
    const was = b.pick?.key && old.clips[b.pick.key]; const stays = was && (old.strict || b.pick.chosen || b.typed || (ask[i].includes(was.asked) && fitsWell(was)));
    if (b.pick?.own ? mediaItem(b.pick.own) : stays) { s.pick = b.pick; s.words = b.words; } s.others = b.others.filter((k) => old.clips[k]); for (const k of [b.pick?.key, ...s.others]) if (k && old.clips[k]) clips[k] = old.clips[k];
  } return { shots, clips };
}
// The plan as it stands for the script as it is now. Asks nobody anything.
export function currentPlan(script, format, old) { return old && { ...old, format, ...carryOver(script, format, old, old.modes) }; }

// The whole search. "old" is an earlier plan: shots whose words didn't change keep their clip.
export async function findFootage({ script, format, old = null, modes = {}, video = null, ai = false, onProgress = () => {}, again = false, ...how }) {
  const tall = format === 'short'; const wantModes = { ...(old?.modes ?? {}), ...modes }; const { shots, clips } = carryOver(script, format, again ? null : old, wantModes); const careful = touchyScenes(script); const finder = new Finder({ script, tall, how }); const used = recent(video); if (again) for (const s of old?.shots ?? []) if (s.pick?.key) used.add(s.pick.key); const notes = []; tidyAnswers();
  const open = shots.filter((s) => s.mode !== 'off' && !s.pick && !s.none); onProgress('Finding footage', 0);
  if (ai && open.length) try { const got = await aiWords(shots, script, careful, how); if (got) { shots.forEach((s, i) => { if (!s.pick && !s.typed && got.words[i]) s.words = got.words[i]; }); note(`Search words by ${got.by}`); } } catch (error) { how.signal?.throwIfAborted(); note(`The AI didn't help with the search words (${say(error).replace(/^Gemini didn't write the script\. /, '').replace(/ \([^()]*\|.*$/, '').replace(/\.$/, '')}), so I used my own`); }

  let done = 0; const lists = await some(open, 3, async (s) => { const list = await finder.forShot(s, s.words, s.careful); done += 1; onProgress('Finding footage', done / open.length); note(s.words.length ? `${list.length ? `Found ${list.length} for` : 'Found nothing for'} "${s.words[0]}"` : `Nothing to look for in "${s.text.slice(0, 60)}", so it keeps its drawn picture`); return list; }); const seen = new Map();
  const order = () => open.forEach((s, i) => { for (const c of lists[i]) c.score = score(c, { words: c.asked, rank: c.rank, turn: c.turn, tall, sharp: sharpFor(s.mode), seconds: s.seconds, seen: seen.get(c.key), used }); lists[i].sort((a, b) => b.score - a.score); }); order();
  if (canSee() && lists.some((l) => l.length)) {
    onProgress('Looking at the clips', 0); const top = [...new Map(lists.flatMap((l) => l.slice(0, 4)).map((c) => [c.key, c])).values()]; const items = (await some(top, 6, async (c) => { try { return { c, picture: await pictureOf(c, how), words: c.asked }; } catch { return null; } })).filter(Boolean);
    try { (await lookAt(items, how)).forEach((x, i) => { if (x) seen.set(items[i].c.key, x); }); open.forEach((s, i) => { lists[i] = lists[i].filter((c) => { const no = refuseSeen(seen.get(c.key), s); if (no in finder.left) finder.left[no] += 1; return !no; }); }); order(); note(`Gemini looked at ${items.length} clips`); } catch (error) { how.signal?.throwIfAborted(); notes.push('Gemini couldn\'t look at the clips this time, so faces and company names were only checked by the words of each clip.'); note(`Gemini couldn't look: ${say(error)}`); for (const [i, s] of open.entries()) lists[i] = lists[i].filter((c) => !refuse(c, { careful: s.careful })); }
  }
  // Hardest first: the shot with the fewest choices picks before the ones with many.
  const taken = new Set(shots.map((s) => s.pick?.key).filter(Boolean)); const makers = new Map(); const queue = open.map((s, i) => ({ s, list: lists[i] })).sort((a, b) => a.list.length - b.list.length); const next = (list, typed) => { let best = null; for (const c of list) if (!taken.has(c.key) && fitsWell(c, seen.get(c.key), typed)) { const n = c.score - (makers.get(`${c.source} ${c.by}`) ?? 0) * 0.35; if (!best || n > best.n) best = { c, n }; } return best?.c ?? null; };
  for (const q of queue) { q.c = next(q.list, q.s.typed); if (q.c) { taken.add(q.c.key); makers.set(`${q.c.source} ${q.c.by}`, (makers.get(`${q.c.source} ${q.c.by}`) ?? 0) + 1); } }
  const got = shots.filter((s) => s.pick?.key && !clipOf(clipId(s.pick.key))).map((s) => ({ s, list: s.others.map((k) => clips[k]), c: clips[s.pick.key] })); const fetchAll = [...got, ...queue]; let finished = 0; let bytes = 0; let full = false;
  const any = fetchAll.some((q) => q.c); const step = () => { if (any) onProgress('Downloading the clips', Math.min(1, finished / fetchAll.length)); }; step(); const away = (q) => { q.list = q.list.filter((c) => c.key !== q.c.key); q.c = next(q.list, q.s.typed); if (q.c) taken.add(q.c.key); };
  const fetchOne = async (q) => {
    for (let go = 0; q.c && go < 4 && !full; go += 1) {
      try { q.clip = await getClip(q.c, { need: q.s.seconds, sharp: sharpFor(q.s.mode), onBytes: (n) => { bytes += n; }, ...how }); q.s.pick = { key: q.c.key }; finished += 1; step(); return; } catch (error) {
        how.signal?.throwIfAborted(); if (error.code === 'missing_program') throw error; if (error.code === 'no_space') { full = true; notes.push('This PC has less than 1.5 GB free, so I stopped getting clips. Delete something, or set DATA_DIR in .env to another drive.'); break; } note(`Skipped a clip from ${SITES[q.c.source]}: ${say(error)}`); log.warn(`${q.c.key}: ${say(error)}`); away(q);
      }
    } q.s.pick = null; finished += 1; step();
  };
  await some(fetchAll, 2, fetchOne);
  // Next to a crime story the clips themselves are looked at once more, at three moments. The
  // small picture of a site may be from another part of it.
  for (let round = 0, list = queue.filter((q) => q.s.careful && q.s.pick && canSee()); list.length && round < 3; round += 1) {
    onProgress('Looking at the clips', 0); let bad; try { const looks = await lookAt(list.flatMap((q) => [0, 1, 2].map((k) => ({ picture: fs.readFileSync(path.join(path.dirname(q.clip.file), `look-${k}.jpg`)), words: q.c.asked ?? q.s.words[0] }))), how); bad = list.map((q, i) => { const three = looks.slice(i * 3, i * 3 + 3); return three.some((x) => !x) ? refuse(q.c, { careful: true }) : three.map((x) => refuseSeen({ ...x, fits: 1 }, q.s)).find(Boolean); }); } catch (error) { how.signal?.throwIfAborted(); bad = list.map((q) => refuse(q.c, { careful: true })); }
    const redo = list.filter((q, i) => { if (bad[i] in finder.left) finder.left[bad[i]] += 1; return bad[i]; }); for (const q of redo) { q.s.pick = null; away(q); } if (round === 2) break; await some(redo, 2, fetchOne); list = redo.filter((q) => q.s.pick);
  }
  for (const q of queue) { q.s.others = q.list.filter((c) => c.key !== q.s.pick?.key).slice(0, SHOWN).map((c) => c.key); for (const c of q.list.filter((x) => x.key === q.s.pick?.key || q.s.others.includes(x.key))) clips[c.key] = slim(c); } for (const q of got) if (q.s.pick?.key) q.s.others = q.s.others.filter((k) => k !== q.s.pick.key);
  notes.push(...finder.down.values()); const wanted = shots.filter((s) => s.mode !== 'off' && !s.none); const have = wanted.filter((s) => s.pick).length; if (bytes) note(`Downloaded ${Math.round(bytes / 1e6)} MB of clips`); note(`Footage: ${have} of ${wanted.length} shots`);
  if (finder.left.people || finder.left.brand) notes.push(`Left out ${finder.left.people + finder.left.brand} clips that show a person next to a sensitive story, or a company's name.`); if (!ready('pexels') && !ready('pixabay') && have < wanted.length) notes.push('Add a free Pixabay key in Setup and there is a lot more to pick from. The other scenes use the moving look.'); else if (have < wanted.length) notes.push(`${wanted.length - have} of ${wanted.length} shots keep the drawn look, because no clip fit their words well enough. Press one to pick a clip yourself.`);
  return { version: 1, strict: true, format, modes: wantModes, shots, clips, notes, eyes: canSee() && seen.size > 0, made: new Date().toISOString() };
}

/* changing it by hand */
// A picture of yours as two seconds of video, only for the frames on the page.
const stillFile = (id, format) => path.join(footageHome(), 'stills', `${id}-${format}.mp4`);
async function stillClip(m, format) { const file = stillFile(m.id, format); if (fs.existsSync(file)) return; fs.mkdirSync(path.dirname(file), { recursive: true }); const [w, h] = format === 'short' ? [720, 1280] : [1280, 720]; await cutScene([{ start: 0, end: 2, source: { file: m.file, still: true } }], { w, h, file }); }
const theShot = (plan, n) => { const s = plan?.shots?.[n]; if (!s || s.mode === 'off') throw new UserError('That shot is gone. Press Find footage again.', 'not_found'); return s; };
export async function moreFor(plan, script, n, words, { page = 1, ...how } = {}) {
  const s = theShot(plan, n); const typed = String(words ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!typed) throw new UserError('Type what the clip should show, like "phone on a table".'); const finder = new Finder({ script, tall: plan.format === 'short', how }); const list = await finder.forShot(s, [typed], s.careful);
  list.forEach((c) => { c.score = score(c, { words: typed, rank: c.rank, tall: plan.format === 'short', sharp: sharpFor(s.mode), seconds: s.seconds, used: recent() }); }); list.sort((a, b) => b.score - a.score); const taken = new Set(plan.shots.map((x) => x.pick?.key)); const shown = list.filter((c) => !taken.has(c.key)).slice(0, 16); for (const c of shown) plan.clips[c.key] = slim(c); s.others = shown.map((c) => c.key); s.words = [typed, ...s.words.filter((w) => w !== typed)].slice(0, 3); s.typed = true;
  return { found: shown.length, notes: [...finder.down.values()], left: finder.left.people + finder.left.brand };
}
export async function choose(plan, n, what, how = {}) {
  const s = theShot(plan, n);
  if (what.none) { s.pick = null; s.none = true; return; }
  if (what.own) {
    const m = mediaItem(what.own); if (!m) throw new UserError('That file isn\'t on this PC any more. Add it again.', 'no_media'); if (m.kind !== 'video') { await stillClip(m, plan.format); s.pick = { own: m.id }; s.none = false; return; }
    const at = (v, or) => { if (v === undefined || v === null || v === '') return or; const x = Number(v); if (!(x >= 0)) throw new UserError('Type the start and the end like 0:05 or 1:20.'); return x; }; const start = at(what.start, 0); const end = Math.min(at(what.end, m.seconds), m.seconds); if (end - start < Math.min(0.5, m.seconds) - 1e-6) throw new UserError(`The end has to be at least half a second after the start, and this video is ${m.seconds.toFixed(1)} seconds long.`); if (!['off', 'low', 'on', undefined].includes(what.sound)) throw new UserError('Its own sound can be off, low or on.');
    s.pick = { own: m.id, start, end, sound: m.sound ? what.sound ?? 'off' : 'off' }; s.none = false; return;
  }
  const c = plan.clips[what.key]; if (!c || ![...s.others, s.pick?.key].includes(what.key)) throw new UserError('That clip isn\'t in the list any more. Search again.', 'not_found'); if (plan.shots.some((x) => x !== s && x.pick?.key === what.key)) throw new UserError('That clip is already in this video. Pick another one, so nothing repeats.');
  try { await getClip(c, { need: s.seconds, sharp: sharpFor(s.mode), ...how }); } catch (error) { if (error.code === 'missing_program') throw error; throw new UserError(`That clip can't be used: ${say(error)}. Pick another one.`, 'bad_clip'); }
  const old = s.pick?.key; s.pick = { key: what.key, chosen: true }; s.none = false; s.others = [...(old && old !== what.key ? [old] : []), ...s.others.filter((k) => k !== what.key)].slice(0, 16);
}
export function setMode(plan, scene, mode) { if (!MODES.includes(mode) || !Number.isInteger(scene)) throw new UserError('Pick how the clip shows.'); if (plan.format === 'short' && mode === 'window') throw new UserError('A tall video has no room for a frame beside the words.'); plan.modes[scene] = mode; }

/* into the video */
// The shots that have a clip. One without goes along with the shot before or after it.
function filled(plan, root) {
  const scenes = new Map(); for (const s of plan.shots) { if (s.mode === 'off') continue; const source = s.none ? null : sourceOf(s.pick, root); const list = scenes.get(s.scene) ?? []; scenes.set(s.scene, list); list.push({ ...s, source }); }
  for (const [n, list] of scenes) { const out = []; for (const s of list) { if (s.source) { if (!out.length && s.from) Object.assign(s, { from: 0, clear: false }); out.push(s); } else if (out.length) { out.at(-1).to = s.to; out.at(-1).clear &&= Boolean(s.clear); } } if (out.length) scenes.set(n, out); else scenes.delete(n); } return scenes;
}
// For the page, before anything is spoken: each scene with the clip of its last shot that has words over it.
export function previewFootage(script, plan) {
  if (!plan) return script; const scenes = [...script.scenes]; for (const [n, list] of filled(plan)) { const s = list.filter((x) => !x.clear).at(-1) ?? list.at(-1); if (!scenes[n]) continue; const file = s.source.still ? stillFile(s.pick.own, plan.format) : s.source.file; if (!fs.existsSync(file)) continue; const own = { start: s.source.start ?? 0, end: (s.source.start ?? 0) + (s.source.seconds ?? 2), slow: 1, whole: false }; scenes[n] = s.mode === 'full' ? { ...scenes[n], kind: 'clip', icon: '', clipFile: file, own: { ...own, cut: true, loop: true, sound: 'off' } } : { ...scenes[n], back: { file, mode: s.mode, own } }; } return { ...script, scenes };
}

const cutFolder = (folder) => path.join(folder, 'cut'); export const dropCuts = (folder) => { try { fs.rmSync(cutFolder(folder), { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); } catch { /* the next look takes it away */ } };
// After the voice: cuts one file for each scene. fits(scene, time) says if the words still fit beside a frame.
export async function layFootage(script, timeline, plan, folder, { format, fits = async () => true, faces = [], onProgress = () => {} }) {
  const tall = format === 'short'; const [W, H] = tall ? [1080, 1920] : [1920, 1080]; const scenes = [...script.scenes]; const all = filled(plan); const sounds = []; const proof = []; dropCuts(folder); fs.mkdirSync(cutFolder(folder), { recursive: true }); let n = 0;
  for (const [index, list] of all) {
    const scene = scenes[index]; const time = timeline.scenes[index]; if (!scene || !time) continue; const shots = list.map((s) => ({ ...s, ...shotTimes(s, time) })); shots.forEach((s, i) => { s.end = shots[i + 1]?.start ?? time.end; }); shots[0].start = time.start; let { mode } = list[0]; if (faces.includes(index) || (mode === 'window' && (tall || !await fits({ ...scene, back: { mode, file: '' } }, time)))) mode = 'behind';
    const [w, h] = mode === 'window' ? [PANE.w, PANE.h] : mode === 'behind' ? [W * 2 / 3, H * 2 / 3] : [W, H]; const { file, from } = await cutScene(shots, { w, h, file: path.join(cutFolder(folder), `scene-${index + 1}.mp4`) });
    const light = mode === 'behind' ? await lightOf(file, shots) : [];
    scenes[index] = mode === 'full' ? { ...scene, kind: 'clip', icon: '', clipFile: file, own: { start: 0, end: time.end - time.start, slow: 1, whole: false, loop: false, sound: 'off', cut: true } } : { ...scene, back: { file, mode, from, shots: shots.map(({ start, end, clear }, i) => ({ start, end, clear, light: light[i] })) } };
    for (const s of shots) { if (s.source.sound && s.source.sound !== 'off') sounds.push({ start: s.start, end: s.end, clipFile: s.source.file, own: { sound: s.source.sound, start: s.source.start, end: s.source.start + s.source.seconds, slow: 1, loop: false } }); const { clip } = s.source; proof.push({ scene: index + 1, from: Number(Math.max(0, s.start).toFixed(2)), to: Number(s.end.toFixed(2)), ...(clip ? { source: SITES[clip.source], key: clip.key, title: clip.title, by: clip.by, page: clip.page, license: clip.license, got: clip.got, searched: s.words[0] } : { source: 'Your own file', title: s.source.name }) }); } n += 1; onProgress(n / all.size);
  }
  const clips = [...all.values()].flat().map((s) => s.source.clip).filter(Boolean); const wanted = plan.shots.filter((s) => s.mode !== 'off' && !s.none).length; const about = { shots: proof, credits: creditLines(clips), have: plan.shots.filter((s) => s.mode !== 'off' && !s.none && sourceOf(s.pick)).length, wanted, notes: plan.notes, eyes: plan.eyes };
  writeJsonFile(path.join(folder, 'footage.json'), { ...about, made: new Date().toISOString() }); return { script: { ...script, scenes }, sounds, about, keys: clips.map((c) => c.key) };
}
export const footageLine = (about) => (about.have ? `${about.have} of ${about.wanted} shots with real footage` : 'no clip fit the words, so every scene is drawn');

// What the page gets. No addresses of files and nothing with a key in it.
export function showPlan(plan, script) {
  if (!plan) return null; const card = (k) => { const c = plan.clips[k]; return c && { key: k, id: clipId(k), title: c.title, by: c.by, page: c.page, site: SITES[c.source], license: c.license.name, seconds: c.seconds || null, here: Boolean(clipOf(clipId(k))) }; };
  return { format: plan.format, notes: plan.notes, eyes: plan.eyes, shots: plan.shots.map((s, n) => ({ n, scene: s.scene, heading: script.scenes[s.scene]?.heading || `Scene ${s.scene + 1}`, mode: s.mode, text: s.text, seconds: s.seconds, words: s.words?.[0] ?? '', careful: Boolean(s.careful), none: Boolean(s.none), pick: s.pick?.own ? { ...s.pick, name: mediaItem(s.pick.own)?.name ?? 'A file that is gone' } : s.pick ? card(s.pick.key) : null, others: (s.others ?? []).map(card).filter(Boolean) })) };
}
export const tidyFootage = () => { let keep = new Set(); try { const dir = path.join(footageHome(), 'plans'); keep = new Set(fs.readdirSync(dir).map((f) => ({ f, at: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, 3).flatMap(({ f }) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).shots.map((s) => s.pick?.key).filter(Boolean).map(clipId); } catch { return []; } })); } catch { /* no plans yet */ } tidyClips(keep); };

// For a run: the plan of this script, with whatever is still missing filled in. A problem here
// only means less footage, never no video.
// cutFrom: the script and format of the long video that a Short is cut from. It keeps the clips
// its lines had there, and stays as careful as that video was.
export async function footageFor({ script, planFor, keepFor, cutFrom, format, video, ai, onProgress, ...how }) {
  try {
    let old = loadPlan(planFor, format); if (!old && cutFrom) { const long = loadPlan(cutFrom.script, cutFrom.format); old = long && { ...long, modes: {} }; if (long?.shots.some((s) => s.careful)) script = { ...script, careful: true }; }
    const plan = await findFootage({ script, format, old, video, ai, onProgress, ...how }); for (const f of new Set((cutFrom ? [keepFor] : [planFor, keepFor]).filter(Boolean))) savePlan(f, format, plan); return plan;
  } catch (error) { if (error.code === 'missing_program') throw error; log.error(error.message, error); note(`Footage stopped: ${say(error)}. The video goes on without it.`); return null; }
}
