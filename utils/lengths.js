// How long a video can be, for each shape. YouTube takes a Short of up to 3 minutes. A Short over
// one minute with somebody's claimed music or video in it is blocked, and ads in the middle of a
// video need 8 minutes (https://support.google.com/youtube/answer/15424877 and
// https://support.google.com/youtube/answer/6175006, read December 28, 2026). So 60 seconds stays
// under the minute, 3 minutes stays under the limit, and 8 minutes comes out a little over it.
import { UserError } from './logger.js';
import { paceOf } from './pace.js';

// aim: the seconds it should come out at, from and to. name: on a button. text: in a sentence.
export const LENGTHS = {
  short: [{ id: '30s', name: '30 sec', text: 'about 30 seconds', aim: [25, 32] }, { id: '60s', name: '60 sec', text: 'just under a minute', aim: [48, 57] }, { id: '90s', name: '90 sec', text: 'about 90 seconds', aim: [78, 92] }, { id: '3min', name: '3 min', text: 'just under 3 minutes', aim: [150, 170] }],
  wide: [{ id: '3min', name: '3 min', text: 'about 3 minutes', aim: [165, 205] }, { id: '6min', name: '6 min', text: 'about 6 minutes', aim: [335, 390] }, { id: '8min', name: '8+ min', text: 'a little over 8 minutes', aim: [515, 580] }],
};
const USUAL = { short: '60s', wide: '3min' };
// The three names of before 2.7. Plans for a week, trends and command lines still have them.
const OLD = { short: { short: '60s', medium: '90s', long: '3min' }, wide: { short: '3min', medium: '3min', long: '6min' } };
export const LENGTH_IDS = [...new Set([...LENGTHS.short, ...LENGTHS.wide].map((l) => l.id))]; export const ANY_LENGTH = [...LENGTH_IDS, ...Object.keys(OLD.wide)];

// The length that goes with this shape. One that only the other shape has becomes the closest one.
export function lengthFor(id, shape = 'wide') {
  const list = LENGTHS[shape] ?? LENGTHS.wide; const of = (x) => list.find((l) => l.id === x); if (!id) return of(USUAL[shape] ?? '3min'); return of(id) ?? of(OLD[shape]?.[id]) ?? (shape === 'short' ? of('3min') : list[0]);
}
// The one that comes closest to a video of that many seconds, or null when that isn't known.
export function closestLength(seconds, shape = 'wide') { if (!(seconds > 0)) return null; const list = LENGTHS[shape] ?? LENGTHS.wide; const mid = (l) => (l.aim[0] + l.aim[1]) / 2; return list.reduce((a, b) => (Math.abs(mid(b) - seconds) < Math.abs(mid(a) - seconds) ? b : a)).id; }
// For a length somebody asked for by name. A wrong pair is said, not quietly turned into another one.
export function checkLength(id, shape) {
  if (!id) return; if (!ANY_LENGTH.includes(id)) throw new UserError('Pick a length from the list.'); if (OLD.wide[id] ? shape === 'short' && id !== 'short' : !LENGTHS[shape].some((l) => l.id === id)) throw new UserError(`${shape === 'short' ? 'A YouTube Short can be 3 minutes at most, so that length doesn\'t fit. Pick' : 'That length is for a Short. Pick'} ${LENGTHS[shape].map((l) => l.name).join(', ').replace(/, ([^,]+)$/, ' or $1')}.`, 'too_long');
}

// Words and scenes for it, at the speed of the voice that reads it. A slow copied voice gets fewer.
const PAUSES = 0.036; const ENDS = 1.9; // seconds: between the words, as they come out on average, and at both ends
export function roomFor(id, shape, { settings, each = paceOf(settings) } = {}) {
  const length = lengthFor(id, shape); const count = (s) => (s - ENDS) / (each + PAUSES); const tidy = (n) => Math.round(n / 5) * 5; const [low, high] = length.aim.map(count).map(tidy); const brief = shape === 'short'; const per = brief ? (high < 200 ? 22 : 32) : 50; const from = Math.max(3, Math.round(low / per)); const to = Math.max(from + 1, Math.ceil(high / per));
  return { ...length, shape, each, low, high, words: `${low} to ${high}`, scenes: `${from} to ${to}`, brief, facts: Math.min(16, Math.max(3, Math.round(high / 85))) };
}
export const secondsOf = (words, each) => words * (each + PAUSES) + ENDS;

// What the facts can carry. Past this it would be filled up with words, and people hear that.
const EACH_FACT = 130; // words one good fact holds, with its setup and what it means
export function carried(facts, room, { settings } = {}) {
  const list = LENGTHS[room.shape]; let at = list.findIndex((l) => l.id === room.id); while (at > 0 && facts * EACH_FACT < roomFor(list[at].id, room.shape, { settings, each: room.each }).low) at -= 1; return roomFor(list[at].id, room.shape, { settings, each: room.each });
}
// Said on the video's page when it came out shorter than asked.
export function shortfall(asked, words) { const s = Math.round(secondsOf(words, asked.each)); return s < asked.aim[0] * 0.88 ? `You picked ${asked.name.replace('sec', 'seconds').replace('min', 'minutes')}. There was only enough to say for about ${s < 100 ? `${s} seconds` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}, so it stops there and isn't padded.` : null; }
