// Finds the parts of a finished wide video that can stand alone as a Short, and turns one
// into a script and a timing of its own. It only ever cuts between spoken lines, so no
// sentence is cut in half. The picking is plain rules about wording, and the owner decides.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { bulletTimes, clock, SHORT_LIMIT } from './timeline.js';
import { hookOf, leansBack, META, stem, tellingWords } from './spoken.js';
import { readFinished } from './finished.js';
import { writeJsonFile } from './config.js';
import { UserError } from './logger.js';

export const PACE = { start: 0.15, sentence: 0.22, scene: 0.42, end: 0.6 }; // tighter than a long video
export const BEST = { least: 28, most: 60 }; const LEAST = 8;
const round = (n) => Math.round(n * 10) / 10;

export function shortSeconds(lines, from, to) {
  let total = PACE.start + PACE.end; for (let n = from; n <= to; n += 1) total += lines[n].end - lines[n].start + (n === from ? 0 : lines[n].scene === lines[n - 1].scene ? PACE.sentence : PACE.scene); return total;
}

/* one part */
// The scenes of lines "from" to "to". A list keeps the items those lines talk about.
export function cutScript({ script, timeline, lines }, { from, to, title, description = '', tags = [] }) {
  const scenes = []; const times = [];
  for (let i = lines[from].scene; i <= lines[to].scene; i += 1) {
    const all = lines.filter((l) => l.scene === i); const kept = all.filter((l) => l.n >= from && l.n <= to); const whole = kept.length === all.length; const old = script.scenes[i]; const scene = { ...old, narration: kept.map((l) => l.text).join(' '), face: false, pause: undefined };
    if (old.kind === 'face') scene.kind = 'statement';
    if (!whole && old.items.length) {
      const last = kept.at(-1).n === all.at(-1).n; const [a, b] = [kept[0].start - 1e-6, last ? Infinity : kept.at(-1).end]; const shown = bulletTimes(old.items, timeline.scenes[i].sentences).map((t) => t >= a && t < b); const pick = (_, k) => shown[k];
      scene.items = old.items.filter(pick); scene.marks = (old.marks ?? []).filter(pick); if (!scene.items.length) scene.kind = 'statement'; else if (old.kind === 'steps' && !shown[0]) scene.kind = 'points'; // "1" on the third step would be wrong
    }
    if (!whole && old.kind === 'number' && !kept.some((l) => l.text.includes(old.big.replace(/[^\d.,]/g, '').replace(/[.,]$/, '') || old.big))) scene.kind = 'statement';
    if (['statement', 'title', 'end'].includes(scene.kind)) { scene.items = []; scene.marks = []; if (scene.kind === 'end') scene.kind = 'statement'; }
    scenes.push(scene); times.push(kept);
  }
  return { script: { ...script, title, description, tags, thumbnail: '', scenes }, times };
}

/* picking */
const listScene = (s) => ['points', 'steps', 'compare'].includes(s.kind);
export function rate({ script, lines }, from, to) {
  const [a, b] = [lines[from], lines[to]]; const part = lines.slice(from, to + 1); const long = shortSeconds(lines, from, to); const hook = hookOf(a.text); let score = hook.score; const why = [];
  if (hook.score >= 2 && leansBack(a.text) < 2) why.push(`Opens with ${hook.good.slice(0, 2).map((g) => ({ 'a question': 'a question', 'a number': 'a number', 'a situation people know': 'a situation people know', short: 'a short line' }[g] ?? `a line that ${g}`)).join(', and ')}`);
  score += long >= BEST.least && long <= BEST.most ? 3 : long >= 22 && long <= 66 ? 0 : -20;
  const startsScene = from === 0 || lines[from - 1].scene !== a.scene; const next = lines[to + 1]; const endsScene = !next || next.scene !== b.scene;
  if (startsScene) score += 1; if (endsScene) { score += 3; why.push('Ends where that part of the video ends'); } else score -= leansBack(next.text) ? 3 : 1.5;
  const whole = [...new Set(part.map((l) => l.scene))].filter((i) => lines.filter((l) => l.scene === i).every((l) => l.n >= from && l.n <= to));
  if (whole.some((i) => listScene(script.scenes[i]))) { score += 2; why.push('Has a whole list people can use'); } if (whole.some((i) => script.scenes[i].kind === 'number')) { score += 1.5; why.push('Shows the big number'); }
  const count = new Set(part.map((l) => l.scene)).size; score -= (count - 1) * 0.75 + Math.max(0, count - 2); if (!startsScene && count > 1) score -= 1; score -= part.filter((l) => META.test(l.text)).length * 1.5; if (script.scenes[b.scene].kind === 'end') score -= 4; if (leansBack(part[1]?.text ?? '') === 2 && !startsScene) score -= 0.5;
  return { from, to, score, why };
}

