// What a request asks for, by plain rules. No AI and nothing leaves this PC. What the rules
// can't tell stays open, and the list on the page asks.
import { digits } from './spoken.js';
import { coinCode, COINS } from '../charts/prices.js';
import { parseValue } from '../charts/numbers.js';
import { isScratch } from './find.js';

export const KINDS = ['law', 'chart', 'clip', 'picture', 'number', 'page', 'words', 'own'];
const DAY = 86400000; const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']; const SHORT = 'jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec';
const MONTH = `(?:${MONTHS.join('|')}|${SHORT})`; const monthOf = (w) => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3)));
const STATES = 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming';
// The agencies people name out loud, and the site their page has to be on.
export const AGENCIES = { ftc: ['ftc.gov', 'Federal Trade Commission'], 'federal trade commission': ['ftc.gov', 'Federal Trade Commission'], fbi: ['fbi.gov', 'FBI'], ic3: ['ic3.gov', 'FBI Internet Crime Complaint Center'], sec: ['sec.gov', 'SEC'], cftc: ['cftc.gov', 'CFTC'], irs: ['irs.gov', 'IRS'], treasury: ['treasury.gov', 'US Treasury'], fincen: ['fincen.gov', 'FinCEN'], fdic: ['fdic.gov', 'FDIC'], cfpb: ['consumerfinance.gov', 'Consumer Financial Protection Bureau'], cisa: ['cisa.gov', 'CISA'], nist: ['nist.gov', 'NIST'], doj: ['justice.gov', 'US Department of Justice'], 'justice department': ['justice.gov', 'US Department of Justice'], 'department of justice': ['justice.gov', 'US Department of Justice'], 'federal reserve': ['federalreserve.gov', 'Federal Reserve Board'], 'secret service': ['secretservice.gov', 'US Secret Service'], fcc: ['fcc.gov', 'FCC'], occ: ['occ.gov', 'Office of the Comptroller of the Currency'], ofac: ['treasury.gov', 'US Treasury'], uspto: ['uspto.gov', 'US Patent and Trademark Office'], 'social security': ['ssa.gov', 'Social Security Administration'], medicare: ['medicare.gov', 'Medicare'], nasa: ['nasa.gov', 'NASA'] };

