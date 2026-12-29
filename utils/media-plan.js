// Where your pictures and videos go: on scenes, or one video with your voice over it. The
// script file is never changed. The plan is kept in the video's folder with the files it
// uses, so making it again, or carrying on, gives the same picture.
import fs from 'node:fs';
import path from 'node:path';
import { library, LOCAL, addMediaFile, mediaItem, move, shownName } from './media.js';
import { loadSettings, paths, writeJsonFile } from './config.js';
import { ffmpeg } from './ffmpeg.js';
import { buildTimeline, guessSeconds } from './timeline.js';
import { paceOf } from './pace.js';
import { validateScript } from './script-file.js';
import { RATE } from './tts.js';
import { UserError } from './logger.js';

export const SLOWEST = 4 / 3; // three quarters of its speed, so 25% slower
export const OVER_FRAMES = 8; // how many frames of a whole video the page and the contact sheet show
const SHORTEST = 0.5;
const GONE = 'A picture or video you picked isn\'t on this PC any more. Untick it, or add it again.';
const one = (value, list, what) => { if (value === undefined || value === null) return list[0]; if (!list.includes(value)) throw new UserError(`${what} must be one of: ${list.join(', ')}`); return value; };

// Checks what the page or a command asks for. Nothing else gets through.
export function checkPlan(raw, root) {
  if (!raw || typeof raw !== 'object') return null; const find = (id) => { const m = mediaItem(id, root) ?? mediaItem(id); if (!m) throw new UserError(GONE, 'no_media'); return m; };
  const part = (p) => {
    const m = find(p?.id); const out = { id: m.id, sides: one(p.sides, ['blur', 'theme'], 'The sides') }; if (p.fit !== undefined && p.fit !== null) out.fit = one(p.fit, ['fill', 'whole'], 'How it fits'); if (m.kind !== 'video') return out;
    const num = (v, or) => { if (v === undefined || v === null || v === '') return or; const n = Number(v); if (!(n >= 0)) throw new UserError('Type the start and the end like 0:05 or 1:20.'); return n; }; const start = num(p.start, 0); const end = Math.min(num(p.end, m.seconds), m.seconds); const least = Math.min(SHORTEST, m.seconds);
    if (end - start < least - 1e-6) throw new UserError(`"${m.name}": the end has to be at least half a second after the start, and the video is ${m.seconds.toFixed(1)} seconds long.`); return { ...out, start, end, sound: one(p.sound, ['off', 'low', 'on'], 'The video\'s own sound') };
  };
  if (raw.over) {
    const o = raw.over; if (find(o.id).kind !== 'video') throw new UserError('Your voice goes over a video, and that is a picture. Pick a video, or put the picture on a scene of a script.'); const words = typeof o.words === 'string' && o.words.trim() ? o.words : null; if (words?.length > 20000) throw new UserError('That is over 20,000 characters. Cut it into more than one video.');
    return { over: { ...part(o), captions: o.captions !== false, voiceLonger: one(o.voiceLonger, ['freeze', 'slow', 'loop'], 'What happens when the voice is longer'), videoLonger: one(o.videoLonger, ['play', 'voice'], 'What happens when the video is longer'), ...(words ? { words, title: String(o.title ?? '').replace(/\s+/g, ' ').trim() } : {}) } };
  }
  if (!Array.isArray(raw.items) || !raw.items.length) return null; if (raw.items.length > 200) throw new UserError('That is more files than one video can hold. Use 200 at most.'); const taken = new Set();
  return { items: raw.items.map((p) => {
    const scene = p?.scene ?? null; if (scene !== null) { if (!Number.isInteger(scene) || scene < 0) throw new UserError('Pick a scene from the list.'); if (taken.has(scene)) throw new UserError(`Two files are on scene ${scene + 1}. Take one of them off.`); taken.add(scene); }
    const m = find(p?.id); return { scene, ...part(p), ...(m.kind === 'video' ? { short: one(p.short, ['freeze', 'loop'], 'What happens when a video is too short') } : {}) };
  }) };
}
export const planIds = (plan) => [...new Set(plan?.over ? [plan.over.id] : plan?.items.map((p) => p.id) ?? [])];

