// What makes a spoken line a strong or a weak start. Plain word rules, shared by the Shorts
// cutter and the boring check. They look at wording only and know nothing about viewers.
const BACK = /^["“']?(?:and|but|or|then|next|also|plus|because|instead|neither|nor|either|which|that's|that|it|it's|its|they|they're|their|them|he|she|his|her|those|these|this|such|after that|even then|again|same|the (?:other|second|third|fourth|fifth|last|next|same))\b/i;
const EARLY = /^(?:["“']?[\w']+[ ,]+){0,4}(?:that|those|these|this|he|she|him|her)\b|^(?:["“']?[\w']+[ ,]+){0,7}(?:it|they|them)\b|^the first\b/i;
export const META = /\b(?:in (?:this|today's) video|this (?:whole )?video|on (?:the|your) screen|as I said|like I said|as (?:we|I) mentioned|earlier|later in|the last (?:part|scene)|in the next|coming up)\b/i;
export const GREETING = /^(?:hey|hi|hello|what's up|welcome|good (?:morning|evening))\b|\bwelcome (?:back|to)\b|\b(?:in|on) (?:this|today's) (?:video|episode)\b|\btoday (?:we|I)(?:'re|'m| are| am|'ll| will)\b|\bmy name is\b|\bbefore we (?:start|begin|get)\b|\blet's (?:dive|get) (?:in|into|started)\b/i;
export const FILLER = /\b(?:it's important to (?:note|remember|understand)|it goes without saying|at the end of the day|needless to say|without further ado|when it comes to|as you (?:may|might|probably) know|the fact of the matter|in today's (?:world|digital age)|basically|essentially)\b/i;
const STAKES = /\b(?:never|don't|stop|fake|scam\w*|steal\w*|stole|lost|lose|losing|gone|mistake\w*|wrong|secret|warning|danger\w*|trap\w*|hack\w*|rob\w*|free|worst|only)\b/i;
const FIGURE = /[$€£]\s?\d|\d[\d,.]*\s?%|\b(?!(?:19|20)\d\d\b)\d[\d,.]*\b/; // a year alone is no hook
const YOU = /\b(?:you|your|you're|yours|you'd|you'll)\b/i;

export const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;
export const leansBack = (text) => (BACK.test(text) ? 2 : /^(?:so|now)\b/i.test(text) || EARLY.test(text) ? 1 : 0); // 2: it needs the line before it

// What the line has going for it, in words a person can read, and how much it counts.
export function hookOf(text) {
  const n = wordCount(text); const good = []; let score = 0; const add = (points, why) => { score += points; good.push(why); };
  if (/\?["”']?$/.test(text)) add(3, 'a question'); if (FIGURE.test(text)) add(2, 'a number'); if (YOU.test(text)) add(2, 'talks to the viewer'); if (STAKES.test(text)) add(1.5, 'says what is at stake'); if (/^(?:if|when) (?:you|your|the|a|an|some\w+)\b/i.test(text)) add(2, 'a situation people know'); if (n <= 12) add(1, 'short');
  if (n > 22) score -= 2; if (META.test(text) || GREETING.test(text)) score -= 3; return { score: score - [0, 1, 4.5][leansBack(text)], good };
}

const LITTLE = new Set('a an the and or but so if then than that this these those it its they them their he she his her him you your we our us i me my mine is are was were be been being do does did done have has had having will would can could should may might must to of in on at by for from with without about into over after before under up down out off as not no nor only just also too very more most much many some any all each every other another one two three when where what which who whom whose how why there here now again still even ever never because while until get gets got go goes going gone make makes made take takes took say says said tell tells told put use want need know think like back way thing things people someone somebody anyone anybody everyone them don\'t doesn\'t didn\'t can\'t won\'t isn\'t aren\'t it\'s that\'s they\'re you\'re you\'ve i\'m let\'s there\'s here\'s'.split(' '));
export const stem = (w) => w.replace(/'s$/, '').replace(/(?<=\w{4})(?:ing|ed|es|s)$/, '');
export const tellingWords = (text) => (text.toLowerCase().replace(/’/g, '\'').match(/[a-z][a-z']+/g) ?? []).filter((w) => w.length > 2 && !LITTLE.has(w));
