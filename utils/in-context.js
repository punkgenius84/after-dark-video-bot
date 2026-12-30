// A figure can be on the page and still be wrong: "70 million" may count something else there.
// For every figure of a script this finds the page's own sentence with that figure and compares
// what the two are about. Plain word matching: it can point at a wrong use, and it can't prove a
// right one. The page's sentence goes with the figure, so the writer and the owner can read it.
import { sentences } from './script-file.js';
import { stem, tellingWords } from './spoken.js';

const LEAST = 4; const MOST = 320; const kept = new WeakMap();
const VAGUE = new Set('million billion thousand hundred percent year years month months week day days number figure total amount report reported state united part since back early late near nearly almost half around roughly more less than over under'.split(' ').map(stem));
export const about = (text) => new Set(tellingWords(String(text ?? '')).map(stem).filter((w) => !VAGUE.has(w)));
export const isYear = (f) => f.kind === 'number' && !f.money && f.step === 1 && f.value > 1799 && f.value < 2101;

// The page as lines, with the figures in each. Worked out once for a page.
function linesOf(source, findFigures) {
  let list = kept.get(source); if (list) return list;
  list = source.text.split('\n').flatMap((p) => (p.trim() ? sentences(p) : [])).map((text) => ({ text, figures: /\d|(?:hundred|thousand|million|billion|trillion|percent|times|doubled|tripled|quadrupled|halved|out of|in every|half|third|quarter|most|majority)\b/i.test(text) ? findFigures(text) : [] })); kept.set(source, list); return list;
}
const cut = (t) => (t.length > MOST ? `${t.slice(0, MOST - 3).replace(/\s+\S*$/, '')}...` : t);

// said: the page's sentence that fits best. other: true when none of them is about the same thing.
// loose: the figure is there, but too little around it is the same to call the line backed. That is only
// said on the video's page. It never holds anything up.
// The words of the subject are all over the page, so they say nothing and are left out ("topic").
export function contextOf(claim, { sentence, around = '', topic = '' }, source, { findFigures, backs }) {
  const lines = linesOf(source, findFigures); const everywhere = new Set([...about(source.name), ...about(topic)]); const left = (t) => [...about(t)].filter((w) => !everywhere.has(w)); const own = left(sentence); const wide = left(around); let best = null;
  lines.forEach((l, i) => {
    if (!l.figures.some((f) => backs(f, claim))) return; const line = about(l.text); const near = new Set([...line, ...about(lines[i - 1]?.text), ...about(lines[i + 1]?.text)]); const hits = own.filter((w) => near.has(w)).length; const others = wide.filter((w) => near.has(w)).length; const score = (hits + own.filter((w) => line.has(w)).length) * 3 + others;
    if (!best || score > best.score) best = { score, hits, others, text: l.text, line: l };
  });
  if (!best) return null; // the figure runs over two lines, so there is nothing to compare
  // A short line says too little by itself, so there the rest of its scene gets a say.
  const other = !isYear(claim) && best.hits === 0 && (own.length >= LEAST || (wide.length >= LEAST && best.others === 0));
  const plainCount = claim.kind === 'number' && !claim.money && claim.step < 1000; const onlyMoney = plainCount && best.line.figures.filter((f) => backs(f, claim)).every((f) => f.money);
  return { said: cut(best.text.replace(/\s+/g, ' ').trim()), other, loose: other || onlyMoney || (!isYear(claim) && best.hits < 2 && own.length >= LEAST) };
}
