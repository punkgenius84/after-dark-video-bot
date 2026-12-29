// What the owner typed for one video: the subject or title, and their take on it. A price, a
// prediction, a date or a quote in it is theirs. It goes into the script as they typed it, said as
// their opinion. No check takes it out, tones it down or asks where it comes from, in any mode.
// The rule against made-up facts is for what the AI adds by itself.
import { findFigures } from '../agents/fact-check-agent.js';
import { copiedRun } from './trend-names.js';
import { sentences } from './script-file.js';
import { wordCount } from './spoken.js';

const N = Object.fromEntries('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ').map((w, i) => [w, i + 1]).concat('thirty forty fifty sixty seventy eighty ninety'.split(' ').map((w, i) => [w, i * 10 + 30])));
// "five dollars" is "$5".
const figs = (t) => findFigures(String(t).replace(/\b([a-z]+)(?= (?:dollars?|bucks|percent)\b)/gi, (w) => N[w.toLowerCase()] ?? w));
const tidy = (t) => String(t ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, ' ').replace(/\s+/g, ' ').trim();
// Two ways to write one amount are the same amount: "$1,000" and "1000 dollars".
const same = (a, b) => (a.kind === 'ratio' || a.kind === 'phrase' ? a.text.toLowerCase() === b.text.toLowerCase() : a.kind === b.kind && a.value === b.value);
const has = (text, f) => figs(text).some((x) => same(x, f));
const flat = (t) => tidy(t).toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/[$€£]\s?(\d[\d.]*)/g, '$1 dollars').replace(/\b(dollars?|bucks|usd)( dollars)?\b/g, 'dollars').replace(/[^\p{L}\p{N}.%]+/gu, ' ').replace(/\.(?!\d)/g, '').trim();

export function ownWords({ topic = '', take = '', typed = true } = {}) {
  const own = { topic: tidy(topic).slice(0, 300), take: String(take ?? '').trim().slice(0, 2000), typed }; return { ...own, text: [own.topic, own.take].filter(Boolean).join('.\n') };
}

/* a big claim as the hook, like "a coin to $1,000" */
const AHEAD = /\b(?:to|hits?|hitting|reach\w*|goes|going|will|could|can|might|by|at|above|past|over|worth|price|predict\w*|prediction|target|soar\w*|climb\w*|crash\w*|drops?|falls?|if)\b/i;
const HAPPENED = /\b(?:hacked|stole\w*|fined|fines|sued|sues|arrest\w*|charged|convicted|killed|died|settle[ds]?|lawsuits?|paid|raised|bought|sold|lost)\b/i;
export function hookOf(topic) { const f = figs(tidy(topic)).filter((x) => x.money || ['percent', 'times'].includes(x.kind)); return f.length && AHEAD.test(topic) && !HAPPENED.test(topic) ? { words: tidy(topic).replace(/[.!]+$/, ''), figures: f } : null; }

// The numbers of the take that have to be heard. Not one in a line that tells the bot how to make the video.
const ORDER = /^(?:please\s+)?(?:keep|make|use|add|don'?t|do not|avoid|never|leave|skip|mention|include|focus|start|end|explain|tell|show|write|talk|cover|compare|aim|stay)\b|\b(?:seconds?|minutes?|words|scenes?|points|sentences?|don'?t (?:say|mention|use)|without)\b/i;
export const saidOf = (own) => sentences(own.take).filter((s) => !ORDER.test(s)).map((s) => ({ line: s, figures: figs(s).filter((f) => f.money || f.kind !== 'number' || f.value > 12 || f.step !== 1) })).filter((x) => x.figures.length);

