// The list of what you asked for in one video: what was heard, what the bot got for it, and
// what you decided. It is a file in the video's own folder, so nothing is lost when you stop.
import fs from 'node:fs';
import path from 'node:path';
import { writeJsonFile } from '../config.js';
import { UserError } from '../logger.js';
import { findRequests, isScratch, requestText, requestsIn } from './find.js';
import { sayAsk, understand } from './understand.js';
import { endsSentence } from './words.js';

const fileOf = (folder) => path.join(folder, 'asks.json');
export function loadList(folder) { try { const l = JSON.parse(fs.readFileSync(fileOf(folder), 'utf8')); return l.version === 1 ? l : null; } catch { return null; } }
export function saveList(folder, list) { writeJsonFile(fileOf(folder), list); return list; }
export const LONG = { clip: 5, picture: 4.5, own: 5, number: 4, words: 4.5, chart: 7.5, law: 9, page: 8 };
const MOST = 40; // on one video

const said = (words, a, z) => words.slice(Math.max(0, a), z + 1).map((w) => w.text).join(' ');
// The sentence or two right before a spot. That is what "the law on that" is about.
export function lineBefore(words, at, gone = new Set()) { let n = 0; let i = at; const out = []; while (i >= 0 && out.length < 46) { if (!gone.has(i)) { if (out.length && endsSentence(words[i].text)) { n += 1; if (n === 2) break; } out.unshift(words[i].text); } i -= 1; } return out.join(' '); }

const id = (list) => { let n = 1; while (list.some((a) => a.id === `a${n}`)) n += 1; return `a${n}`; };
function wish(text, now, typed = false) { const w = understand(text, { now, typed }); const { full, side, seconds, ...want } = w; return { want, full: full || null, side: side ?? null, seconds: seconds ?? null }; }

// Everything that was heard, in order. "Scratch that" takes the one before it off again.
export function heardList({ words, timed }, { now = Date.now() } = {}) {
  const found = requestsIn({ words, timed }); const gone = new Set(found.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i))); const asks = [];
  for (const r of found.slice(0, MOST)) {
    const text = requestText(words, r).replace(/^["“']+|["”']+$/g, '').trim(); const ask = { id: id(asks), by: 'said', from: r.from, first: r.first, to: r.to, heard: said(words, r.from, r.to), text, line: lineBefore(words, r.from - 1, gone), after: r.from - 1 };
    if (isScratch(text) && r.sure) { const last = asks.findLast((a) => a.state === 'on'); if (last) Object.assign(last, { state: 'off', why: 'You said scratch that.' }); asks.push({ ...ask, state: 'cut', want: { kind: 'scratch' } }); continue; }
    asks.push({ ...ask, ...wish(text, now), state: r.sure ? 'on' : 'maybe', ...(r.end === 'open' ? { unclear: true } : {}), got: null });
  } return asks;
}

/* a script with "hey AI" typed in it */
// Takes the requests out of the words of each scene. Gives the script without them.
export function typedList(script, { now = Date.now() } = {}) {
  const asks = []; const scenes = script.scenes.map((s, scene) => {
    const words = s.narration.split(/\s+/).filter(Boolean).map((text, i) => ({ text, start: i, end: i + 0.9 })); const found = [...(s.asks ?? []).map((a) => ({ text: a.text, word: a.word })), ...findRequests(words).filter((r) => r.sure).map((r) => ({ text: requestText(words, r), word: r.from, r }))].sort((a, b) => a.word - b.word); if (!found.length) return s;
    const gone = new Set(found.filter((f) => f.r).flatMap(({ r }) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i))); const kept = words.filter((_, i) => !gone.has(i)); if (!kept.length) throw new UserError(`"${s.heading}" has only a request in it and no words for the voice. Add what the voice should say.`, 'bad_script');
    for (const f of found) { if (isScratch(f.text)) { const last = asks.findLast((a) => a.state === 'on'); if (last) Object.assign(last, { state: 'off', why: 'You wrote scratch that.' }); continue; } const word = [...Array(f.word).keys()].filter((i) => !gone.has(i)).length; asks.push({ id: id(asks), by: 'typed', text: f.text.trim(), line: lineBefore(kept, word - 1), spot: { scene, word }, state: 'on', ...wish(f.text, now), got: null }); }
    const { asks: _, ...rest } = s; return { ...rest, narration: kept.map((w) => w.text).join(' ') };
  }); if (asks.length > MOST) throw new UserError(`That is over ${MOST} requests in one video. Take some out.`, 'bad_script'); return { asks, script: { ...script, scenes } };
}