// The files go into the video's folder with the plan, so deleting one from the list later
// can't break it. On the same drive that takes no extra space.
export function keepMedia(plan, folder, root) {
  for (const id of planIds(plan)) {
    const from = mediaItem(id, root) ?? mediaItem(id); if (!from) throw new UserError(GONE, 'no_media'); const to = path.join(folder, 'media', id); fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(path.dirname(from.file))) { const target = path.join(to, f); if (fs.existsSync(target)) continue; try { fs.linkSync(path.join(path.dirname(from.file), f), target); } catch { fs.copyFileSync(path.join(path.dirname(from.file), f), target); } }
  }
  writeJsonFile(path.join(folder, 'media.json'), plan);
}

// Filling the frame would cut off a lot of a tall phone video in a wide frame, so then all
// of it shows unless you say otherwise.
export function fitFor(m, format) { const frame = format === 'short' ? 9 / 16 : 16 / 9; const own = m.w / m.h; return Math.min(frame, own) / Math.max(frame, own) < 0.55 ? 'whole' : 'fill'; }

// Files without a scene are spread evenly, in order. Scenes that already show something of
// yours, or your face, are left alone while there are others.
export function spreadOver(scenes, items) {
  const fixed = new Set(items.map((p) => p.scene).filter((s) => s !== null)); const loose = items.filter((p) => p.scene === null); let room = scenes.map((s, i) => i).filter((i) => !fixed.has(i)); const plain = room.filter((i) => !scenes[i].face && !['image', 'clip', 'source', 'chart'].includes(scenes[i].kind)); if (plain.length >= Math.min(loose.length, room.length)) room = plain;
  const used = loose.slice(0, room.length); const placed = used.map((p, i) => ({ ...p, scene: room[Math.floor((i + 0.5) * room.length / used.length)] })); return { items: [...items.filter((p) => p.scene !== null), ...placed].sort((a, b) => a.scene - b.scene), unused: loose.slice(room.length) };
}

// A copy of the script with your files in it, for the drawer. "over" goes along for the timing.
export function placeMedia(script, plan, { format, root }) {
  if (!plan) return script; const find = (id) => { const m = mediaItem(id, root) ?? mediaItem(id); if (!m) throw new UserError(GONE, 'no_media'); return m; };
  const own = (p, m) => ({ whole: (p.fit ?? fitFor(m, format)) === 'whole', sides: p.sides, ...(m.kind === 'video' ? { start: p.start, end: p.end, loop: p.short === 'loop', sound: m.sound ? p.sound : 'off', slow: 1 } : {}) });
  if (plan.over) { const m = find(plan.over.id); return { ...script, over: { ...plan.over, file: m.file, seconds: plan.over.end - plan.over.start, own: { ...own(plan.over, m), bare: true } } }; }
  const { items, unused } = spreadOver(script.scenes, plan.items); const scenes = [...script.scenes];
  for (const p of items) {
    if (!scenes[p.scene]) throw new UserError(`The script has ${scenes.length} scene${scenes.length === 1 ? '' : 's'} now, and one of your files is on scene ${p.scene + 1}. Pick its scene again.`, 'no_media'); const m = find(p.id);
    scenes[p.scene] = { ...scenes[p.scene], kind: m.kind === 'video' ? 'clip' : 'image', face: false, icon: '', imageFile: undefined, clipFile: undefined, [m.kind === 'video' ? 'clipFile' : 'imageFile']: m.file, own: own(p, m) };
  }
  return { ...script, scenes, placed: items, unused: unused.map((p) => find(p.id).name) };
}

