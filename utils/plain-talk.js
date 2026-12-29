// Whether a line sounds like somebody talking, or like something written down and read out.
// Plain word rules for English, shared by the AI writer's read-aloud pass and the boring
// check. No AI and no internet. They look at wording only, never at whether a line is true.
import { FILLER, stem, tellingWords, wordCount } from './spoken.js';
import { findFigures } from '../agents/fact-check-agent.js';

/* short forms: "do not" is written, "don't" is said */
const NOT = { do: 'don\'t', does: 'doesn\'t', did: 'didn\'t', is: 'isn\'t', are: 'aren\'t', was: 'wasn\'t', were: 'weren\'t', has: 'hasn\'t', have: 'haven\'t', had: 'hadn\'t', would: 'wouldn\'t', should: 'shouldn\'t', could: 'couldn\'t', will: 'won\'t', can: 'can\'t' };
const TWO = { is: '\'s', are: '\'re', will: '\'ll' };
const NEXT = '(?=\\s+(?!(?:and|but|or|so|because|if|when|than|to|as|at|in|on|for|by|then|now|today)\\b)[a-z$€£\\d])'; // something has to follow: "that's what it is." stays
const PRONOUN = new RegExp(`(?<!\\b(?:what|who|where|how|whatever|whoever|wherever|than|as)\\s+)\\b(?:(it|that|there|here|what|he|she) (is)|(you|they|we) (are)|(you|they|it|we) (will(?! not\\b)))\\b${NEXT}`, 'gi');
const NEVER = /\b(?:(do|does|did|is|are|was|were|has|have|had|would|should|could|will) not|(cannot|can not))\b(?=\s+(?!only\b)[a-z\d])/gi;
const QUOTED = /("[^"]*"|“[^”]*”)/;
const cased = (said, was) => (/^[A-Z]/.test(was) ? said[0].toUpperCase() + said.slice(1) : said);
const short = (t) => t.replace(PRONOUN, (m, a, x, b, y, c, z) => `${a ?? b ?? c}${TWO[(x ?? y ?? z).toLowerCase()]}`).replace(NEVER, (m, verb) => (/NOT/.test(m) ? m : cased(verb ? NOT[verb.toLowerCase()] : 'can\'t', m)));
// Leaves quotes alone, because those are somebody's exact words, and capitals ("do NOT").
export const contract = (text) => text.split(QUOTED).map((t, i) => (i % 2 ? t : short(t))).join('');