const plain = (t, numbers = digits) => numbers(String(t)).toLowerCase().replace(/[“”"]/g, '').replace(/[‘’]/g, '\'').replace(/\bu\.? ?s\.? ?c(?:\.|\b)|\bu\.?s\.? code\b|\bunited states code\b/g, 'usc').replace(/\b((?:[a-z]\.){2,5})(?=\W|$)/g, (x) => x.replace(/\./g, '')).replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[,;:!?]+/g, ' ').replace(/\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();

/* how it should show */
const FULL = /\b(?:full[- ]?screen|whole screen|fill the screen|cover (?:the )?(?:whole )?screen|over everything)\b/;
export function placeOf(text) {
  const t = plain(text); const side = sideOf(t); const s = /\bfor (?:about |like )?(\d{1,2}) seconds?\b/.exec(t); const seconds = s ? Math.min(60, Math.max(2, Number(s[1]))) : null;
  return { full: FULL.test(t), ...(side ? { side } : {}), ...(side || NEAR.test(t) ? { near: true } : {}), ...(seconds ? { seconds } : {}) };
}
// Left and right are the ones you see in the picture. "On the left side of me", "over the left side of
// my head", "to my left" and "on the left side of the wall" all say one. "Right here" and "right now" don't.
const NOT_A_SIDE = '(?! (?:here|now|there|after|before|away|next|above|below|under|beside|behind|in front|on|at|when|where|up|down|turn|wing|angle)\\b)'; const OF_WHAT = '(?:me|my|myself|us|our|the|this|that|face|head|shoulder|body|chair|desk|wall|screen|video|picture|frame|room|background|behind|side)';
const OF = `(?: (?:of|from|on|next to|behind|by) ${OF_WHAT}(?: ${OF_WHAT})*)*`; const PUT = '(?:on|to|at|in|over|by|near|beside|next to|above|towards?|along)';
const SIDES = new RegExp(`\\b${PUT} (?:the |my |our )?(?:far )?(?:(?:top|upper|bottom|lower) )?(left|right|top)${NOT_A_SIDE}(?:[- ]hand)?(?: (?:side|corner|half|part))?${OF}(?=\\W|$)`); const BARE_SIDE = new RegExp(`\\b(left|right)(?:[- ]hand)?(?: side)? of (?:me|my|us|the)\\b${OF}(?: (?:head|face|shoulder|body|chair|desk|wall|screen|video|picture))?`);
const ABOVE = /\b(?:above|over|on top of) (?:me|my (?:head|face))\b/; const NEAR = /\b(?:beside|next to|near|by|behind|in front of) (?:me|my (?:head|face|shoulder)|myself)\b|\b(?:up )?on (?:the|my|that|this) wall(?: (?:behind|beside|next to|near) me)?\b/;
const sideOf = (t) => (SIDES.exec(t) ?? BARE_SIDE.exec(t))?.[1] ?? (ABOVE.test(t) ? 'top' : null);
const LOOKS = [FULL, SIDES, BARE_SIDE, ABOVE, NEAR, /\b(?:and )?(?:make|put|keep) (?:it|that|this) (?=full|big|on|to|small)/, /\bfor (?:about |like )?\d{1,2} seconds?\b/, /\b(?:on|to|at|in) (?:the )?(?:(?:top|upper|bottom|lower) )?(?:left|right|top|corner|middle|side)(?: (?:side|corner))?(?: of (?:the )?(?:screen|video|picture))?\b/, /\b(?:right |up )?(?:here|on (?:the )?screen|on there|over here|in the video|at this (?:point|part|spot))\b/, /\b(?:please|thanks|thank you|okay|real quick|for me|as well|real big|right now)\b/, / (?:and )?then (?:on )?(?:the |my )?(?:wall|left|right)$/];
const bare = (t) => { let s = t; for (const r of LOOKS) s = s.replace(new RegExp(r.source, 'g'), ' '); return s.replace(/\s+/g, ' ').replace(/^(?:can|could|will|would) you /, '').replace(/^(?:please|just|now|uh|um|and|ok|so|well|go ahead and|i want|i need|we need|i won) /g, '').replace(/(?: and| then| on| of| with| the)+$/, '').trim(); };

/* laws */
export function lawOf(text) {
  const t = plain(text); let m;
  if ((m = /\b(?:title )?(\d{1,2}) ?usc ?(?:section |sections |sec |§+ ?)?(\d{1,5}[a-z]{0,2}(?:-\d{1,3}[a-z]?)?)((?: ?\([0-9a-z]{1,4}\))*)/.exec(t))) return { place: 'us', title: Number(m[1]), section: m[2], ...(m[3] ? { part: m[3].replace(/ /g, '') } : {}) };
  if ((m = /\btitle (\d{1,2})\b.{0,25}?(?:section|sec|§) ?(\d{1,5}[a-z]{0,2}(?:-\d{1,3}[a-z]?)?)((?: ?\([0-9a-z]{1,4}\))*)/.exec(t)) || (m = /\bsection (\d{1,5}[a-z]{0,2})() of title (\d{1,2})\b/.exec(t))) return m[3] && /^\d/.test(m[3]) ? { place: 'us', title: Number(m[3]), section: m[1] } : { place: 'us', title: Number(m[1]), section: m[2], ...(m[3] ? { part: m[3].replace(/ /g, '') } : {}) };
  // "8 17.568" is how a listener writes "eight seventeen point five six eight".
  const joined = t.replace(/\b(\d{1,2}) (\d{2,3}\.\d+)/g, '$1$2').replace(/\b(\d{2,4}) ?(?:point|dot) ?(\d+)/g, '$1.$2');
  if ((m = /\b(\d{1,4}\.\d{2,6})\b((?: ?\([0-9a-z]{1,4}\))*)/.exec(joined)) && /\b(?:florida|fla|statutes?|fs)\b/.test(joined)) { const other = new RegExp(`\\b(${STATES})\\b`).exec(joined)?.[1]; if (!other || other === 'florida') return { place: 'fl', section: m[1], ...(m[2] ? { part: m[2].replace(/ /g, '') } : {}) }; }
  return null;
}
const LAWLIKE = /\b(?:laws?|statutes?|penal code|criminal code|legal code|legislation|usc|act says|acts? on)\b/; // "the law on that"
const STATE_SAYS = new RegExp(`\\bwhat (?:the state of )?(?:${STATES}) says? (?:about|on)\\b`); // "what Florida says about identity theft"
const stateIn = (t) => new RegExp(`\\b(${STATES})\\b`).exec(t)?.[1] ?? null;

/* charts and dates */
const utc = (y, m, d) => { const at = Date.UTC(y, m, d); const b = new Date(at); return b.getUTCMonth() === m && b.getUTCDate() === d ? at : null; };
const cut = (now) => Math.floor(now / DAY) * DAY;
// Answers { day }, { from, to } or { days }, or { wrong } with the reason. A date without a year is the last one that has been.
export function datesOf(text, now = Date.now()) {
  const t = plain(text).replace(/(\d)(?:st|nd|rd|th)\b/g, '$1'); const today = cut(now); const Y = new Date(now).getUTCFullYear(); let m;
  const past = (month, d, year) => { if (year) return utc(year, month, d); const at = utc(Y, month, d); return at !== null && at <= today ? at : utc(Y - 1, month, d); };
  const end = (y, month) => Date.UTC(y, month + 1, 0);
  const days = [...t.matchAll(new RegExp(`\\b(${MONTH}) (\\d{1,2})(?!\\d)(?: (?:in |of )?(20\\d\\d|\\d\\d(?!\\d)))?\\b`, 'g'))].filter((x) => Number(x[2]) >= 1 && Number(x[2]) <= 31).map((x) => ({ month: monthOf(x[1]), d: Number(x[2]), year: x[3] ? Number(x[3]) + (x[3].length === 2 ? 2000 : 0) : null, text: x[0] }));
  for (const x of t.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d|\d\d)\b/g)) days.push({ month: Number(x[1]) - 1, d: Number(x[2]), year: Number(x[3]) + (x[3].length === 2 ? 2000 : 0), text: x[0] }); for (const x of t.matchAll(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g)) days.push({ month: Number(x[2]) - 1, d: Number(x[3]), year: Number(x[1]), text: x[0] });
  const loneYear = /\b(20[0-3]\d)\b/.exec(t)?.[1]; // "btc on 2023 in dec 15th": the year stands somewhere else
  if (days.length) {
    const lone = loneYear && days.every((x) => !x.year) ? Number(loneYear) : null; const at = days.map((x) => past(x.month, x.d, x.year ?? lone ?? (days.length > 1 ? days.at(-1).year : null))); if (at.some((x) => x === null)) return { wrong: `${days[at.indexOf(null)].text.replace(/^./, (c) => c.toUpperCase())} isn't a real date` }; if (at.some((x) => x > today)) return { wrong: 'That day hasn\'t happened yet' };
    if (at.length > 1 && at[0] !== at[1]) { const [a, b] = [Math.min(at[0], at[1]), Math.max(at[0], at[1])]; return { from: a, to: b }; } return { day: at[0] };
  }
  if ((m = /\b(?:last|past|previous) (\d{1,4}) (day|week|month|year)s?\b/.exec(t))) return { days: Number(m[1]) * { day: 1, week: 7, month: 30, year: 365 }[m[2]] };
  if ((m = /\b(\d{1,4})[- ]days?\b/.exec(t))) return { days: Number(m[1]) }; if ((m = /\b(?:last|past|this) (week|month|year)\b/.exec(t))) { if (m[0].startsWith('last') && m[1] === 'year' && !/\bthe last year\b/.test(t)) return { from: Date.UTC(Y - 1, 0, 1), to: end(Y - 1, 11) }; if (m[0].startsWith('this') && m[1] === 'year') return { from: Date.UTC(Y, 0, 1), to: today }; return { days: { week: 7, month: 30, year: 365 }[m[1]] }; }
  const months = [...t.matchAll(new RegExp(`\\b(${MONTH})\\b(?: (?:of |in )?(20\\d\\d))?`, 'g'))].filter((x) => x[1] !== 'may' || /\b(?:in|from|to|until|of|since) may\b|\bmay (?:of )?20\d\d/.test(t)).map((x) => ({ month: monthOf(x[1]), year: x[2] ? Number(x[2]) : null }));
  if (months.length) {
    const last = months.at(-1); const year = last.year ?? (loneYear ? Number(loneYear) : Date.UTC(Y, last.month, 1) <= today ? Y : Y - 1); const first = months[0]; const y0 = first.year ?? (first.month > last.month ? year - 1 : year); const from = Date.UTC(y0, first.month, 1); if (from > today) return { wrong: 'That month hasn\'t happened yet' };
    return { from, to: Math.min(today, /\bsince\b/.test(t) && months.length === 1 ? today : end(year, last.month)) };
  }
  if (loneYear) { const y = Number(loneYear); if (y > Y) return { wrong: 'That year hasn\'t happened yet' }; return { from: Date.UTC(y, 0, 1), to: Math.min(today, /\bsince\b/.test(t) ? today : end(y, 11)) }; }
  return { days: 90 };
}
const coinsIn = (t) => { const out = []; for (const w of t.split(' ')) { const c = w === 'link' || w === 'dot' ? null : coinCode(w.replace(/'s$/, '')); if (c && !out.includes(c)) out.push(c); } for (const [k, name] of Object.entries(COINS)) if (!out.includes(k) && new RegExp(`\\b${name.toLowerCase()}\\b`).test(t) && !['link', 'dot'].includes(k)) out.push(k); if (/\bchainlink\b/.test(t) && !out.includes('link')) out.push('link'); if (/\bpolkadot\b/.test(t) && !out.includes('dot')) out.push('dot'); return out.slice(0, 3); };
const CHART = /\b(?:charts?|graphs?|prices?|candles?|candlesticks?|daily)\b/;

// "show XRP over the last year": a coin and a time and nothing else is a chart too. A coin alone isn't.
const TIMED = new RegExp(`\\b(?:${MONTH})\\b|\\b20\\d\\d\\b|\\d/\\d|\\b(?:last|past|previous|this) (?:\\d+ )?(?:day|week|month|year)`); const NOISE = new RegExp(`\\b(?:${MONTH}|show|give|get|put|pull|bring|throw|add|insert|find|me|us|up|here|please|the|a|on|in|of|for|from|to|at|over|since|until|through|between|during|around|and|vs|versus|against|back|last|past|previous|this|day|week|month|year|days|weeks|months|years|how|did|was|doing|moved|went|it)\\b|\\d+(?:st|nd|rd|th)?\\b|[-/']`, 'g');
const justCoins = (t) => TIMED.test(t) && !t.replace(NOISE, ' ').split(' ').some((w) => w && !coinsIn(w).length);

/* numbers */
export function numberOf(text) {
  const t = plain(text).replace(/\$ (?=\d)/g, '$'); const m = /(\$)?(\d+(?:\.\d+)?|\.\d+)(?: ?(thousand|million|billion|trillion|k|m|b)\b)?(?: ?(%|percent|dollars?|bucks|cents))?/.exec(t); if (!m) return null;
  const money = m[1] || /^(?:dollar|buck)/.test(m[4] ?? ''); const percent = /^(?:%|percent)/.test(m[4] ?? ''); const n = Number(m[2]); const word = { k: 'thousand', m: 'million', b: 'billion' }[m[3]] ?? m[3]; const shown = `${money ? '$' : ''}${m[2].includes('.') ? m[2].replace(/^\./, '0.') : n.toLocaleString('en-US')}${word ? ` ${word}` : ''}${percent ? '%' : m[4]?.startsWith('cent') ? ' cents' : ''}`;
  return parseValue(shown) ? { big: shown, rest: `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim() } : null;
}

const caps = (t) => t.replace(/^./, (c) => c.toUpperCase());
// text: the request without the "hey AI". Gives { kind, ..., full, side, seconds }. kind null: it couldn't tell.
// open: what is missing, in words for the list.
// typed: somebody typed it in a box that asks for a thing to show, so "rotary phone" is a clip. What
// is heard in a recording needs a word like "show", or half of what you say would become a request.
export function understand(text, { now = Date.now(), typed = false } = {}) {
  const t = plain(text); const how = placeOf(text); const b = bare(t); const heard = bare(plain(text, (x) => x)); if (isScratch(b) || isScratch(t)) return { kind: 'scratch' }; let m;
  // Words to put up come first: they can hold anything, also a number or the word law.
  const said = /\b(?:the )?(?:words?|sentence|phrase)\b[:,]? ?(?:that says?|saying|which says?)?[:,]? (.+)$/i.exec(strip(text)) ?? /\b(?:text|message|caption|title|banner|sign|card)\b (?:that says?|saying|which says?|that reads)[:,]? (.+)$/i.exec(strip(text)) ?? /^(?:please )?(?:write|type|spell)(?: out)? (.+)$/i.exec(strip(text)); if (said && !/^(?:on|about|from)\b/i.test(said[1])) { const words = tidyWords(said[1]); if (words) return { kind: 'words', words, ...how }; }
  const law = lawOf(text); if (law) return { kind: 'law', law, ...how };
  const coins = coinsIn(t); if (coins.length && (CHART.test(t) || justCoins(b))) { const when = datesOf(text, now); if (when.wrong) return { kind: 'chart', coins, open: `${when.wrong}. Type the date again.`, ...how }; return { kind: 'chart', coins, when, ...how }; }
  if ((LAWLIKE.test(t) || STATE_SAYS.test(t)) && !/\b(?:law ?(?:firm|school|office|books?)|lawyers?|lawn)\b/.test(t)) { const state = stateIn(t); const about = b.replace(/^(?:find|get|pull up|put up|show(?: me)?|post|give me|look up|bring up|grab|add|put|open|quote|insert) /, '').replace(/\b(?:the|a|an|that|this|it|and|what|law|laws|statute|statutes|statue|statues|code|post|show|put|find|state|federal|here|up|says?|exact|line|zoom|in|on|for|about|of|which|against|to|quote)\b/g, ' ').replace(new RegExp(`\\b(?:${STATES})\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim(); return { kind: 'law', law: null, about, ...(state ? { state } : {}), ...how }; }
  const agency = Object.keys(AGENCIES).sort((x, y) => y.length - x.length).find((k) => new RegExp(`\\b${k}\\b`).test(t)); const web = /\b((?:[a-z0-9-]+\.)+(?:gov|com|org|net|edu|mil|io)(?:\/\S*)?)/i.exec(text)?.[1];
  if (web || (agency && /\b(?:page|site|website|report|warning|article|alert|quote|says?|press release|notice|advice)\b/.test(t))) { const about = b.replace(new RegExp(`\\b(?:${agency ?? 'zzz'}|pull up|bring up|show(?: me)?|open|find|get|put up|the|a|page|site|website|report|warning|article|alert|and|quote|it|from|on|about|for|says?|what|zoom in|line|press release|notice)\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim(); return { kind: 'page', ...(web ? { url: `https://${web.replace(/^https?:\/\//i, '')}` } : { site: AGENCIES[agency][0], name: AGENCIES[agency][1] }), about: web ? about.replace(web.toLowerCase(), '').trim() : about, ...how }; }
  if ((m = /\b(?:my|our) (?:own )?(?:(video|clip|footage|recording|picture|photo|image|pic|screenshot|file)s?)(?: (?:of|with|from|called|named) (?:the |a |my )?(.+))?/.exec(b)) || (m = /\b(?:my|our) own ()(.+)/.exec(b))) return { kind: 'own', about: (m[2] ?? '').trim(), ...(m[1] ? { type: /^(?:pic|photo|image|screen)/.test(m[1]) ? 'picture' : m[1] === 'file' ? null : 'video' } : {}), ...how };
  const n = numberOf(b); const only = n && n.rest.replace(/\b(?:show|put|give|get|display|flash|pop|throw|add|insert|make|write|up|me|the|a|number|figure|amount|big|huge|large|in|on|letters?|real|really|please|and|it|that|moving|graphic|text|please|us|there)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (n && (!only || /\b(?:number|figure|amount)\b/.test(b) || (/\bbig\b/.test(t) && only.split(' ').length < 6) || /^(?:for|as|lost|stolen|in|of)\b/.test(only))) { const label = only.replace(/^(?:for|as|of|with) /, ''); return { kind: 'number', big: n.big, label: label.length > 2 ? caps(label) : '', ...how }; }
  if ((m = /\b(?:pictures?|photos?|images?|pics?|stills?)(?: (?:of|with|showing))? (.+)$/.exec(heard)) || (m = /^(?:\S+ ){0,3}?(.+?) (?:picture|photo|image|pic)$/.exec(heard))) return { kind: 'picture', about: subject(m[1]), ...thing(subject(m[1]), how), ...how };
  if ((m = /\b(?:clips?|videos?|footage|b ?roll|shots?|scenes?)(?: (?:of|with|showing))? (.+)$/.exec(heard)) || (m = /^(?:show(?: me| us| them)?|play|put(?: up| in)?|add|insert|get(?: me)?|find(?: me)?|give me|pull up|throw(?: in| up)?|bring up|display|pop up|flash|drop in|use|overlay|grab|look up|cut to|post) (.+)$/.exec(heard))) { const about = subject(m[1]); if (about && !/^(?:it|that|this|something|one|them|him|her|stuff|things?)$/.test(about)) return { kind: 'clip', about, ...(MOVES.test(heard) ? {} : thing(about, how)), ...how }; }
  if (typed || how.near) { const about = subject(heard); if (/\p{L}{3}/u.test(about) && about.split(' ').length <= 9 && !/^(?:it|that|this|something|one|them|him|her|stuff|things?|yes|no|nothing|none|okay|undo|help|test|what|why|how|please)$/.test(about)) return { kind: 'clip', about, ...(MOVES.test(heard) ? {} : thing(about, how)), ...how }; }
  return { kind: null, open: 'I couldn\'t tell what to add. Name a thing to show, like "rotary phone".', ...how };
}
// One thing you can hold or hang on a wall, like a clock or a poster. It is cut out and put beside
// your head. A place, a person or something that happens stays a clip in a box.
const OBJECTS = new Set('clock watch alarm phone telephone smartphone iphone laptop computer keyboard mouse monitor tv television radio camera microphone mic headphones headset speaker poster sign signpost logo badge sticker flag banner frame painting map calendar book notebook newspaper letter envelope mailbox package box bag backpack suitcase wallet purse key keys lock padlock safe vault shield hammer wrench screwdriver drill saw axe tool toolbox tape nail screw bolt knife fork spoon plate cup mug glass bottle can pan pot kettle toaster oven microwave fridge refrigerator blender lamp lantern flashlight candle bulb lightbulb battery charger plug outlet fuse switch cable router antenna coin coins bitcoin bill cash money dollar card chair couch sofa table desk bed door window ladder bucket broom mop brush shovel rake hose tire wheel engine car truck van bus motorcycle bike bicycle helmet boat plane airplane rocket drone robot hat cap shirt shoe shoes boot boots glove gloves glasses sunglasses ring crown trophy medal ball football basketball baseball guitar piano drum violin gift present balloon cake pizza burger hamburger sandwich taco donut cookie apple banana orange lemon tomato carrot egg cheese bread coffee beer wine gun pistol compass globe skull heart star arrow question exclamation cat dog puppy kitten horse cow pig chicken bird eagle fish shark snake spider tree flower rose cactus pumpkin rock diamond umbrella scissors pen pencil ruler magnet syringe pill pills thermometer scale stopwatch timer hourglass dice puzzle teddy doll toy'.split(' '));
const MOVES = /\b(?:clips?|videos?|footage|b ?roll|shots?|scenes?)\b/; const PLACE = /\b(?:city|town|street|road|beach|ocean|sea|sky|mountains?|forest|desert|river|lake|valley|sunset|sunrise|storm|rain|traffic|crowd|people|person|man|men|woman|women|guy|kids?|family|office|store|bank|station|highway|farm|field|space|galaxy|earthquake|fire|explosion|smoke|fog|lightning|protest|court|school|hospital|airport|skyline|landscape|background)$/;
function thing(about, how) { const w = about.split(' '); if (how.full || w.length > 4 || PLACE.test(about) || w.some((x) => /^(?:of|on|in|at|with|and|from|to|for|under|over|by|being|while|who|that)$/.test(x) || (/.{3,}ing$/.test(x) && !/^(?:ceiling|wedding|parking|warning|clothing|painting|lightning|earring|fishing|boxing|bowling|string|spring|king|wing|ring|sewing|washing|cooking|building|swing|charging|running)$/.test(x)))) return {}; return how.near || OBJECTS.has(w.at(-1)) ? { thing: true } : {}; }
function subject(t) { return t.replace(/^(?:a|an|the|some|me|us|up|of|like|one of those|someone's|somebody's)\s+/g, '').replace(/^(?:a|an|the|some)\s+/, '').replace(/\s+(?:in|up|there|now)$/, '').trim().slice(0, 80); }
// The words as they were said, with their capitals, minus where they should go.
function strip(text) { let s = digitsKept(text); for (const r of LOOKS) s = s.replace(new RegExp(r.source, 'gi'), ' '); return s.replace(/\s+/g, ' ').trim(); }
const digitsKept = (t) => String(t).replace(/\s+/g, ' ');
function tidyWords(t) { const w = t.replace(/^["“'‘:,\s]+|["”'’.,\s]+$/g, '').replace(/\s+(?:in big letters|big|in red|up)$/i, '').trim(); return w.length >= 2 ? caps(w).slice(0, 90) : ''; }

// One line that says what will be added, for the list.
const day = (at) => new Date(at).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
export const citeOf = (law) => (law.place === 'us' ? `${law.title} U.S.C. ${law.section}${law.part ?? ''}` : `Florida Statutes ${law.section}${law.part ?? ''}`);
export function sayAsk(a) {
  switch (a.kind) {
    case 'law': return a.law ? `The law: ${citeOf(a.law)}` : `The law${a.about ? ` on ${a.about}` : ' on that'}${a.state ? `, ${a.state.replace(/\b\w/g, (c) => c.toUpperCase())}` : ''}`;
    case 'chart': return `${a.coins.map((c) => COINS[c]).join(', ')} price${a.when?.day ? ` around ${day(a.when.day)}` : a.when?.from ? `, ${day(a.when.from)} to ${day(a.when.to)}` : a.when?.days ? `, the last ${a.when.days} days` : ''}`;
    case 'clip': return `A clip: ${a.about}`; case 'picture': return `A picture: ${a.about}`; case 'number': return `The number ${a.big}${a.label ? `, ${a.label}` : ''}`; case 'words': return `The words "${a.words}"`; case 'page': return a.url ? `The page ${a.url.replace(/^https?:\/\//, '').slice(0, 60)}` : `The ${a.name} page${a.about ? ` on ${a.about}` : ''}`; case 'own': return `Your own ${a.type ?? 'file'}${a.about ? `: ${a.about}` : ''}`; default: return 'Not clear yet';
  }
}