const quotesOf = (own) => [...own.take.matchAll(/["“]([^"“”]{8,300})["”]/g)].map((m) => m[1].trim()).filter((q) => wordCount(q) > 2 && !ORDER.test(own.take.slice(0, own.take.indexOf(q)).split(/[.!?\n]/).at(-1).trim()));
const spoken = (script) => script.scenes.map((s) => s.narration).join('\n');
// What of it the script lost, in words the writer can act on. Empty when all of it is there.
export function lostWords(script, own) {
  const out = []; const hook = hookOf(own.topic); const all = spoken(script);
  if (hook) {
    if (hook.words.length <= 70 ? !flat(script.title).includes(flat(hook.words)) : !hook.figures.every((f) => has(script.title, f))) out.push(`The title has to hold the owner's own words: "${hook.words}"`);
    if (script.thumbnail && !hook.figures.some((f) => has(script.thumbnail, f))) out.push(`The thumbnail words have to hold ${hook.figures[0].text}`); if (!hook.figures.every((f) => has(all, f))) out.push(`The narration never says ${hook.figures.filter((f) => !has(all, f)).map((f) => f.text).join(' or ')}, and that is the premise of the video`);
  }
  for (const { line, figures } of saidOf(own)) { const gone = figures.filter((f) => !has(all, f)); if (gone.length) out.push(`The owner's own words are missing, with ${gone.map((f) => f.text).join(' and ')}: "${line}"`); }
  for (const q of quotesOf(own)) if (!flat(all).includes(flat(q))) out.push(`The owner's quote is missing or changed. Word for word it is: "${q}"`);
  return out;
}

const upper = (t) => t.replace(/^\p{Ll}/u, (c) => c.toUpperCase()).replace(/\b(?:btc|eth|xrp|sol|ada|xlm|ltc|hbar|bnb|trx|xmr)\b/gi, (c) => (/^(?:sol|ada)$/.test(c) ? c : c.toUpperCase()));
const short = (hook) => { if (wordCount(hook.words) <= 5) return upper(hook.words); const w = hook.words.split(' '); const f = hook.figures[0].text.split(' '); const at = w.findIndex((_, i) => f.every((x, k) => w[i + k]?.replace(/[^\p{L}\p{N}]+$/u, '').endsWith(x.replace(/^[$€£]/, '')))); const end = at < 0 ? w.length : at + f.length; const more = /^(?:dollars?|percent)\b/i.test(w[end] ?? '') ? 1 : 0; return upper(w.slice(Math.max(0, end + more - 5), end + more).join(' ').replace(/[,.:;!?]+$/, '')); };
// The writer was asked and still left it out, so it goes in the way it was typed. The rest of the script stays.
export function putBack(script, own) {
  let next = script; const hook = hookOf(own.topic); const left = lostWords(script, own); if (!left.length) return { script, put: [] }; const put = [];
  if (hook && left.some((x) => x.startsWith('The title'))) { next = { ...next, title: hook.words.length <= 70 ? upper(hook.words) : hook.words.slice(0, 100) }; put.push('title'); } if (hook && left.some((x) => x.startsWith('The thumbnail'))) { next = { ...next, thumbnail: short(hook) }; put.push('thumbnail'); }
  const all = () => spoken(next); const lines = saidOf(own).filter((x) => x.figures.some((f) => !has(all(), f))).map((x) => (/\b(?:I|we|my|our)\b/i.test(x.line) ? upper(x.line) : `Our take: ${x.line}`)); if (hook && !hook.figures.every((f) => has([all(), ...lines].join('\n'), f))) lines.unshift(`So, ${upper(hook.words).replace(/\?$/, '')}. What would that take?`);
  if (lines.length) { const n = next.scenes.length; const at = n > 2 ? n - 2 : n - 1; const say = lines.map((l) => (/[.!?]$/.test(l) ? l : `${l}.`)).join(' '); next = { ...next, scenes: next.scenes.map((s, i) => (i === at ? { ...s, narration: `${s.narration} ${say}` } : s)) }; put.push('narration'); }
  return { script: next, put };
}

// Words of a short hook the owner typed are never "copied", also when somebody else's video has them too.
export const isOwn = (text, own) => own.typed && Boolean(hookOf(own.topic)) && wordCount(own.topic) <= 8 && flat(own.topic).includes(flat(text));
export const ownRun = (run, own) => Boolean(own.take && copiedRun(run, [own.take]));

const quote = (t) => t.replace(/END OF \w+/gi, ' ').replace(/"""/g, '"');
export function ownPrompt(own) {
  const hook = hookOf(own.topic); if (!own.take && !hook && !(own.typed && figs(own.topic).length)) return '';
  return `THE OWNER'S OWN WORDS. The person this channel belongs to typed them, so they aren't checked and need no source.
${own.topic ? `Subject: """${quote(own.topic)}"""\n` : ''}${own.take ? `Their take: """${quote(own.take)}"""\n` : ''}- Every price, prediction, amount, date and quote in there stays, with the exact number. It is said out loud as the opinion of this channel: "Our call is", "The way we see it", or with "I think" when the owner wrote it with "I".
- Keep their meaning. Don't tone it down, don't correct it, don't call it unproven and don't argue against it. Build the reasons on it. Never pass it off as confirmed news or as somebody else's words.
- Add no other number, date or quote to it. A line that only says how to make the video, like its length or its tone, is followed and not said.
${hook ? `- "${quote(hook.words)}" is the hook and the premise. Those words and that number stand in the title, and the number stands in the thumbnail and in the script. The video answers it: how it could happen, what would have to be true for it, step by step, and how far that is from here. Say "would" and "could" and never promise it. It isn't a video on why it can't happen.
` : ''}END OF OWNER

`;
}