/* what is cut out of the recording, and where things go */
export const cutsOf = (asks) => asks.filter((a) => a.by === 'said' && ['on', 'off', 'cut'].includes(a.state)).map((a) => ({ from: a.from, to: a.to }));
// The sentences you can put something after, each with the last word of it.
export function linesOfTalk(words, asks) {
  const gone = new Set(cutsOf(asks).flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i))); const out = []; let now = []; words.forEach((w, i) => { if (gone.has(i)) return; now.push(i); if (endsSentence(w.text) || now.length > 28) { out.push(now); now = []; } }); if (now.length) out.push(now); return out.map((l) => ({ after: l.at(-1), text: l.map((i) => words[i].text).join(' ') }));
}

// asks: [{ ask, at }] in new time, ends: when each sentence is over. Everything gets its seconds,
// one after the other, and nothing runs over the end.
export function layCards(asks, { ends = [], seconds }) {
  const list = asks.map((x) => ({ ...x, long: x.ask.seconds ?? x.ask.got?.seconds ?? LONG[x.ask.want.kind] ?? 5 })).sort((a, b) => a.at - b.at); const out = []; let free = 0;
  list.forEach((x, i) => {
    let from = Math.max(free, x.at); const after = list.slice(i + 1).reduce((n, y) => n + Math.min(y.long, 3), 0); const limit = seconds - (list[i + 1] ? after : 0); if (limit - from < Math.min(x.long, 3)) from = Math.max(free, limit - x.long); const next = list[i + 1]?.at ?? Infinity; let to = Math.min(from + x.long, limit);
    // It goes away when a sentence ends, not in the middle of one, unless you gave it a time.
    if (!x.ask.seconds) { const end = ends.find((e) => e >= to - 0.8 && e <= to + 2.6); if (end) to = Math.min(limit, end + 0.12); } if (next > from + 2.5 && next < to) to = next; if (limit - to < 0.8) to = limit; if (to - from < 1) return; out.push({ ask: x.ask, from: Number(from.toFixed(3)), to: Number(to.toFixed(3)) }); free = to;
  }); return out;
}