// A part starts where a scene starts. It may only skip lines that lean on what came before
// ("And don't think you'd catch it."), because later lines count on the ones above them.
const canStart = (lines, n) => { let k = n; while (k > 0 && lines[k - 1].scene === lines[n].scene) { k -= 1; if (!leansBack(lines[k].text) || n - k > 2) return false; } return leansBack(lines[n].text) < 2; };

// The best parts that don't share much with each other. A 4 minute video gives about four.
export function bestParts(finished, most = 5) {
  const { lines, timeline } = finished; const all = [];
  for (let from = 0; from < lines.length; from += 1) if (canStart(lines, from)) for (let to = from; to < lines.length; to += 1) { const long = shortSeconds(lines, from, to); if (long > 66) break; if (long >= 22) all.push(rate(finished, from, to)); }
  const kept = []; const limit = Math.min(most, Math.max(1, Math.round(timeline.seconds / 55)));
  for (const c of all.sort((x, y) => y.score - x.score)) { if (kept.length >= limit || c.score < 4) break; if (kept.every((k) => Math.min(c.to, k.to) - Math.max(c.from, k.from) + 1 <= 0.25 * Math.min(c.to - c.from + 1, k.to - k.from + 1))) kept.push(c); }
  return kept.sort((x, y) => x.from - y.from);
}

/* words for YouTube */
const oneLine = (t, most) => { const s = String(t ?? '').replace(/[<>\s]+/g, ' ').trim(); return [...s].slice(0, most).join('').trim(); };
export function titleFor({ script, lines }, from, to) {
  const time = new Map(); for (const l of lines.slice(from, to + 1)) time.set(l.scene, (time.get(l.scene) ?? 0) + l.end - l.start);
  const headings = [...time].filter(([i]) => script.scenes[i].heading && !/^Part \d+$/.test(script.scenes[i].heading)).sort((a, b) => b[1] - a[1]).map(([i]) => script.scenes[i].heading);
  const first = script.scenes[lines[from].scene].heading; const heading = (headings.includes(first) && hookOf(first).score >= 3 ? first : null) ?? headings.find((h) => h !== script.title) ?? headings[0]; if (!heading) return oneLine(lines[from].text.length <= 70 ? lines[from].text : script.title, 100);
  // "What to do on the call" says nothing by itself, so it gets the subject behind it.
  const about = new Set(tellingWords(`${script.title} ${script.tags.join(' ')}`).map(stem)); const subject = script.tags[0]; const telling = tellingWords(heading).filter((w) => about.has(stem(w))).length; if (!subject || telling > 1) return oneLine(heading, 100);
  const both = `${heading} | ${subject.replace(/^./, (c) => c.toUpperCase())}`; return oneLine(both.length <= 100 ? both : heading, 100);
}
export function tagsFor({ script, lines }, from, to) {
  const said = new Set(tellingWords(lines.slice(from, to + 1).map((l) => l.text).join(' ')).map(stem)); const fits = (t) => tellingWords(t).filter((w) => said.has(stem(w))).length; return script.tags.map((t, i) => ({ t, i, n: fits(t) })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.t);
}

/* the plan: shorts.json in the long video's folder */
const newId = () => crypto.randomBytes(4).toString('hex');
export function newPick(finished, part, extra = {}) {
  const { script } = finished; const { from, to } = part; return { id: newId(), from, to, why: part.why ?? [], by: extra.by ?? 'rules', title: oneLine(extra.title, 100) || titleFor(finished, from, to), description: oneLine(extra.description, 1000) || `From the full video: ${oneLine(script.title, 100)}`, tags: tagsFor(finished, from, to), made: null };
}
export function canCut(video) {
  if (['making', 'waiting', 'failed'].includes(video.status)) return 'Finish this video first. Then you can cut Shorts from it.'; if (video.details?.from) return 'This is already a Short from a longer video.'; if (video.details?.format === 'short') return 'This one is a Short already.'; return null;
}
const planFile = (video) => path.join(video.folder, 'shorts.json');
const madeAt = (video) => { try { return fs.statSync(path.join(video.folder, 'captions.srt')).mtimeMs; } catch { return 0; } };

