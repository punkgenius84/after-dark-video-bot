// The boring check: spots in a finished video where people may stop watching, each with its
// time and a plain fix. It reads the script, the timing and the finished file, needs no AI
// and no internet. The limits below are rules of thumb. Nothing here knows or says how many
// people will watch, and the owner can ignore all of it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ffmpeg } from './ffmpeg.js';
import { bulletTimes, clock } from './timeline.js';
import { readFinished } from './finished.js';
import { FILLER, GREETING, META, hookOf, leansBack, stem, tellingWords, wordCount } from './spoken.js';
import { onScreen, stiffSpots, SWAPS, contract } from './plain-talk.js';
import { VideoPainter } from './scenes.js';
import { asMade, lookFor } from './looks.js';
import { loadSettings, writeJsonFile } from './config.js';

export const LIMITS = {
  wide: { still: 8, opening: 5, scene: 32, screenWords: 45 }, short: { still: 6, opening: 3, scene: 22, screenWords: 36 },
  lineWords: 27, lineSeconds: 10, slowRow: 3, pause: 1.6, item: 13, sameWord: 5, sameWordWithin: 40, most: 12, stiff: 4,
};
const CHANGED = 0.01; const BUSY = 0.08; // parts of the picture. The liveliest look moves 0.034 by itself, half the time.
const FPS = 2;
const cut = (t, n = 90) => (t.length > n ? `${t.slice(0, n - 3).replace(/\s+\S*$/, '')}...` : t);
const quote = (t, n) => `"${cut(t, n).replace(/"/g, '\'')}"`;

/* what happens on screen */
// How much of the finished picture is different from half a second before, from 0 to 1, twice
// a second. The captions and the progress bar are left out, they always move.
export async function movement(file, { tall }) {
  const [w, h] = tall ? [45, 80] : [80, 45]; const temp = path.join(path.dirname(file), `looking.${process.pid}.${crypto.randomBytes(3).toString('hex')}.raw`); const [top, bottom] = tall ? [0.735, 0.82] : [0.82, 0.935];
  try {
    await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-i', file, '-an', '-vf', `fps=${FPS},scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', temp]); const b = fs.readFileSync(temp); const size = w * h; const frames = Math.floor(b.length / size);
    const rows = []; for (let y = 0; y < Math.floor(h * 0.985); y += 1) if (y / h < top || y / h > bottom) rows.push(y); const out = [0];
    for (let i = 1; i < frames; i += 1) { let n = 0; for (const y of rows) for (let x = 0; x < w; x += 1) if (Math.abs(b[i * size + y * w + x] - b[(i - 1) * size + y * w + x]) > 20) n += 1; out.push(n / (rows.length * w)); } return out;
  } finally { fs.rmSync(temp, { force: true }); }
}

// When something new comes on screen: every part of every scene, as the drawer lays it out. A
// backdrop that moves all the time is nothing new, and the drawer knows which is which. A
// video in a scene counts as new for as long as it plays. "clips" are the times where real
// footage cuts to another clip, and that is new, too.
export async function newOnScreen({ script, timeline }, theme, format, clips = []) {
  const painter = await new VideoPainter({ script, timeline, theme, format, captions: false }).prepare(); const times = [0, ...clips];
  for (const s of painter.scenes) { times.push(s.start); for (const p of s.parts) { if (!(p.at < s.end)) continue; times.push(Math.max(s.start, p.at)); if (p.clip || p.moving) for (let t = p.at; t < Math.min(p.until ?? Infinity, s.end); t += 1) times.push(t); } }
  painter.close(); return [...new Set(times.filter((t) => t >= 0).map((t) => Math.round(t * 10) / 10))].sort((a, b) => a - b);
}
// The file has the last word: where most of the picture keeps changing, as with footage behind
// the words, it isn't standing still, whatever the script says.
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
export const busy = (moves, a, b) => middle(moves.slice(Math.ceil(a * FPS) + 1, Math.floor(b * FPS))) > BUSY;
const fromFile = (moves) => moves.flatMap((m, i) => (i === 0 || m > CHANGED ? [i / FPS] : []));

