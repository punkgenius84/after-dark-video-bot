// One real frame of one thing you asked for, drawn by the same code as the video. For a video of
// you the place is found around the moment you asked, so it can end up a little different.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, writeJsonFile } from '../config.js';
import { AUTO, LOOK_IDS, lookFor } from '../looks.js';
import { smallJpeg } from '../preview.js';
import { UserError } from '../logger.js';
import { AskPainter } from './painter.js';
import { LONG } from './list.js';
import { placeCards, sideNote } from './place.js';
import { sceneOf } from './fill.js';
import { talkVideo, talkWords } from './record.js';

// Where the last picture of it ended up, so the list can say it.
export function whereIs(folder, a) { try { const w = JSON.parse(fs.readFileSync(path.join(folder, 'asks', a.id, 'where.json'), 'utf8')); return w.side === (a.side ?? null) && (w.size ?? null) === (a.size ?? null) ? { where: w.where, how: w.how ?? null, note: sideNote(a.side, w.where) ?? (a.size === 'small' && w.how === 'half' ? 'There was no free corner for a small one, so it gets half the picture.' : null) } : null; } catch { return null; } }
let turn = Promise.resolve(); // one at a time
export function previewOf(video, list, a, plan) {
  if (!a.got?.scene) throw new UserError('There is nothing to show yet.', 'not_found'); const theme = plan?.theme && plan.theme !== AUTO ? plan.theme : LOOK_IDS[0]; const key = crypto.createHash('sha256').update(JSON.stringify([a.got.scene, a.full, a.size, a.side, a.after, a.seconds, theme, plan?.colors, plan?.variant, list.format, plan?.sound?.captions, 2])).digest('hex').slice(0, 20); const file = path.join(video.folder, 'asks', a.id, `look-${key}.jpg`);
  const work = async () => {
    if (fs.existsSync(file)) return fs.readFileSync(file); const scene = sceneOf(a, video.folder, list.format); const { format } = list; const wait = 0.6; let where = null; let how = null; const long = Math.max(4, Math.min(12, a.seconds ?? a.got.seconds ?? LONG[a.want.kind] ?? 5)); const seconds = wait + long + 1; const words = talkWords(video.folder)?.words; const film = list.kind === 'video' ? talkVideo(video.folder) : null; let from = 0; let base = { kind: 'statement', heading: list.title, items: [], narration: '', icon: '', face: false }; let card = { ask: a, from: wait, to: wait + long, scene };
    if (film) { const spot = a.by === 'said' && !a.moved ? words?.[a.from]?.start : words?.[a.after]?.end; from = Math.max(0, Math.min((spot ?? 0) - seconds / 2, list.seconds - seconds)); const here = { ...card, from: from + card.from, to: Math.min(list.seconds, from + card.to) }; const { cards: [placed], whole } = await placeCards([here], { file: film, w: list.w, h: list.h, format, seconds: list.seconds, around: true }); where = placed.where ?? null; how = placed.you ? 'half' : 'small'; card = { ...placed, from: card.from, to: card.to }; base = { ...base, kind: 'clip', heading: '', clipFile: film, own: { start: from, end: from + seconds, whole, sides: 'blur', slow: 1, loop: false, bare: true } }; }
    const line = (a.line ?? '').split(/\s+/).slice(-9).join(' ') || list.title; const n = line.split(' ').length; const s = { text: line, start: wait, end: wait + long, words: line.split(' ').map((word, i) => ({ word, start: wait + long * i / n, end: wait + long * (i + 1) / n })) }; const timeline = { seconds, scenes: [{ start: 0, end: seconds, sentences: [s] }] };
    const settings = { ...loadSettings(), theme }; const painter = await new AskPainter({ cards: [card], script: { title: list.title, sources: [], scenes: [base] }, timeline, theme: plan?.colors ? lookFor({ ...settings, colors: plan.colors }) : lookFor(settings), format, captions: plan?.sound?.captions ?? 'pop', variant: plan?.variant ?? null }).prepare();
    try { const t = wait + long * 0.93; await painter.seek(t); painter.draw(t); const jpeg = await smallJpeg(painter.canvas, format === 'short' ? 540 : 960); for (const f of fs.readdirSync(path.dirname(file))) if (/^look-.*\.jpg$/.test(f)) fs.rmSync(path.join(path.dirname(file), f), { force: true }); fs.writeFileSync(file, jpeg); writeJsonFile(path.join(path.dirname(file), 'where.json'), { side: a.side ?? null, size: a.size ?? null, where, how }); return jpeg; } finally { painter.close(); }
  }; const mine = turn.then(work); turn = mine.catch(() => {}); return mine;
}