/* phrases and words that give a machine or a report away */
export const STOCK = /\b(?:in conclusion|in summary|to sum up|moreover|furthermore|additionally|it(?:'s| is) (?:worth|important) (?:noting|to note|mentioning|remembering)|(?:let's )?delve|in the (?:realm|world|landscape) of|ever[- ](?:evolving|changing)|game[- ]changer|let that sink in|here's the (?:thing|kicker|catch|deal)|but wait|the best part(?= is|[?:,])|don't take my word for it|(?:it|this|that)(?:'s| is)(?:n't| not) just (?:a |an |about )?[^.,;]{2,40}[,;.] (?:it|this|that)(?:'s| is)|plays? an? (?:key|crucial|vital|important|critical|significant) role|stay tuned|rest assured|a testament to|navigat\w+ the (?:world|complex\w*|landscape)|unlock(?:ing)? the (?:power|potential|secrets?)|the (?:truth|reality|fact) is|first and foremost|last but not least|in an era|buckle up|picture this|when all is said and done|the bottom line is|now more than ever)\b/i;
export const SWAPS = { utilize: 'use', utilizes: 'uses', utilizing: 'using', individuals: 'people', commence: 'start', approximately: 'about', 'prior to': 'before', 'in order to': 'to', obtain: 'get', sufficient: 'enough', numerous: 'many', facilitate: 'help', subsequently: 'then', therefore: 'so', thus: 'so', hence: 'so', 'due to the fact that': 'because', 'in the event that': 'if', 'a large number of': 'many', nevertheless: 'still', 'with regard to': 'about', regarding: 'about', assist: 'help', demonstrate: 'show', demonstrates: 'shows', ensure: 'make sure', purchase: 'buy' };
const BOOKISH = new RegExp(`\\b(${Object.keys(SWAPS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'i');

/* the shape and the rhythm of a line */
const WHEN = /^(?:and |but |then |so )?(?:in|by|since|during|from|for|until) (?:(?:early|late|mid|the year|january|february|march|april|may|june|july|august|september|october|november|december)[ -]+)*(?:19|20)\d\d\b/i;
const LINK = /^["“']?(?:so|but|and|then|now|because|still|instead|that|this|these|those|it|it's|they|he|she|which|or|also|even|yet|after that|until|meanwhile|here's|there's|not|no|yes|both|neither|same|only|once|if|when|why|how|what)\b|\?["”']?$/i;
const YOU = /\b(?:you|your|yours|yourself|you'\w+|we|our|us|let's)\b|\?/i; const IMPERATIVE = /^(?:ask|call|check|choose|click|delete|don't|find|get|give|go|hang|hold|keep|leave|lock|look|make|never|open|pick|press|put|read|save|say|send|set|start|stop|take|talk|tell|think|try|turn|type|use|wait|watch|write)\b/i;
const first = (t) => /^[\w']+/.exec(t.replace(/^["“']/, ''))?.[0].toLowerCase() ?? '';
const stems = (t) => new Set(tellingWords(t).map(stem));
const run = (list, from, same) => { let k = from + 1; while (k < list.length && same(list[k], list[k - 1], from)) k += 1; return k; };
const digits = (t) => (t.match(/\d[\d,.]*\d|\d/g) ?? []);

// English only. The rules would call every line of another language stiff.
export const isEnglish = (text) => { const w = text.toLowerCase().match(/\p{L}[\p{L}']*/gu) ?? []; return w.length > 0 && w.filter((x) => /^(?:the|a|an|and|is|are|to|of|it|it's|you|your|in|that|for|on|don't|they|this|was)$/.test(x)).length / w.length > 0.12; };

// What stands on screen during a scene, for lines that only read it out. Somebody's exact
// words may be read out, so a quote doesn't count.
export const onScreen = (s) => (s.kind === 'quote' ? '' : [s.heading, s.big, s.label, ...(s.items ?? []), s.chart?.title, s.page?.words].filter(Boolean).join(' '));

// lines: [{ text, scene }] in the order they are said. screens: what each scene shows, if
// anything. Returns the stiff spots as { kind, at, to, words }, "at" and "to" are line numbers.
export function stiffSpots(lines, { screens = [], energy = 'steady' } = {}) {
  const out = []; if (!isEnglish(lines.map((l) => l.text).join(' '))) return out; const add = (kind, at, to = at, words = '') => out.push({ kind, at, to, words }); const plain = lines.map((l) => ({ ...l, n: wordCount(l.text), bare: l.text.split(QUOTED).filter((_, i) => i % 2 === 0).join(' ') }));

  plain.forEach((l, i) => {
    const says = contract(l.bare); if (says !== l.bare) { const a = l.bare.split(/\s+/); const b = says.split(/\s+/); const at = a.findIndex((w, k) => w !== b[k]); add('written', i, i, a.slice(at, at + 2).join(' ').replace(/[.,!?;:]+$/, '')); }
    const stock = STOCK.exec(l.bare) ?? FILLER.exec(l.bare); if (stock) add('stock', i, i, stock[0]); const word = BOOKISH.exec(l.bare); if (word) add('bookish', i, i, word[0]);
  });

  // A scene where the voice does little more than read the picture out. One such line among
  // others is fine: a list or a page needs its words said as they come up.
  const reads = (l) => { const shown = screens[l.scene]; if (!shown || IMPERATIVE.test(l.text)) return false; const mine = [...stems(l.text)]; const seen = stems(shown); const figures = digits(l.text); return mine.length + figures.length >= 5 && mine.filter((w) => seen.has(w)).length / Math.max(1, mine.length) >= 0.85 && figures.every((f) => shown.includes(f)); };
  for (let i = 0; i < plain.length;) { const k = run(plain, i, (l) => l.scene === plain[i].scene); const mine = plain.slice(i, k).flatMap((l, n) => (reads(l) ? [i + n] : [])); if (mine.length / (k - i) > 0.6) add('screen', mine[0], mine.at(-1)); i = k; }

  // "In 2021 it was. In 2023 it was." Two are enough: it's a table, read out.
  for (let i = 0; i < plain.length;) { const table = (l) => WHEN.test(l.text) && findFigures(l.text).length > 1; const k = table(plain[i]) ? run(plain, i, table) : i + 1; if (k - i >= 2) add('table', i, k - 1); i = k; }
  for (let i = 0; i < plain.length;) { const w = first(plain[i].text); const k = w ? run(plain, i, (l) => first(l.text) === w) : i + 1; if (k - i >= 3) add('start', i, k - 1, w); i = k; }

  // The same length over and over, which is what makes a voice sound like a metronome.
  const most = energy === 'high' ? 6 : 4; for (let i = 0; i < plain.length;) { let k = i + 1; let [lo, hi] = [plain[i].n, plain[i].n]; while (k < plain.length && Math.max(hi, plain[k].n) - Math.min(lo, plain[k].n) <= 2) { lo = Math.min(lo, plain[k].n); hi = Math.max(hi, plain[k].n); k += 1; } if (k - i >= most) { add('rhythm', i, k - 1, `${lo === hi ? lo : `${lo} to ${hi}`}`); i = k; } else i += 1; }

  // Facts one after the other that never pick up what was just said, and a long stretch that forgets the viewer.
  const joined = (l, before) => (IMPERATIVE.test(l.text) && IMPERATIVE.test(before.text)) || LINK.test(l.text) || WHEN.test(l.text) || [...stems(l.text)].some((w) => stems(before.text).has(w)); for (let i = 0; i < plain.length;) { const k = run(plain, i, (l, before) => !joined(l, before)); if (k - i >= 5) add('loose', i, k - 1); i = k; }
  for (let i = 0; i < plain.length;) { const cold = (l) => !YOU.test(l.text) && !IMPERATIVE.test(l.text); const k = cold(plain[i]) ? run(plain, i, cold) : i + 1; if (k - i >= 10) add('viewer', i, k - 1); i = k; }
  return out;
}

/* what to say about each of them */
const swap = (w) => SWAPS[w.toLowerCase()]; const said = (w) => contract(`${w} x`).replace(/ x$/, '');
export const TELL = {
  written: (s) => `"${s.words}" is how people write. Say "${said(s.words)}".`,
  stock: (s) => `"${s.words}" is a stock phrase. Say the thing itself.`,
  bookish: (s) => `"${s.words}" is a word for reports. Say "${swap(s.words)}".`,
  screen: () => 'The voice only reads out what is on screen. Say what it means for the viewer.',
  table: (s) => `${s.to - s.at + 1} lines in a row go "in this year it was that". Tell it as one move, from where it started to where it went.`,
  start: (s) => `${s.to - s.at + 1} lines in a row start with "${s.words}". Start one another way.`,
  rhythm: (s) => `${s.to - s.at + 1} lines in a row are ${s.words} words long. Make one much shorter, or join two.`,
  loose: (s) => `${s.to - s.at + 1} facts in a row, and none picks up the one before it. Link them, so one leads to the next.`,
  viewer: (s) => `${s.to - s.at + 1} lines go by without speaking to the viewer. Say "you" where it's about them.`,
};
export const stiffNotes = (spots, most = 24) => spots.slice(0, most).map((s) => ({ at: s.at, to: s.to, note: TELL[s.kind](s) }));

/* what the AI writer is told */
const PACE = {
  high: 'Keep it fast: most sentences are short, some only three words. Still break the beat with a longer one now and then.',
  calm: 'Take your time: sentences can run longer, up to about 22 words, with a short one after them to let it land.',
  steady: 'Mix the lengths on purpose: a sentence of 15 to 20 words, then one of four, then one in between.',
};
export function voiceRules(style = null) {
  return `How it has to sound, because it is heard and not read:
- Like one person telling a friend something at the kitchen table. Speak to one viewer, as "you", ${style?.kind === 'story' ? 'but in a story stay with the people in it, and don\'t push a "you" into it' : 'wherever it is about them'}. Always use short forms: don't, it's, you're, that's, can't.
- ${PACE[style?.energy] ?? PACE.steady} Never three sentences in a row with the same length or the same start.
- Each line picks up the one before it: it answers it, carries on a word from it, or turns it around. "So" and "but" are for real turns, about one line in six. Never two lines in a row that start with one of them. Only say that one thing caused another when a source says so.
- Never read numbers out like a table. Not "In 2020 it was A. In 2022 it was B. In 2024 it was C." but "It was A back in 2020. By 2024? C." Pick the one or two numbers that carry the point.
- Don't read the screen out. On a chart, a list or a page, the picture shows it. The voice says what it means, or what to do about it.
- An everyday example helps where it only shows what a source already says. Open it with "Say" or "Imagine", so nobody takes it for something that happened, and give it no name, place or number.
- No stock phrases like "here's the thing", "let that sink in", "it's worth noting", "in conclusion", "it's not just X, it's Y", "when it comes to". No report words like "utilize", "individuals", "furthermore".
- Read each line out loud in your head. If you wouldn't say it to somebody's face, say it another way.`;
}
