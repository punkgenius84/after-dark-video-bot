// Compares every figure in a script with the text of its sources. It is a plain
// comparison, not an AI opinion: it can prove a number appears in a source, and it
// can't judge whether a sentence without numbers is true.
import { sentences } from '../utils/script-file.js';
import { visualClaims } from '../utils/visual-tags.js';
import { contextOf, isYear } from '../utils/in-context.js';

const SCALE = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, b: 1e9, bn: 1e9, trillion: 1e12 };
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
const wordNumber = Object.keys(WORDS).join('|');

// One letter after a space is a unit: "70 m" is 70 meters. "70m" and "$70 m" are millions.
const DIGITS = /(?<![\w.,])([$€£]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s*(%|percent\b|times\b|thousand\b|million\b|billion\b|trillion\b|bn\b)|(x\b|[kmb]\b)|(?<=[$€£][\d.,]+)\s+([kmb]\b))?/gi;
const SPELLED = new RegExp(`\\b(?:(${wordNumber})(?:[- ](${wordNumber}))?)\\s+(percent|times|thousand|million|billion|trillion)\\b`, 'gi');
const RATIO = new RegExp(`\\b(\\d+|${wordNumber}) (?:in|out of) (?:every )?(\\d+|${wordNumber})\\b`, 'gi');
const FRACTION = /\b(half|a third|two[- ]thirds|a quarter|three[- ]quarters|most|the majority) of (?:all |the )?(?:people|users|americans|adults|victims|companies|investors|customers|men|women|consumers|businesses)\b/gi;
const MULTIPLE = /\b(doubled|tripled|quadrupled|halved)\b/gi;

const MONEY = /^\s*(?:US |U\.S\. )?(?:dollars?|bucks|USD)\b/i; // "25 dollars" is money as much as "$25"
export function findFigures(text) {
  const found = []; const taken = [];
  const free = (m) => !taken.some(([a, b]) => m.index < b && m.index + m[0].length > a);
  const add = (m, figure) => { taken.push([m.index, m.index + m[0].length]); found.push({ text: m[0].trim(), ...figure }); };
  for (const m of text.matchAll(RATIO)) add(m, { kind: 'ratio', pair: [m[1], m[2]].map((v) => WORDS[v.toLowerCase()] ?? Number(v)) });
  for (const m of text.matchAll(SPELLED)) {
    if (!free(m)) continue;
    const [a, b] = [WORDS[m[1].toLowerCase()], m[2] ? WORDS[m[2].toLowerCase()] : 0];
    const value = b === 100 ? a * b : a + b; const unit = m[3].toLowerCase();
    add(m, { kind: unit === 'percent' ? 'percent' : unit === 'times' ? 'times' : 'number', value: value * (SCALE[unit] ?? 1), step: SCALE[unit] ?? 1, money: MONEY.test(text.slice(m.index + m[0].length, m.index + m[0].length + 14)) });
  }
  for (const m of text.matchAll(DIGITS)) {
    if (!free(m)) continue;
    const plain = m[2].replace(/,/g, ''); const unit = (m[3] ?? m[4] ?? m[5] ?? '').toLowerCase();
    const scale = SCALE[unit] ?? 1; const decimals = plain.split('.')[1]?.length ?? 0;
    const kind = unit === '%' || unit === 'percent' ? 'percent' : unit === 'times' || unit === 'x' ? 'times' : 'number';
    add(m, { kind, money: Boolean(m[1]) || MONEY.test(text.slice(m.index + m[0].length, m.index + m[0].length + 14)) || /(?:USD|US|dollars?)\s*$/.test(text.slice(Math.max(0, m.index - 8), m.index)), value: Number(plain) * scale, step: scale * 10 ** -decimals });
  }
  for (const pattern of [FRACTION, MULTIPLE]) for (const m of text.matchAll(pattern)) if (free(m)) add(m, { kind: 'phrase' });
  return found;
}

// "$17.4 million" is backed by "$17,366,758": the source rounds to what was said.
// It works one way only. A source that says "about 17 million" can't back 17.4.
export function backs(source, claim) {
  if (claim.kind === 'phrase') return source.kind === 'phrase' && source.text.toLowerCase() === claim.text.toLowerCase();
  if (source.kind !== claim.kind) return false;
  if (claim.kind === 'ratio') return source.pair[0] === claim.pair[0] && source.pair[1] === claim.pair[1];
  if (claim.money && !source.money) return false;
  if (source.value === claim.value) return true;
  return source.step <= claim.step && Math.abs(source.value - claim.value) <= claim.step / 2 * (1 + 1e-9);
}