/* the rules */
// The line nearest to the middle that can start something new.
function turning(list) { const mid = (list.length - 1) / 2; return list.slice(1).map((l, i) => ({ l, bad: leansBack(l.text) * 2 + (META.test(l.text) ? 4 : 0) + Math.abs(i + 1 - mid) * 0.4 })).sort((a, b) => a.bad - b.bad)[0]?.l; }
const KIND = { points: 'a list', steps: 'a numbered list', compare: 'two columns', number: 'a big number', statement: 'a heading alone', title: 'a heading alone', quote: 'a quote' };
export function findSpots({ script, timeline, lines, over }, changes, { tall = false, cut: fromLong = false, moves = [] } = {}) {
  const spots = []; const limit = tall ? LIMITS.short : LIMITS.wide; const add = (kind, at, end, title, fix, weight, about = title) => spots.push({ key: crypto.createHash('sha256').update(`${kind}\n${about}`).digest('hex').slice(0, 12), kind, at: Math.max(0, Math.round(at * 10) / 10), end: Math.round(end * 10) / 10, title, fix, weight });
  const lineAt = (t) => lines.find((l) => t < l.end + 0.3) ?? lines.at(-1); const total = timeline.seconds; const [first] = lines; const good = [];

  // The opening.
  const hook = hookOf(first.text);
  if (GREETING.test(first.text)) add('opening', 0, first.end, `It opens with a greeting: ${quote(first.text)}`, `Cut that line. ${lines[1] ? `Start with ${quote(lines[1].text)} or your strongest fact.` : 'Start with your strongest fact.'}`, 10, first.text);
  else if (first.start > 1.2) add('opening', 0, first.start, `Nobody talks for the first ${first.start.toFixed(1)} seconds.`, 'Start talking right away.', 9);
  else if (hook.score < 2) { const better = lines.filter((l) => l.n && l.start < total * 0.6).map((l) => ({ l, ...hookOf(l.text) })).filter((x) => x.score >= 4 && !leansBack(x.l.text)).sort((a, b) => b.score - a.score)[0]; add('opening', 0, first.end, `The first line has no question, number or stake in it: ${quote(first.text)}`, better ? `Try opening with something like your line at ${clock(better.l.start)}: ${quote(better.l.text, 120)}` : fromLong ? 'Cut it again from the full video and start at a stronger line, if there is one close by.' : 'Open with a question, a real number, or what the viewer stands to lose.', 8, first.text); }
  else good.push(`Good: it opens with ${{ 'a question': 'a question', 'a number': 'a number', 'talks to the viewer': 'the viewer in mind', 'says what is at stake': 'something at stake', 'a situation people know': 'a situation people know', short: 'a short line' }[hook.good[0]]}.`);
  if (wordCount(first.text) > 22) add('opening', 0, first.end, `The first line is ${wordCount(first.text)} words long.`, 'Break it in two and lead with the short half.', 7, first.text);

  // The picture stands still.
  const marks = [...changes, total];
  for (let i = 1; i < marks.length; i += 1) {
    const [a, b] = [marks[i - 1], marks[i]]; const most = a < 1 && !over ? limit.opening : limit.still; if (b - a < most || busy(moves, a, b)) continue; const during = lines.filter((l) => l.end > a + 0.5 && l.start < b - 0.5); const l = turning(during) ?? during[0] ?? lineAt((a + b) / 2); const scene = script.scenes[l.scene]; const lists = ['points', 'steps'].includes(scene.kind); 
    const fix = over ? 'Cut to another part of your video there, or trim it.' : lists && scene.items.length < 6 ? `Add a line to the list for ${quote(l.text)}, so something new comes in there.` : during.length > 2 ? `Start a new scene at ${quote(l.text)}, or put one of your pictures or videos there.` : 'Put one of your pictures or videos on this scene, or say it shorter.';
    add('still', a, b, `Nothing new comes on screen for ${Math.round(b - a)} seconds${scene.heading && !over ? `, in "${cut(scene.heading, 60)}"` : ''}.`, fix, 4 + Math.min(4, (b - a - most) / 2) + (a < 15 ? 2 : 0), `${scene.heading}|${l.text}`);
  }

  // Lines that drag.
  for (const l of lines) {
    const n = wordCount(l.text); if (n > LIMITS.lineWords || l.end - l.start > LIMITS.lineSeconds) add('drag', l.start, l.end, `One sentence runs ${n} words and ${Math.round(l.end - l.start)} seconds: ${quote(l.text)}`, `Split it${/, (?:and|but|so|because|which)\b/i.test(l.text) ? ` at ${quote(/,? ?((?:and|but|so|because|which)\b.*)$/i.exec(l.text.slice(l.text.search(/, (?:and|but|so|because|which)\b/i)))[1], 40)}` : ' in two'}.`, 4 + (n - LIMITS.lineWords) / 6, l.text);
    const filler = FILLER.exec(l.text); if (filler) add('drag', l.start, l.end, `${quote(filler[0])} adds nothing to ${quote(l.text)}`, 'Say the line without it.', 3, l.text);
    if (l.n && GREETING.test(l.text) && l.start < 25) add('drag', l.start, l.end, `This line only introduces: ${quote(l.text)}`, 'Cut it and go straight to the point.', 6, l.text);
    const next = lines[l.n + 1]; const gap = next ? next.start - l.end : 0; if (gap > LIMITS.pause && !over) add('drag', l.end, next.start, `It goes quiet for ${gap.toFixed(1)} seconds.`, 'Shorten the pause there.', 4, l.text);
  }
  for (let i = 0; i < lines.length;) { let k = i; while (k < lines.length && wordCount(lines[k].text) > 19) k += 1; if (k - i >= LIMITS.slowRow) add('drag', lines[i].start, lines[k - 1].end, `${k - i} long sentences in a row, from ${quote(lines[i].text, 60)}`, 'Put a short one between them. Six words or fewer works well.', 4, lines[i].text); i = Math.max(k, i + 1); }
  if (!over) timeline.scenes.forEach((s, i) => { if (s.end - s.start > limit.scene) { const mid = lines.filter((l) => l.scene === i); const l = turning(mid); add('drag', s.start, s.end, `"${cut(script.scenes[i].heading, 60)}" stays up for ${Math.round(s.end - s.start)} seconds.`, l && mid.length > 2 ? `Make it two scenes. ${quote(l.text)} is a good place for the second to start.` : 'Shorten it.', 4 + (s.end - s.start - limit.scene) / 6, script.scenes[i].heading); } });
  const tail = total - lines.at(-1).end; if (tail > 4 && !over) add('drag', lines.at(-1).end, total, `The video goes on for ${Math.round(tail)} seconds after the last word.`, 'End it sooner.', 3);

  // The same words again. Words of the title are what the video is about, so they don't count.
  const topic = new Set(tellingWords(`${script.title} ${script.tags.join(' ')}`).map(stem)); const seen = new Map(); for (const l of lines) for (const w of new Set(tellingWords(l.text).map(stem))) { if (topic.has(w)) continue; if (!seen.has(w)) seen.set(w, []); seen.get(w).push(l); }
  for (const [w, at] of seen) { let top = null; for (let i = 0; i < at.length; i += 1) { const near = at.filter((l) => l.start >= at[i].start && l.start < at[i].start + LIMITS.sameWordWithin); if (near.length >= LIMITS.sameWord && near.length > (top?.length ?? 0)) top = near; } if (top) { const real = tellingWords(top[0].text).find((x) => stem(x) === w); add('repeat', top[0].start, top.at(-1).end, `"${real}" is in ${top.length} lines within ${Math.round(top.at(-1).end - top[0].start)} seconds.`, 'Say it another way in some of them, or cut one.', 2.5 + (top.length - LIMITS.sameWord) / 2, w); } }
  const phrases = new Map(); for (const l of lines) { const w = l.text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean); const mine = new Set(); for (let i = 0; i + 4 <= w.length; i += 1) { const p = w.slice(i, i + 4).join(' '); if (tellingWords(p).length > 1 && !tellingWords(p).every((x) => topic.has(stem(x)))) mine.add(p); } for (const p of mine) { if (!phrases.has(p)) phrases.set(p, []); phrases.get(p).push(l); } }
  const told = new Set(); for (const [p, at] of phrases) if (at.length > 2 && !told.has(at[1].n)) { told.add(at[1].n); add('repeat', at[0].start, at.at(-1).end, `The video says "${p}" ${at.length} times.`, `Keep the first and change the ones at ${at.slice(1).map((l) => clock(l.start)).join(' and ')}.`, 3, p); }
  for (let i = 0; i < lines.length;) { const word = /^[\w']+/.exec(lines[i].text.replace(/^["“']/, ''))?.[0].toLowerCase(); let k = i + 1; while (k < lines.length && word && /^[\w']+/.exec(lines[k].text.replace(/^["“']/, ''))?.[0].toLowerCase() === word) k += 1; if (k - i >= 3) add('repeat', lines[i].start, lines[k - 1].end, `${k - i} sentences in a row start with "${lines[i].text.replace(/^["“']/, '').split(/\s/)[0]}".`, 'Start one of them another way, unless you repeat it on purpose.', 2, lines[i].text); i = k; }

  // Lines that sound written and not said. The short forms count as one spot, and the rest is
  // kept to a few, because a stiff line loses fewer people than a picture that stands still.
  const stiff = stiffSpots(lines, { screens: over ? [] : script.scenes.map(onScreen) }); const at = (s) => lines[s.at]; const upTo = (s) => lines[s.to].end; const many = (s) => s.to - s.at + 1; const from = (s) => `, from ${quote(at(s).text, 70)}`;
  const forms = stiff.filter((s) => s.kind === 'written'); if (forms.length) { const names = [...new Set(forms.map((s) => s.words.toLowerCase()))].slice(0, 3); add('stiff', at(forms[0]).start, at(forms[0]).end, `${forms.length === 1 ? 'A line sounds' : `${forms.length} lines sound`} written, not said, with ${names.map((n) => `"${n}"`).join(' and ')}. ${forms.length === 1 ? 'It is' : 'The first is'} ${quote(at(forms[0]).text)}`, `Say ${names.map((n) => `"${contract(`${n} x`).replace(/ x$/, '')}"`).join(' and ')}, like people do when they talk.`, 2 + Math.min(2, forms.length / 4), 'short forms'); }
  const SAY = {
    stock: (s) => FILLER.test(at(s).text) ? null : [`"${s.words}" is a phrase people have heard too often: ${quote(at(s).text)}`, 'Take it out and say the thing itself.', 2.6],
    bookish: (s) => [`"${s.words}" is a word for a report: ${quote(at(s).text)}`, `Say "${SWAPS[s.words.toLowerCase()]}".`, 2.1],
    screen: (s) => [`The voice only reads out what is on screen here: ${quote(at(s).text)}`, 'Say what it means for the viewer, or what to do about it. The picture shows the rest.', 3.2],
    table: (s) => [`${many(s)} lines in a row read like a table${from(s)}`, 'Tell it as one move: where it started, and where it went.', 3.4],
    rhythm: (s) => [`${many(s)} sentences in a row are ${s.words} words long${from(s)}`, 'Make one of them much shorter, or join two. An even beat sounds like a machine.', 2.4],
    loose: (s) => [`${many(s)} facts in a row, and none picks up the one before it${from(s)}`, 'Link them, with "so", "but" or a question that the next line answers.', 2.3],
    viewer: (s) => [`${many(s)} sentences go by without a word to the viewer${from(s)}`, 'Say "you" in one of them, where it is about them.', 2.2],
  };
  stiff.flatMap((s) => { const say = SAY[s.kind]?.(s); return say ? [{ s, say }] : []; }).sort((a, b) => b.say[2] - a.say[2]).slice(0, LIMITS.stiff).forEach(({ s, say: [title, fix, weight] }) => add('stiff', at(s).start, upTo(s), title, fix, weight, `${s.kind}|${at(s).text}`));

  // The same layout again, and too much to read.
  if (!over) {
    const kinds = script.scenes.map((s) => (s.own ? 'own' : ['points', 'steps'].includes(s.kind) ? 'list' : KIND[s.kind] === 'a heading alone' ? 'heading' : s.kind));
    for (let i = 0; i < kinds.length;) { let k = i + 1; while (kinds[k] === kinds[i]) k += 1; if (k - i >= 3 && !['own', 'image', 'clip'].includes(kinds[i])) add('layout', timeline.scenes[i].start, timeline.scenes[k - 1].end, `${k - i} scenes in a row look the same: ${kinds[i] === 'list' ? 'a list' : KIND[script.scenes[i].kind]}.`, `Change "${cut(script.scenes[i + 1].heading, 60)}" to another kind, like [number], [compare] or [quote], or put a picture of yours on it.`, 5 + (k - i - 3), kinds[i] + i); i = k; }
    const lists = kinds.filter((k) => k === 'list').length; if (kinds.length >= 5 && lists / kinds.length > 0.55 && !spots.some((s) => s.kind === 'layout')) { const at = kinds.map((k, i) => (k === 'list' ? i : -1)).filter((i) => i >= 0); add('layout', timeline.scenes[at[0]].start, timeline.scenes[at.at(-1)].end, `${lists} of ${kinds.length} scenes are lists.`, `Turn one into something else. "${cut(script.scenes[at[Math.floor(at.length / 2)]].heading, 60)}" could be a [compare], a [number], or a picture of yours.`, 4, 'lists'); }
    script.scenes.forEach((s, i) => {
      const t = timeline.scenes[i]; if (s.own || ['image', 'clip'].includes(s.kind)) return; const shown = [s.heading, s.big, s.label, ...s.items].join(' ').replace(/\|/g, ' '); const n = wordCount(shown);
      if (n > limit.screenWords) add('text', t.start, t.end, `"${cut(s.heading, 60)}" puts ${n} words on screen while the voice talks.`, 'Cut every line on it to its few most important words. The voice says the rest.', 4 + (n - limit.screenWords) / 10, s.heading);
      const long = s.items.filter((x) => Math.max(...x.split('|').map(wordCount)) > LIMITS.item); if (long.length && n <= limit.screenWords) add('text', t.start, t.end, `A line on screen has ${Math.max(...long[0].split('|').map(wordCount))} words: ${quote(long[0])}`, 'Get it under nine words. The voice says the rest.', 3, long[0]);
      if (s.items.length && !s.items[0].includes('|')) { const last = bulletTimes(s.items, t.sentences).at(-1); const need = Math.max(1.2, wordCount(s.items.at(-1)) / 4); if (t.end - last < need) add('text', last, t.end, `The last line of "${cut(s.heading, 60)}" is gone after ${(t.end - last).toFixed(1)} seconds: ${quote(s.items.at(-1))}`, 'Say one more short sentence after it, or move it up in the list.', 3.5, s.items.at(-1)); }
    });
  }
  const kept = spots.sort((a, b) => b.weight - a.weight).slice(0, LIMITS.most); kept.slice(0, 3).forEach((s) => { s.first = true; });
  return { spots: kept.sort((a, b) => a.at - b.at || b.weight - a.weight), more: spots.length > LIMITS.most ? spots.length - LIMITS.most : 0, good };
}