/* what you can change */
const find = (list, aid) => { const a = list.asks.find((x) => x.id === aid); if (!a || a.state === 'cut') throw new UserError('That one is gone from the list. Reload the page.', 'not_found'); return a; };
export const MODES = ['auto', 'full', 'beside', 'half', 'small'];
// One change at a time. Answers the ask when the bot has to get something for it again.
export function change(list, aid, what, { words = null, now = Date.now() } = {}) {
  const a = find(list, aid); const again = () => { a.got = null; delete a.ok; return a; };
  if (typeof what.text === 'string') { const text = what.text.replace(/\s+/g, ' ').trim().slice(0, 300); if (text.length < 2) throw new UserError('Type what it should add.'); const w = wish(text.replace(/^hey,? a\.?i\.?[,.]? */i, ''), now, true); a.text = text; a.want = w.want; if (w.full) a.full = true; a.side = w.side ?? a.side; a.seconds = w.seconds ?? a.seconds; if (['off', 'maybe'].includes(a.state)) a.state = 'on'; delete a.why; return again(); }
  if (what.want) { const law = what.want.law; if (!law || !((law.place === 'us' && Number.isInteger(law.title)) || law.place === 'fl') || !/^[\dA-Za-z.-]{1,16}$/.test(law.section ?? '')) throw new UserError('Pick one from the list.'); a.want = { kind: 'law', law: { place: law.place, ...(law.place === 'us' ? { title: law.title } : {}), section: law.section, ...(/^(?:\([0-9a-zA-Z]{1,4}\)){1,4}$/.test(law.part ?? '') ? { part: law.part } : {}) } }; return again(); }
  if (what.mode !== undefined) { if (!MODES.includes(what.mode)) throw new UserError('Pick how it shows.'); const was = a.full === true; a.full = what.mode === 'full' ? true : what.mode === 'auto' ? null : false; a.size = ['half', 'small'].includes(what.mode) ? what.mode : null; if (a.want.thing && was !== (a.full === true)) return again(); /* a clock beside you is cut out, on the whole screen it is a clip */ return null; }
  if (what.side !== undefined) { if (![null, '', 'left', 'right', 'top'].includes(what.side)) throw new UserError('Pick a side.'); a.side = what.side || null; return null; }
  if (what.seconds !== undefined) { const s = what.seconds === null || what.seconds === '' ? null : Number(what.seconds); if (s !== null && !(s >= 2 && s <= 60)) throw new UserError('Type 2 to 60 seconds.'); a.seconds = s; return null; }
  if (what.on !== undefined) { if (!['on', 'off'].includes(a.state)) throw new UserError('Answer yes or no on that one first.'); a.state = what.on ? 'on' : 'off'; delete a.why; return a.state === 'on' && !a.got ? a : null; }
  if (what.keep === true) { if (a.by !== 'said') throw new UserError('That one was typed, so there are no words to keep.'); a.state = 'kept'; return null; } if (what.request === true) { a.state = 'on'; return a.got ? null : a; }
  if (what.end !== undefined) { const n = Number(what.end); if (!words || a.by !== 'said' || !Number.isInteger(n) || n < a.first || n > a.first + 80 || n >= words.length || list.asks.some((b) => b !== a && b.from <= n && b.from > a.from)) throw new UserError('Tap the last word of what you asked for.'); a.to = n; a.heard = said(words, a.from, a.to); delete a.unclear; const text = said(words, a.first, a.to); if (text === a.text) return null; a.text = text; Object.assign(a, wish(text, now)); return again(); }
  if (what.after !== undefined) { if (a.by === 'said' || a.after !== undefined) { const n = Number(what.after); if (!words || !Number.isInteger(n) || n < -1 || n >= words.length) throw new UserError('Pick a line from the list.'); a.after = n; a.moved = true; } else { const s = Number(what.after?.scene); const w = Number(what.after?.word); if (!Number.isInteger(s) || !Number.isInteger(w) || s < 0 || w < 0 || !list.scenes?.[s] || w > list.scenes[s].words) throw new UserError('Pick a line from the list.'); a.spot = { scene: s, word: w }; } return null; }
  if (what.ok !== undefined) { if (a.want.kind !== 'law' || !a.got?.law) throw new UserError('There is no law on that one yet.'); a.ok = what.ok === true; return null; }
  throw new UserError('I don\'t know that change.');
}
// Something you type on the page: "show a phone here", after one of the lines.
export function add(list, { text, after }, { words = null, now = Date.now() } = {}) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/^hey,? a\.?i\.?[,.]? */i, '').slice(0, 300); if (t.length < 2) throw new UserError('Type what it should add, like "a phone on a table".'); if (list.asks.length >= MOST) throw new UserError(`That is over ${MOST} things in one video.`); const a = { id: id(list.asks), by: 'typed', text: t, ...wish(t, now, true), state: 'on', got: null };
  if (words) { const n = Number(after); if (!Number.isInteger(n) || n < -1 || n >= words.length) throw new UserError('Pick the line it goes after.'); a.after = n; a.line = lineBefore(words, n); } else { const s = Number(after?.scene); const w = Number(after?.word); if (!list.scenes?.[s] || !(w >= 0 && w <= list.scenes[s].words)) throw new UserError('Pick the line it goes after.'); a.spot = { scene: s, word: w }; a.line = String(after.line ?? '').slice(0, 300); } list.asks.push(a); return a;
}
// "Try again" on one it couldn't tell: the words on the page are yours by now, so they are read as typed.
export function anew(a, now = Date.now()) { a.got = null; delete a.ok; if (a.want.kind === null) { const w = wish(a.text, now, true); if (w.want.kind) a.want = w.want; } return a; }
export function drop(list, aid) { const a = find(list, aid); if (a.by === 'said') { a.state = 'off'; return; } list.asks = list.asks.filter((x) => x !== a); }

// What still needs you before the video can be made, in plain words.
export function needsYou(list) {
  const out = []; for (const a of list.asks) { const put = (why) => out.push({ id: a.id, why }); if (a.state === 'maybe') put('Was this meant for me?'); else if (a.unclear && a.state !== 'kept') put('Tap the last word of what you asked for.'); else if (a.state === 'on') { if (!a.got) put('Still getting it.'); else if (a.got.problem) put(a.got.problem); else if (a.want.kind === 'law' && !a.ok) put('Is this the right law?'); } } return out;
}
export const ready = (list) => list.asks.filter((a) => a.state === 'on' && a.got && !a.got.problem && (a.want.kind !== 'law' || a.ok));
export { sayAsk };