/* your voice over a video */
// Plain words: a blank line is a second of quiet, two blank lines are two.
export function wordsToScript(words, title) {
  if (!title) throw new UserError('Type a title first. YouTube needs one.'); const scenes = []; let blank = 0;
  for (const raw of words.replace(/^\uFEFF/, '').split(/\r?\n/)) { const text = raw.trim(); if (!text) { blank += 1; continue; } if (!scenes.length || blank) { if (scenes.length) scenes.at(-1).pause = Math.min(30, blank); scenes.push({ kind: 'statement', heading: '', items: [], narration: text, icon: '', big: '', label: '', image: '', clip: '', face: false, columns: [] }); } else scenes.at(-1).narration += ` ${text}`; blank = 0; }
  if (!scenes.length) throw new UserError('Type the words your voice should say first.'); return validateScript({ title, description: '', tags: [], thumbnail: '', sources: [], notes: [], scenes });
}
export function overLength(voice, over) {
  if (voice <= over.seconds) return { seconds: over.videoLonger === 'play' ? over.seconds : voice, slow: 1 }; return { seconds: voice, slow: over.voiceLonger === 'slow' ? Math.min(SLOWEST, voice / over.seconds) : 1 };
}
// The whole video as one long scene, and the timing made as long as you asked for.
export function overPicture(script, timeline) {
  const { over } = script; const { seconds: length, slow } = overLength(timeline.seconds, over); const seconds = Math.ceil(length * 30 - 1e-6) / 30;
  if (seconds !== timeline.seconds) { const audio = new Int16Array(Math.round(seconds * RATE)); audio.set(timeline.audio.subarray(0, audio.length)); Object.assign(timeline, { seconds, audio }); timeline.scenes.at(-1).end = seconds; }
  const scene = { kind: 'clip', heading: '', items: [], narration: '', icon: '', face: false, clipFile: over.file, ...(over.still ? { stillOf: over.still } : {}), own: { ...over.own, slow, loop: over.voiceLonger === 'loop' } };
  return { script: { ...script, scenes: [scene] }, captions: over.captions, timeline: { seconds, scenes: [{ start: 0, end: seconds, sentences: timeline.scenes.flatMap((s) => s.sentences) }] } };
}
export const slices = (seconds) => ({ seconds, scenes: Array.from({ length: OVER_FRAMES }, (_, i) => { const t = seconds * (i + 0.5) / OVER_FRAMES; return { start: t, end: t + 0.35, sentences: [{ end: t + 0.35 }] }; }) });

/* guesses for the page, before anything is spoken */
export const perWord = () => paceOf();
export const silentVoice = (each = 0.3) => async (text) => new Int16Array(Math.round(text.split(/\s+/).length * each * RATE));
export async function aboutPlan(script, plan, format) {
  if (plan?.over) { const over = { ...plan.over, seconds: plan.over.end - plan.over.start }; const voice = guessSeconds(script, perWord()); return { voice, video: over.seconds, total: overLength(voice, over).seconds }; }
  const times = (await buildTimeline(script, silentVoice(perWord()))).scenes; const { items, unused } = plan ? spreadOver(script.scenes, plan.items.map((p, n) => ({ ...p, n }))) : { items: [], unused: [] }; if (plan) placeMedia(script, plan, { format });
  return { scenes: script.scenes.map((s, i) => ({ heading: s.heading || `Scene ${i + 1}`, seconds: times[i].end - times[i].start })), placed: items.map((p) => ({ scene: p.scene, n: p.n })), unused: unused.map((p) => mediaItem(p.id)?.name) };
}

/* sound */
async function loudnessOf(input, filter = '') {
  const { stderr } = await ffmpeg([...input, '-vn', '-af', `${filter}loudnorm=print_format=json`, '-f', 'null', '-']); return Number(JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1)).input_i);
}
const UNDER = { low: 20, on: 4 }; // how far under the voice, in LU. A soft recording is lifted 12 at most.