/* kept in the video's folder as boring-check.json */
// Where the footage in this video starts and changes. A clip that runs on into the next shot is one clip.
export function clipCuts(folder) { try { const { shots } = JSON.parse(fs.readFileSync(path.join(folder, 'footage.json'), 'utf8')); return shots.filter((s, i) => Number.isFinite(s.from) && !(i && shots[i - 1].key === s.key && Math.abs(shots[i - 1].to - s.from) < 0.2)).map((s) => s.from); } catch { return []; } }
const fileOf = (video) => path.join(video.folder, 'boring-check.json');
const stampOf = (video) => { try { const s = fs.statSync(path.join(video.folder, 'video.mp4')); return `${s.size}-${Math.round(s.mtimeMs)}`; } catch { return null; } };
export function savedCheck(video) { try { const c = JSON.parse(fs.readFileSync(fileOf(video), 'utf8')); return c.version === 1 && c.of === stampOf(video) ? c : null; } catch { return null; } }

export async function checkVideo(video) {
  const finished = readFinished(video); const tall = video.details?.format === 'short'; const moves = await movement(path.join(video.folder, 'video.mp4'), { tall }); const changes = finished.over ? fromFile(moves) : await newOnScreen(finished, lookFor(asMade(loadSettings(), video.details)), tall ? 'short' : 'wide', clipCuts(video.folder)); let ignored = []; try { ignored = JSON.parse(fs.readFileSync(fileOf(video), 'utf8')).ignored ?? []; } catch { /* the first look */ }
  const check = { version: 1, of: stampOf(video), ...findSpots(finished, changes, { tall, moves: finished.over ? [] : moves, cut: Boolean(video.details?.from) }), ignored, second: null }; writeJsonFile(fileOf(video), check); return check;
}
export function ignoreSpot(video, key, on) {
  const check = savedCheck(video); if (!check || ![...check.spots, ...(check.second?.spots ?? [])].some((s) => s.key === key)) return null; check.ignored = [...check.ignored.filter((k) => k !== key), ...(on ? [key] : [])]; writeJsonFile(fileOf(video), check); return check;
}
export function keepSecond(video, second) { const check = savedCheck(video); if (!check) return null; check.second = second; writeJsonFile(fileOf(video), check); return check; }

export function printCheck({ spots, good, more }) {
  for (const g of good) console.log(g); if (!spots.length) console.log('Nothing stood out. That doesn\'t mean people will like it, only that these checks found nothing.');
  for (const s of spots) console.log(`${clock(s.at)}${s.first ? '  FIX FIRST' : ''}\n  ${s.title}\n  Fix: ${s.fix}`); if (more) console.log(`${more} smaller ones are left out.`); console.log('\nThis is advice from a few simple rules. It can\'t tell how many people will watch.');
}