export function readPlan(video, finished) {
  let saved = null; try { saved = JSON.parse(fs.readFileSync(planFile(video), 'utf8')); } catch { /* the first look */ }
  if (saved?.version === 1 && saved.madeAt === madeAt(video) && Array.isArray(saved.picks)) return saved;
  const plan = { version: 1, madeAt: madeAt(video), picks: bestParts(finished).map((p) => newPick(finished, p)) }; writeJsonFile(planFile(video), plan); return plan;
}
export const savePlan = (video, plan) => { writeJsonFile(planFile(video), plan); return plan; };

// Checks what the page sends. Changing the start, the end or the words makes it a new Short.
export function changePicks(finished, old, raw) {
  if (!Array.isArray(raw) || raw.length > 30) throw new UserError('That isn\'t a list of Shorts.'); const { lines } = finished;
  return raw.map((r) => {
    const was = old.find((p) => p.id === r?.id); const from = Number(r?.from); const to = Number(r?.to); if (![from, to].every((n) => Number.isInteger(n) && n >= 0 && n < lines.length) || from > to) throw new UserError('The end has to come after the start.');
    const long = shortSeconds(lines, from, to); if (long > SHORT_LIMIT) throw new UserError(`That part runs ${clock(long)}, and a YouTube Short can be 3 minutes at most. Pick an earlier end.`, 'too_long'); if (long < LEAST) throw new UserError(`That part runs ${Math.round(long)} seconds, which is too short to say anything. Pick a later end.`, 'too_short');
    const moved = !was || was.from !== from || was.to !== to; const base = moved ? newPick(finished, rate(finished, from, to), { by: 'you' }) : was; const own = (v, or, before) => (v === undefined || (moved && was && v === before) ? or : v); // your words stay, the bot's follow the cut
    const title = oneLine(own(r.title, base.title, was && titleFor(finished, was.from, was.to)), 101); if (!title) throw new UserError('Type a title for the Short.'); if ([...title].length > 100) throw new UserError('YouTube allows 100 characters in a title. Shorten it.');
    const description = String(r.description ?? base.description).replace(/[<>]/g, '').replace(/[^\S\n]+/g, ' ').trim().slice(0, 3000); const tags = (Array.isArray(r.tags) ? r.tags : base.tags).map((t) => oneLine(t, 60)).filter(Boolean).slice(0, 40);
    const same = was && !moved && title === was.title && description === was.description && tags.join() === was.tags.join(); return { ...base, id: was?.id ?? base.id, title, description, tags, made: same ? was.made : null };
  });
}

// What the page needs to know about a part, worked out fresh each time.
export function aboutPick({ lines, script }, p) {
  const long = shortSeconds(lines, p.from, p.to); const [first, next] = [lines[p.from], lines[p.to + 1]]; const tips = [];
  if (leansBack(first.text) === 2) tips.push('The first line leans on the one before it, so it can sound like you missed something. Try starting a line later or earlier.'); else if (hookOf(first.text).score < 2) tips.push('The first line is a quiet start. A question, a number or something at stake would pull harder.'); if (next && next.scene === lines[p.to].scene && leansBack(next.text)) tips.push('The line after the end carries on the same thought. Try ending one line later or earlier.');
  if (long > 60) tips.push(`It runs ${Math.round(long)} seconds. That's allowed, but shorter ones are easier to watch to the end.`); if (long < 20) tips.push(`It's only ${Math.round(long)} seconds long.`); const meta = lines.slice(p.from, p.to + 1).find((l) => META.test(l.text)); if (meta) tips.push(`It says "${meta.text.length > 90 ? `${meta.text.slice(0, 87)}...` : meta.text}" Check that this is still true in a short clip.`);
  return { ...p, seconds: round(long), start: round(first.start), end: round(lines[p.to].end), scenes: new Set(lines.slice(p.from, p.to + 1).map((l) => l.scene)).size, heading: script.scenes[first.scene].heading, tips };
}
export { readFinished };