// Puts the videos' own sound under the narration, in the same file. Without any, nothing changes.
export async function mixSounds(script, timeline, wav) {
  const list = script.scenes.map((s, i) => ({ ...s.own, file: s.clipFile, at: timeline.scenes[i].start, room: timeline.scenes[i].end - timeline.scenes[i].start })).filter((s) => s.sound && s.sound !== 'off'); if (!list.length) return 0;
  const voice = await loudnessOf(['-i', wav]); const inputs = []; const chains = ['[0:a]aresample=48000,pan=stereo|c0=c0|c1=c0[v]']; const names = ['[v]'];
  for (const s of list) {
    const from = [...LOCAL, '-ss', s.start.toFixed(3), '-t', (s.end - s.start).toFixed(3), '-i', s.file]; const level = await loudnessOf(from); if (!Number.isFinite(level)) continue; // nothing to hear in that part
    const gain = Math.min(12, (Number.isFinite(voice) ? voice : -20) - UNDER[s.sound] - level); const long = (s.end - s.start) * s.slow; const n = names.length; const last = s.loop ? s.room : Math.min(long, s.room); inputs.push(...from);
    chains.push(`[${n}:a]aresample=48000:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo${s.slow > 1 ? `,atempo=${(1 / s.slow).toFixed(5)}` : ''}${s.loop && long < s.room ? `,apad=whole_dur=${long.toFixed(3)},atrim=0:${long.toFixed(3)},aloop=loop=-1:size=${Math.round(long * 48000)}` : ''},atrim=0:${last.toFixed(3)},volume=${gain.toFixed(2)}dB,afade=t=in:d=0.15,afade=t=out:st=${Math.max(0, last - 0.3).toFixed(3)}:d=0.3,adelay=${Math.round(s.at * 1000)}:all=1[s${n}]`); names.push(`[s${n}]`);
  }
  if (names.length === 1) return 0; const mixed = `${wav}.mix.wav`;
  try { await ffmpeg(['-v', 'error', '-i', wav, ...inputs, '-filter_complex', `${chains.join(';')};${names.join('')}amix=inputs=${names.length}:duration=first:normalize=0,alimiter=limit=0.95:level=0[m]`, '-map', '[m]', '-c:a', 'pcm_s16le', mixed]); await move(mixed, wav); } finally { fs.rmSync(mixed, { force: true }); }
  return names.length - 1;
}

// A sharp frame of your video for the thumbnail, when there is no picture to use. In a reaction that is you.
export async function addStill(script, folder) {
  const s = script.scenes.find((x) => x.clipFile && x.own); if (!s || script.scenes.some((x) => x.imageFile)) return; const still = path.join(folder, 'still.jpg');
  await ffmpeg(['-v', 'error', ...LOCAL, '-ss', (s.own.start + (s.own.end - s.own.start) / 3).toFixed(3), '-i', s.stillOf ?? s.clipFile, '-frames:v', '1', '-q:v', '2', '-update', '1', still]); s.stillFile = still;
}

/* between the page and the command line */
// The plan travels to the run as a small file of ours, because a command can only be so long.
export function planArgs(raw) {
  const plan = checkPlan(raw); if (!plan) return { args: [], ids: [] }; if (plan.over?.words) wordsToScript(plan.over.words, plan.over.title); const file = path.join(library(), 'plans', `${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.json`); writeJsonFile(file, plan); return { args: [`--media=${file}`], ids: planIds(plan), words: Boolean(plan.over?.words), over: Boolean(plan.over), title: plan.over?.title };
}

// --media (a file, 3:file for scene 3, an id, or the media.json of an older video) and --over-video.
export async function planFromFlags({ media = [], over, script, title, fit, sound }, onProgress = () => {}) {
  if (!media.length && !over) return {}; const add = async (f) => (mediaItem(f) ?? await addMediaFile(path.resolve(f), (p) => onProgress('Reading your files', p ?? 0)));
  if (media.length === 1 && media[0].endsWith('.json')) { const file = path.resolve(media[0]); const root = path.join(path.dirname(file), 'media'); let raw; try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new UserError(`${file} can't be read. Pick your files again.`); } return { media: checkPlan(raw, root), mediaRoot: root }; }
  if (over) {
    if (media.length) throw new UserError('--over-video uses one video for everything, so leave --media out.'); const item = await add(over); const plain = script && !/\.md$/i.test(script) && path.dirname(path.resolve(script)) !== path.resolve(paths.scripts); if (plain && !fs.existsSync(script)) throw new UserError(`There is no file at ${script}`, 'no_script');
    if (!script) throw new UserError('Say what the voice reads: --script words.txt   A blank line in it is a one second pause.'); return { media: checkPlan({ over: { id: item.id, fit, sound, ...(plain ? { words: fs.readFileSync(script, 'utf8'), title: title ?? shownName(path.basename(script, path.extname(script))).replace(/[-_]+/g, ' ') } : {}) } }), ...(plain ? { scriptFile: undefined } : {}) };
  }
  const items = []; for (const m of media) { const [, n, f] = /^(?:(\d+):)?(.+)$/s.exec(m) ?? [null, undefined, m]; if (n === '0') throw new UserError('The first scene is 1, like --media "1:photo.jpg"'); const item = await add(f); items.push({ id: item.id, scene: n ? Number(n) - 1 : null, fit, ...(item.kind === 'video' ? { sound } : {}) }); }
  return { media: checkPlan({ items }) };
}