const VAGUE = [
  [/\b(?:studies|research|surveys|experts?|scientists|statistics|data) (?:show|shows|say|says|suggest|suggests|prove|proves|agree|agrees|predict|predicts|believe)\b/i, 'says "studies show" or "experts say" without naming who'],
  [/\b(?:I|we)(?:'ve| have) (?:spent|worked|tested|used|helped|seen|been)\b|\bin my (?:\w+ )?experience\b|\bas an? (?:doctor|lawyer|attorney|advisor|adviser|financial \w+|expert|professional)\b/i, 'claims personal experience, which a synthetic voice does not have'],
  [/\bguarantee(?:d|s)?\b|\bcan'?t lose\b|\brisk[- ]free\b|\b100% (?:safe|certain|sure)\b/i, 'promises a sure result'],
];

// "January 21": the page has to have that day of that month, not just a 21 somewhere.
const MONTH = '(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const DAY = new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:%|percent))|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?![a-z])`, 'gi');
const daysIn = (text) => [...String(text ?? '').matchAll(DAY)].map((m) => `${(m[1] ?? m[4]).slice(0, 3).toLowerCase()} ${Number(m[2] ?? m[3])}`);
const isDay = (claim, text) => claim.kind === 'number' && !claim.money && claim.step === 1 && claim.value <= 31 && daysIn(text).find((d) => d.endsWith(` ${claim.value}`));

// A page is read for its figures once, however often a script is checked against it.
const read = new WeakMap(); function figuresOf(page) { if (!read.has(page)) read.set(page, findFigures(page.text)); return read.get(page); }

// How many of them the page backs only in part. Information for the owner, never a stop.
export const partly = (figures) => { const n = figures.filter((f) => f.part).length; return n ? ` (${n} of them only in part)` : ''; };

// own: what the owner typed for this video. A figure or a wording in it is theirs, so it's never an open point.
export function checkFacts(script, sources, own = '') {
  const readable = sources.filter((s) => s.text);
  const unread = sources.filter((s) => !s.text);
  const inSources = readable.map((s) => ({ name: s.name, page: s, figures: figuresOf(s) }));
  const inNotes = findFigures([...(script.notes ?? []), own].join('\n'));
  const figures = []; const warnings = []; const dates = new Set();

  const places = [{ where: 'title', text: script.title }, { where: 'thumbnail', text: script.thumbnail }, { where: 'description', text: script.description }];
  script.scenes.forEach((s, i) => {
    const where = `scene ${i + 1}`; const around = [s.heading, s.narration].filter(Boolean).join(' ');
    places.push(...[s.heading, [s.big, s.label].filter(Boolean).join(' '), ...s.items, ...visualClaims(s), ...sentences(s.narration)].map((text) => ({ where, text, around })));
  });
  for (const { where, text, around = script.description } of places) {
    if (!text) continue;
    for (const claim of findFigures(text)) {
      // Small bare counts ("3 steps") describe the video itself, not the world.
      if (claim.kind === 'number' && !claim.money && claim.step === 1 && claim.value <= 12) continue;
      const has = inSources.filter((s) => s.figures.some((f) => backs(f, claim))); const noted = inNotes.some((f) => backs(f, claim) || (own && f.kind === claim.kind && f.value === claim.value));
      // On the page isn't enough: the page has to use the figure for the same thing. The first page that does is named.
      let source = has[0]; let context = null; for (const s of has) { const c = contextOf(claim, { sentence: text, around, topic: script.title }, s.page, { findFigures, backs }); if (!context || (context.other && c && !c.other)) { context = c; source = s; } if (c && !c.other) break; }
      const status = source ? 'in source' : noted ? 'your note' : unread.length ? 'not checked' : 'not found';
      const day = status === 'in source' && isDay(claim, text); const loose = status === 'in source' && !noted && (day ? !daysIn(source.page.text).includes(day) : context?.loose);
      figures.push({ where, figure: claim.text, sentence: text, status, source: source?.name ?? null, ...(context ? { said: context.said } : {}), ...(loose ? { part: `${claim.text} is on the page, but maybe about something else` } : {}) }); if (day || isYear(claim)) dates.add(figures.at(-1));
      if (context?.other && !noted && !warnings.some((w) => w.sentence === text && w.figure === claim.text)) warnings.push({ where, sentence: text, figure: claim.text, why: `uses ${claim.text}, but the page seems to say it about something else: "${context.said.length > 170 ? `${context.said.slice(0, 167).replace(/\s+\S*$/, '')}...` : context.said}"` });
    }
    for (const [pattern, why] of VAGUE) if (pattern.test(text) && !pattern.test(own)) warnings.push({ where, sentence: text, why });
  }
  // A date is on nearly every page, so it can't back a line that says another figure too.
  for (const f of dates) { if (f.status !== 'in source') continue; const rest = figures.filter((g) => g !== f && !dates.has(g) && g.where === f.where && g.sentence === f.sentence); if (rest.length && rest.every((g) => g.part || !['in source', 'your note'].includes(g.status))) f.part = `${f.figure} is on the page, but the rest of this line isn't`; }
  const open = figures.filter((f) => f.status === 'not found' || f.status === 'not checked');
  return {
    figures, warnings, ...(own ? { own } : {}),
    unreadSources: unread.map(({ name, url, error }) => ({ name, url, error })),
    sourcesRead: readable.map(({ name, url }) => ({ name, url })),
    needsReview: open.length + warnings.length > 0,
    summary: !figures.length && !warnings.length ? 'No figures to check. Statements without numbers are not checked by this tool.'
      : `${figures.length - open.length} of ${figures.length} figures backed${partly(figures)}${warnings.length ? `, ${warnings.length} wording warning${warnings.length > 1 ? 's' : ''}` : ''}. Statements without numbers are not checked by this tool.`,
  };
}
