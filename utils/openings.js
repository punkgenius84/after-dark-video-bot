// Three ways to start one video. People decide in the first seconds if they stay, so the owner
// picks. Only the first line and the heading of the first scene change. Every opening goes through
// the same checks as the script, and one that fails is left out without holding anything up.
import fs from 'node:fs';
import path from 'node:path';
import { checkFacts, findFigures } from '../agents/fact-check-agent.js';
import { applyMode } from './fact-mode.js';
import { sentences } from './script-file.js';
import { UserError } from './logger.js';

export const OPENINGS = { mistake: 'The costliest mistake', question: 'A question', moment: 'One moment you can picture', number: 'A number from the sources', surprise: 'Something people get wrong' };
export const FIRST = 12; const WORDS = 30; const SHOW = 8; // the first line, all of it, and the heading on the screen
const str = { type: 'string' };
export const OPENINGS_SCHEMA = { type: 'array', items: { type: 'object', required: ['kind', 'say', 'show'], properties: { kind: { type: 'string', enum: Object.keys(OPENINGS) }, say: str, show: str } } };
export const openingsPrompt = (first) => `openings: exactly 3 ways to start this same video, the strongest first, each of a different kind: mistake (the costliest mistake people make with this), question (a question the viewer can't answer yet), moment (one concrete scene from the sources, told in the present), number (one figure from the sources), surprise (something most people get wrong). say is 1 or 2 short spoken sentences, and the first has at most ${FIRST} words. show is the heading on the screen, at most ${SHOW} words. The same rules hold for them as for the script. ${first}`;

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim(); const count = (t) => t.split(/\s+/).filter(Boolean).length; const ended = (t) => (/[.!?]["')\]”’]*$/.test(t) ? t : `${t}.`); const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const BLANK = /\[[^\]]{3,}\]|\b(?:lorem ipsum|TODO|TBD)\b|[<>]|https?:/i;
export function kindOf(say) { const [first = ''] = sentences(say); return first.endsWith('?') ? 'question' : findFigures(first).length ? 'number' : 'moment'; }
const alone = (script, { say, show }) => ({ title: '', thumbnail: '', description: '', notes: script.notes ?? [], scenes: [{ heading: show, narration: say, items: [], big: '', label: '' }] });

// What the first scene says now, cut in the part that changes and the part that stays.
function apart(scene, list) {
  const lines = sentences(scene.narration); const said = list.find((o) => scene.narration.startsWith(o.say)); const n = said ? sentences(said.say).length : 1;
  return { say: lines.slice(0, n).join(' '), rest: lines.slice(n).join(' '), kind: said?.kind };
}
// "copied" finds words taken from a trending title or a doubt about a claim. It gives a reason, or nothing.
export function openingsFor(script, given, sources, { copied = () => null, most = 3, yours = false, own = '' } = {}) {
  const [scene] = script.scenes; if (scene.kind === 'quote') return null; const read = []; // a quote's heading is somebody's exact words
  for (const o of Array.isArray(given) ? given.slice(0, 6) : []) {
    const say = ended(clean(o?.say)); const show = clean(o?.show); const lines = sentences(say); if (!Object.hasOwn(OPENINGS, o?.kind) || !show || lines.length > 2 || count(lines[0] ?? '') > FIRST || count(say) > WORDS || count(show) > SHOW || show.length > 90 || BLANK.test(`${say} ${show}`)) continue;
    const kind = (o.kind === 'question' && !say.includes('?')) || (o.kind === 'number' && !findFigures(say).length) ? kindOf(say) : o.kind; const one = { kind, say, show };
    if (!checkFacts(alone(script, one), sources, own).needsReview && !copied(one)) read.push(one);
  }
  const now = apart(scene, read); const first = { kind: now.kind ?? kindOf(now.say), say: now.say, show: scene.heading, ...(yours ? { yours: true } : {}) }; const list = [first];
  for (const o of read) if (list.length < most && list.every((x) => bare(x.say) !== bare(o.say) && (x.yours || x.kind !== o.kind))) list.push(o);
  if (list.length < 2) return null; const openings = { now: 0, rest: now.rest, list }; if (!yours && count(sentences(now.say)[0]) > FIRST + 3) { list.push(list.shift()); } // too long to start with
  return openings;
}

// Your own words. They are yours, so a figure in them is marked for you to check and not refused.
export function ownOpening(own) {
  const say = clean(own?.say); const show = clean(own?.show); if (!say) throw new UserError('Type what the voice should say first.'); const line = ended(say); const lines = sentences(line);
  if (count(lines[0]) > FIRST + 3 || count(line) > WORDS || lines.length > 3) throw new UserError(`That's long for an opening. Keep the first sentence to about ${FIRST} words, and all of it under ${WORDS}.`); if (count(show) > SHOW + 2 || show.length > 90) throw new UserError(`The words on the screen can be ${SHOW} at most.`);
  if (BLANK.test(`${line} ${show}`)) throw new UserError('An opening can\'t have a web address, < or > or a blank to fill in.'); return { kind: kindOf(line), say: line, show, own: true };
}
export function withOpening(script, openings, n) { const o = openings.list[n]; return { ...script, scenes: [{ ...script.scenes[0], heading: o.show || script.scenes[0].heading, narration: [o.say, openings.rest].filter(Boolean).join(' ') }, ...script.scenes.slice(1)] }; }

// The facts again, with what the pages said when it was written. They are kept in the video's folder.
export function checkAgain(script, folder, had) {
  const at = path.join(folder, 'sources'); const names = fs.existsSync(at) ? fs.readdirSync(at).filter((f) => /^\d+\.txt$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)) : [];
  const kept = names.map((f) => { const [name, url, , ...text] = fs.readFileSync(path.join(at, f), 'utf8').split('\n'); return { name, url, text: text.join('\n') }; }); const facts = checkFacts(script, [...kept, ...(had?.unreadSources ?? [])], had?.own);
  // Warnings about the rest of the script that only the writing step can see stay as they were.
  const doubts = (had?.warnings ?? []).filter((w) => w.where === 'script'); if (doubts.length) { facts.warnings.push(...doubts); facts.needsReview = true; facts.summary = `${facts.summary} Look at ${doubts.length === 1 ? 'one more point' : `${doubts.length} more points`} about its claims.`; }
  if (had?.off || had?.basis) return applyMode(facts, had.off ? 'off' : 'auto', { basis: had.basis ?? null });
  return had?.sourceNote ? { ...facts, sourceNote: had.sourceNote, summary: `${facts.summary} ${had.sourceNote}` } : facts;
}
