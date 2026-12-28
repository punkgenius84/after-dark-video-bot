// Writes a line out the way it is said: "$6.9 billion" becomes "six point nine billion dollars".
// Every voice gets this. Left alone they say "dollar six point nine billion", "deck
// twenty eight" for Dec 28 and "three dash five days", and a copied voice can say another number.
//
// sayWords gives one piece of speech for each word on screen, in the same order, so a caption
// can keep "$6.9" and "billion" and still light up on time. Only for the ear, never for the screen.
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
const CURRENCY = { $: ['dollar', 'dollars', 'cent', 'cents'], '€': ['euro', 'euros', 'cent', 'cents'], '£': ['pound', 'pounds', 'penny', 'pence'], '¥': ['yen', 'yen', 'sen', 'sen'] };
const SHORT = { k: 'thousand', K: 'thousand', m: 'million', M: 'million', mm: 'million', MM: 'million', mn: 'million', b: 'billion', B: 'billion', bn: 'billion', Bn: 'billion', t: 'trillion', T: 'trillion', tn: 'trillion' };

export function whole(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${whole(n % 100)}` : ''}`;
  for (const [size, name] of SCALES) if (n >= size) return `${whole(Math.floor(n / size))} ${name}${n % size ? ` ${whole(n % size)}` : ''}`;
  return String(n);
}
const digits = (t) => [...t].map((c) => ONES[c]).join(' ');
const pairs = (n) => { const a = Math.floor(n / 100); const b = n % 100; return `${whole(a)} ${b === 0 ? 'hundred' : b < 10 ? `oh ${ONES[b]}` : whole(b)}`; };
const year = (n) => (n >= 2000 && n < 2010 ? `two thousand${n % 100 ? ` ${ONES[n % 100]}` : ''}` : pairs(n));
const many = (w) => (w.endsWith('y') ? `${w.slice(0, -1)}ies` : w.endsWith('x') ? `${w}es` : `${w}s`);
const ordinal = (n) => { const w = whole(n).split(' '); const last = w.pop(); const odd = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }; w.push(odd[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`)); return w.join(' '); };
function amount(text) {
  const [i, d] = text.replace(/,/g, '').split('.'); const n = i === '' ? '' : i.length > 15 || /^0\d/.test(i) ? digits(i) : whole(Number(i));
  return (n + (d ? ` point ${digits(d)}` : '')).trim();
}
// Law sections, form numbers and the like: 1343 is "thirteen forty three", 330.5 "three thirty point five".
function cite(text) { const [i, d] = text.split('.'); const n = Number(i); const said = i.length === 4 && n % 1000 && i[0] !== '0' ? pairs(n) : i.length === 3 && n % 100 && i[0] !== '0' ? pairs(n) : amount(i); return said + (d ? ` point ${digits(d)}` : ''); }

const N = '(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)'; const re = (s, f = '') => new RegExp(`^${s}$`, f);
const SCALE = /^(?:hundred|thousand|million|billion|trillion)$/i;
const MONEY = re(`(?:US|CA|AU|C|A)?([$€£¥])(${N})(k|K|m|M|mm|MM|mn|b|B|bn|Bn|t|T|tn)?(\\+)?(?:/([a-z]+))?`); const PLAIN = re(`(${N})(\\+)?`); const TIME = /^(\d{1,2})[:.](\d{2})$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (t) => { const m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?$/.exec(t ?? ''); return m ? MONTHS.find((x) => x.startsWith(m[1].slice(0, 3))) : MONTHS.includes(t) ? t : null; };
const PER = { yr: 'year', mo: 'month', wk: 'week', hr: 'hour', h: 'hour', min: 'minute', s: 'second', sec: 'second', lb: 'pound', mi: 'mile', gal: 'gallon', sq: 'square' };
const UNITS = { lb: 'pound', lbs: 'pound', oz: 'ounce', kg: 'kilogram', km: 'kilometer', cm: 'centimeter', mm: 'millimeter', ft: 'foot', yd: 'yard', mi: 'mile', mph: 'mile an hour', hr: 'hour', hrs: 'hour', min: 'minute', mins: 'minute', sec: 'second', secs: 'second', yr: 'year', yrs: 'year', KB: 'kilobyte', MB: 'megabyte', GB: 'gigabyte', TB: 'terabyte', Mbps: 'megabit a second', Gbps: 'gigabit a second', GHz: 'gigahertz', MHz: 'megahertz', kWh: 'kilowatt hour', '°': 'degree', '°F': 'degree', '°C': 'degree' };
const units = (u, one) => { const w = UNITS[u]; if (one || /hertz$/.test(w)) return w; if (w === 'foot') return 'feet'; const [a, ...rest] = w.split(' '); return rest[0] === 'hour' ? `${a} hours` : [`${a}s`, ...rest].join(' '); };
const FRACTIONS = { '1/2': 'one half', '1/3': 'one third', '2/3': 'two thirds', '1/4': 'one quarter', '3/4': 'three quarters', '1/5': 'one fifth', '2/5': 'two fifths', '3/5': 'three fifths', '4/5': 'four fifths', '1/6': 'one sixth', '1/8': 'one eighth', '1/10': 'one tenth', '½': 'one half', '⅓': 'one third', '⅔': 'two thirds', '¼': 'one quarter', '¾': 'three quarters' };
const SIGNS = { '&': 'and', '+': 'plus', '=': 'equals', '@': 'at', '%': 'percent', '×': 'times', '§': 'section', '§§': 'sections', '~': 'about', '≈': 'about', '<': 'less than', '>': 'more than', '≤': 'at most', '≥': 'at least' };
const ABBR = { 'vs.': 'versus', vs: 'versus', 'w/': 'with', 'w/o': 'without', 'e.g.': 'for example', 'i.e.': 'that is', 'approx.': 'about', 'Inc.': 'Incorporated', 'Ltd.': 'Limited', 'Jr.': 'Junior', 'Sr.': 'Senior' };
const TITLES = { 'St.': 'Saint', 'Gov.': 'Governor', 'Sen.': 'Senator', 'Rep.': 'Representative', 'Lt.': 'Lieutenant', 'Sgt.': 'Sergeant' }; // only in front of a name

// Capitals. Some short forms are words (NASA, SIM), some are letters (FBI, XRP), and some are
// only shouting (STOP, NEVER). Two and three letters are letters unless they're listed here.
const AS_WORDS = { OK: 'okay', CISA: 'sissa', JPEG: 'jay peg', HIPAA: 'hippa', FICO: 'fyko', SOFR: 'sofer', DDOS: 'dee doss', HVAC: 'H vack', FINRA: 'finra', HODL: 'hoddle', BRICS: 'bricks' };
const WORDS = new Set('SIM PIN RAM ROM BIP DAO GIF ICE SOL NO YES IT AND THE NOT YOU ALL NEW NOW SO DO GO IF IN IS MY ME WE HE BE BY OF ON OR TO UP AT AS AN ONE TWO TEN WHO WHY HOW HER HIM HIS OUR OUT OFF GET PUT SAY ASK SEE LET RUN BUY PAY BAD BIG ANY CAN HAS HAD ARE WAS BUT FOR END TOP BOT APP USE OWN SHE TOO TRY ACT FIX OLD RED HOT DAY WAY DIE WIN WON LIE LIES KID KIDS MOM DAD CAR JOB MAN MEN GOT DID ITS LAW TAX CUT HIT BOX BUG KEY KEYS YET FEW FAR DUE LOG TIP TIPS AID AIDS AGE ZIP BET CALL MAY'.split(' '));
const LETTERS = new Set('FDIC AARP ACLU ASAP NCUA USDC USDT USPS NAACP HTTP HTTPS IBEW ETFS NFTS IDFA NYSE EURC USAA AICPA'.split(' '));
const ONSET = '(?:[bcdfghjklmnpqrstvwyz]|bl|br|ch|cl|cr|dr|fl|fr|gl|gr|kn|ph|pl|pr|qu|sc|sch|scr|sh|sk|sl|sm|sn|sp|spl|spr|st|str|sw|th|tr|tw|wh|wr|thr|shr)'; const CODA = '(?:[bcdfghklmnpqrstvwxyz]|bb|ck|cks|ct|cts|dd|ff|ft|gg|ght|ld|lf|lk|ll|lls|lm|lp|lt|mb|mm|mp|nc|nd|nds|ng|ngs|nk|nn|nt|nts|pp|ps|pt|rb|rc|rd|rds|rf|rg|rk|rl|rm|rn|rp|rr|rs|rst|rt|rth|rv|sh|sk|sp|ss|st|tch|th|ts|tt|wn|ws|xt|ch|zz|bs|ds|gs|ks|ms|ns|cs|dth|fth|xth|lth|lth|nth|nths|lv|lve|rld|rlds|rks|rms|rps|rts|nks|lps|lts|sks|sts|sps|lms|lds|cts|fts|mps|rbs|rds|nst|nce|dge|ngth|bt|gn|mn|ls|ils|rns|rch|lb|lbs|lks|pth|pths|nch|gh|gns|wns|ggs|ffs|lch|rks|pts|xts|ths)';
const WORDLIKE = new RegExp(`^${ONSET}?[aeiouy]+(?:${CODA}?${ONSET}?[aeiouy]+)*(?:${CODA})?(?<!^[aeiouy]+)$`);
function capitals(c, letters) {
  const many = /^[A-Z]{2,}s$/.test(c); const w = many ? c.slice(0, -1) : c;
  if (Object.hasOwn(AS_WORDS, w)) return AS_WORDS[w] + (many ? 's' : '');
  if (WORDS.has(w)) return c.toLowerCase();
  if (LETTERS.has(w) || w.length < 4 || (w.length < 6 && !WORDLIKE.test(w.toLowerCase()))) return letters(w, many);
  return w.length < 6 ? c.toLowerCase() : c;
}
// AI stays whole: at the start of a line the voice copier drops the first letter of "A I".
export const spaced = (w, many) => (w === 'AI' ? w : [...w].join(' ')) + (many ? '\'s' : '');

const LOW = new Set('ftc fbi fcc sec irs fdic cfpb occ nsa cia usps nydfs xrpl ibm bbc cnn npr'.split(' ')); const ENDS = 'gov|com|org|net|io|edu|info|app|dev|us|co|uk|tv';
const SITE = new RegExp(`^(?:https?://)?(?:www\\.)?((?:[\\w-]+\\.)+(?:${ENDS}))((?:/[^\\s]*)?)$`, 'i');
const part = (p, o) => (LOW.has(p.toLowerCase()) ? o.letters(p.toUpperCase()) : /^ic3$/i.test(p) ? `${o.letters('IC')} three` : p.replace(/\d+/g, (d) => ` ${d.length > 4 ? digits(d) : cite(d)} `).replace(/[-_]/g, ' ').trim());

// "a $5 million scam" is dollar, "lost $5 million" is dollars.
const LEADS = /^(?:a|an|the|this|that|his|her|their|its|our|my|your|another|each|every|one|no|any|single|whole|first|second|nearly|almost|roughly|about|around|over|reported|alleged|new|extra)$/i;
const DETERMINER = /^(?:a|an|the|this|that|his|her|their|its|our|my|your|another|each|every|one|no|any)$/i;
const NOT_NOUN = /^(?:in|of|from|to|for|by|at|on|with|and|or|but|nor|is|are|was|were|be|been|that|which|who|they|he|she|we|you|i|it|there|last|this|these|those|next|each|every|per|a|an|the|their|his|her|my|your|our|its|worth|more|less|than|gone|went|goes|go|will|would|can|could|should|may|might|must|has|have|had|came|comes|since|over|under|before|after|during|when|while|as|if|so|because|into|out|back|away|up|down|off|today|yesterday|tomorrow|now|then|just|only|not|never|again|alone|through|via|across|between|within|without|plus|ago|do|does|did|all|both|here|right|straight|too|also|even|still|went|sits|sat|left|stolen|taken|lost|sent|made|paid|[a-z]+(?:ed|ly|ing))$/i;
const THINGS = /^(?:bills?|gift|cards?|checks?|fines?|fees?|notes?|coins?|payments?|deposits?|ransoms?|loans?|prizes?|coupons?|limits?|caps?|bonus(?:es)?|refunds?|transfers?|scams?|hacks?|heists?|thefts?|fraud|bounty|grants?|settlements?|lawsuits?|subscriptions?|minimum|maximum|mark|range|tickets?|gadgets?|scanners?)$/i;
function single(at, k, last) { // k is the amount, last the word the unit goes with
  if (at[last].end || at[last].word === at.length) return false; const next = at[last + 1]; if (!next || next.start || !/^[A-Za-z][A-Za-z'’-]*$/.test(next.text)) return false;
  if (at[last].word === next.word) return true; // "$5-million-a-year", "$500-a-day" keep their dollar
  if (THINGS.test(next.text)) return true; if (NOT_NOUN.test(next.text)) return false;
  let j = k - 1; while (j >= 0 && k - j < 4 && !DETERMINER.test(at[j].text)) { if (at[j].end || !(LEADS.test(at[j].text) || /ly$/.test(at[j].text) || /ing$/.test(at[j].text))) return false; j -= 1; }
  return j >= 0 && DETERMINER.test(at[j].text) && !at[j].end;
}

const PHONE = /^(?:\+?1[-.])?\(?\d{3}\)?[-.]\d{3}[-.]\d{4}$/; const HALF = /^\d{3}-\d{4}$/; const ISO = /^(\d{4})-(\d{2})-(\d{2})$/; const SLASHED = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/;
const COUNTED = /^(?:people|reports?|victims?|complaints?|cases?|times|days|dollars|more|others)$/i;
const phone = (t) => t.replace(/[+()]/g, '').split(/[-.]/).filter(Boolean).map((g) => (g === '800' ? 'eight hundred' : digits(g).replace(/zero/g, 'oh'))).join(', ');
const day = (m, d) => `${MONTHS[m - 1]} ${ordinal(d)}`; const realDay = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

// One word on screen can hold several: "$5-$10" is two amounts with a "to" between them.
function atoms(list) {
  const at = [];
  list.forEach((raw, word) => {
    const w = raw.replace(/[“”]/g, '"').replace(/[‘’]/g, '\'').replace(/#(?=\d)/g, '\u0001').replace(/[*_`#]/g, '').replaceAll('\u0001', '#').replace(/−/g, '-');
    const [, before, core, after] = /^([("'[]*)(.*?)([)"'\],.!?;:…]*)$/s.exec(w); let c = core; let z = after; let a0 = before;
    const old = /^'(\d0s)/.exec(w); // '90s
    if (z.startsWith('.') && (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(c) || Object.hasOwn(ABBR, `${c}.`) || Object.hasOwn(TITLES, `${c}.`) || c === 'No' || monthOf(c))) { c += '.'; z = z.slice(1); }
    if (z.startsWith(')') && c.includes('(') && !c.includes(')', c.lastIndexOf('('))) { c += ')'; z = z.slice(1); }
    const push = (text, more = {}) => at.push({ word, text, before: '', after: '', join: ' ', ...more });
    if (!c || /^[-–—]+$/.test(c)) { push('', { before, after: c ? ',' : z, start: true, end: true }); return; }
    if (old) a0 = '';
    const from = at.length; const keep = PHONE.test(c) || HALF.test(c) || ISO.test(c) || SITE.test(c) || /^9-1-1$/.test(c) || !/\d/.test(c);
    if (keep) c.split(/[–—]/).forEach((p, i) => { if (i) { at.at(-1).after = ','; at.at(-1).end = true; } push(p, { start: i > 0 }); });
    else {
      const minus = /^-(?=[$€£\d.])/.test(c); const bits = c.slice(minus ? 1 : 0).split(/(—|–|-)/); 
      for (let i = 0; i < bits.length; i += 2) push(bits[i], { dash: bits[i - 1] ?? '', minus: minus && i === 0 });
      for (let i = from + 1; i < at.length; i += 1) { const num = (t) => /^[$€£¥]?[\d.,]+(?:[a-zA-Z%+°]{0,3}|:\d\d(?:[ap]m)?|st|nd|rd|th)$/.test(t); const left = at[i - 1].text; at[i].range = num(at[i].text) && (num(left) || SCALE.test(left) || /^[ap]m$/i.test(left)); if (!at[i].range && at[i].dash === '—') { at[i - 1].after = ','; at[i - 1].end = true; } }
    }
    at[from].before = a0; at.at(-1).after += z; at[from].start = Boolean(before); at.at(-1).end = Boolean(z);
  });
  return at;
}

export function sayWords(list, { letters = spaced } = {}) {
  const at = atoms(list); const o = { letters }; const said = new Array(at.length).fill(null); const add = {}; // add: a unit that is said after a later word
  const text = (k) => at[k]?.text ?? ''; const near = (k, step) => (step > 0 ? (at[k]?.end ? '' : text(k + 1)) : at[k]?.start || at[k - 1]?.end ? '' : text(k - 1));
  const clock = (h, m, half) => { const n = Number(m); return `${whole(Number(h))}${n === 0 ? (half || Number(h) > 12 ? (half ? '' : ' hundred') : ' o\'clock') : ` ${n < 10 ? `oh ${ONES[n]}` : whole(n)}`}${half ? ` ${letters(`${half[0].toUpperCase()}M`)}` : ''}`; };
  at.forEach((a, k) => {
    if (said[k] !== null) return; const t = a.text; const next = near(k, 1); const prev = near(k, -1); let m; if (!t) { said[k] = ''; return; }
    const set = (v) => { said[k] = v; }; const lower = t.toLowerCase();
    if (!/\d/.test(t)) {
      if (Object.hasOwn(SIGNS, t)) return set(SIGNS[t]); if (Object.hasOwn(ABBR, t)) return set(ABBR[t]); if (FRACTIONS[t]) return set(FRACTIONS[t]);
      if (Object.hasOwn(TITLES, t)) return set(/^[A-Z]/.test(next) ? TITLES[t] : t === 'St.' ? 'Street' : t); if (t === 'No.' && /^\d/.test(next)) return set('number');
      if (/^(?:[ap]\.m\.?|[ap]m)$/i.test(t) && (/\d$/.test(prev) || /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirty|fifteen|o'clock)$/i.test(prev))) return set(letters(`${t[0].toUpperCase()}M`));
      if (/^(?:[A-Z]\.){2,}[A-Z]?$/.test(t)) { if (k === at.length - 1 && !a.after) a.after = '.'; return set(letters(t.replace(/\./g, ''))); }
      if (monthOf(t) && (/^\d/.test(next) || /^(?:Feb|Aug|Sept?|Oct|Nov|Dec)\.?$/.test(t))) return set(monthOf(t));
      if (Object.hasOwn(UNITS, t) && re(`[$€£]?${N}`).test(prev)) return set(units(t, prev === '1') + (t === '°F' ? ' Fahrenheit' : t === '°C' ? ' Celsius' : ''));
      if ((m = SITE.exec(t))) return set(m[1].split('.').map((p) => part(p, o)).join(' dot ') + (m[2].length > 1 ? m[2].replace(/[?#].*$/, '').replace(/\/$/, '').split('/').filter(Boolean).map((p) => ` slash ${part(p, o)}`).join('') : ''));
      if ((m = /^([\w.+-]+)@([\w.-]+)$/.exec(t))) return set(`${m[1].replace(/\./g, ' dot ')} at ${m[2].replace(/\./g, ' dot ')}`);
      return set(t.replace(/^https?:\/\//i, '').replace(/\b([A-Z]{1,3})&([A-Z]{1,3})\b/g, (_, x, y) => `${letters(x)} and ${letters(y)}`).replace(/&/g, ' and ').replace(/(?<=\w)\/(?=\w)/g, ' ').replace(/[A-Z]{2,}s?(?![A-Za-z])/g, (w, i, all) => (/[A-Za-z]/.test(all[i - 1] ?? '') ? w : capitals(w, letters))));
    }
    if ((m = SITE.exec(t))) return set(m[1].split('.').map((p) => part(p, o)).join(' dot ') + (m[2].length > 1 ? m[2].replace(/[?#].*$/, '').replace(/\/$/, '').split('/').filter(Boolean).map((p) => ` slash ${part(p, o)}`).join('') : ''));
    if (PHONE.test(t) || (HALF.test(t) && /^\d{3}$/.test(text(k - 1))) || (/^\d{3}$/.test(t) && a.before.includes('(') && HALF.test(text(k + 1)))) return set(phone(t));
    if (HALF.test(t)) return set(phone(t)); if (t === '9-1-1' || (t === '911' && !COUNTED.test(next))) return set('nine one one'); if (t === '988' && /^(?:call|text|dial|or)$/i.test(prev)) return set('nine eight eight'); if (t === '9/11') return set('nine eleven'); if (t === '24/7') return set('twenty four seven');
    if ((m = ISO.exec(t)) && realDay(+m[2], +m[3])) return set(`${day(+m[2], +m[3])}, ${year(+m[1])}`); if ((m = SLASHED.exec(t)) && realDay(+m[1], +m[2])) return set(`${day(+m[1], +m[2])}, ${year(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]))}`);
    if (FRACTIONS[t]) return set(FRACTIONS[t]); if ((m = /^(\d+)([½⅓⅔¼¾])$/.exec(t))) return set(`${amount(m[1])} and ${FRACTIONS[m[2]].replace(/^one (half|quarter)/, 'a $1')}`);
    if ((m = /^([<>≤≥~≈+=])(.+)$/.exec(t)) && /^[$€£\d.]/.test(m[2])) { const sign = m[1] === '<' ? 'under' : m[1] === '>' ? 'over' : SIGNS[m[1]]; a.text = m[2]; said[k] = null; const inner = sayAt(k); said[k] = `${sign} ${inner}`; a.text = t; return undefined; }
    return set(sayAt(k));
  });

  function sayAt(k) {
    const a = at[k]; const t = a.text; const next = near(k, 1); const prev = near(k, -1); const minus = a.minus ? 'minus ' : ''; let m; const ranged = at[k + 1]?.range;
    if ((m = MONEY.exec(t))) {
      const [, sign, n, short, plus, per] = m; const [one, all, cent, cents] = CURRENCY[sign]; const [i, d] = n.replace(/,/g, '').split('.'); const plain = `${minus}${amount(n)}${short ? ` ${SHORT[short]}` : ''}${plus ? ' plus' : ''}`;
      // "$5-$10" and "$5-10 million": the unit comes once, after the last one.
      if (ranged && !SCALE.test(at[k + 1].text)) { const r = /^[$€£¥]/.test(at[k + 1].text); if (!r) at[k + 1].text = sign + at[k + 1].text; return plain; }
      const scale = SCALE.test(next); const last = scale ? k + 1 : k; const unit = per ? all : single(at, k, last) ? one : all;
      if (scale) { if (!at[k + 2]?.range) add[k + 1] = ` ${unit}`; return plain; }
      if (d?.length === 2 && !short && !plus) { const c = Number(d); const small = `${whole(c)} ${c === 1 ? cent : cents}`; const w = Number(i); const both = w === 0 && c ? small : `${whole(w)} ${w === 1 ? one : unit}${c ? ` and ${small}` : ''}`; return minus + both + perWord(per); }
      return `${plain} ${n === '1' && !short ? one : unit}${perWord(per)}`;
    }
    if ((m = /^(\d+)¢$/.exec(t))) return `${amount(m[1])} ${m[1] === '1' ? 'cent' : 'cents'}`;
    if ((m = re(`(${N})%(\\+)?`).exec(t))) return `${minus}${amount(m[1])} percent${m[2] ? ' plus' : ''}`;
    if ((m = /^(\d{1,2})(?:[:.](\d{2}))?([ap])\.?m\.?$/i.exec(t))) return clock(m[1], m[2] ?? 0, m[3]);
    if ((m = TIME.exec(t)) && Number(m[1]) < 25 && Number(m[2]) < 60 && (t.includes(':') || /^[ap]\.?m\b/i.test(next))) { const half = /^[ap]\.?m\b/i.test(next); return half && Number(m[2]) === 0 ? whole(Number(m[1])) : t.includes(':') && !half && /^(?:ratio|odds)$/i.test(prev) ? `${whole(+m[1])} to ${whole(+m[2])}` : clock(m[1], m[2], '') .replace(half ? ' o\'clock' : /$^/, ''); }
    if ((m = /^(\d{1,3}):(\d{1,3})(?::(\d{2}))?$/.exec(t))) return [m[1], m[2], m[3]].filter(Boolean).map((x) => amount(String(Number(x)))).join(m[2].length === 1 ? ' to ' : ' ');
    if ((m = /^(\d+)(st|nd|rd|th)$/i.exec(t))) return ordinal(Number(m[1]));
    if ((m = /^#(\d+)$/.exec(t))) return `number ${amount(m[1])}`;
    if ((m = /^(\d{1,4})\/(\d{1,4})$/.exec(t))) return Number(m[1]) <= 12 && Number(m[2]) > 10 && Number(m[2]) <= 31 ? day(+m[1], +m[2]) : `${amount(m[1])} ${m[1] === m[2] ? '' : 'out of '}${amount(m[2])}`.replace(/ {2}/g, ' ');
    if ((m = /^(\d{2}|1[1-9]\d0|20\d0)s$/.exec(t)) && Number(m[1]) % 10 === 0) return many(m[1].length === 2 ? whole(Number(m[1])) : year(Number(m[1])));
    // A law or a form: 18 USC 1343(a), 501(c)(3), 401k
    if ((m = /^(401|403|457)\(?([kb])\)?$/i.exec(t))) return `${cite(m[1])} ${letters(m[2].toUpperCase())}`;
    const law = /^(?:USC|CFR|U\.S\.C\.?|C\.F\.R\.?|§§?|SHA|AES|RSA|RTX|GTX)$/.test(prev) || (/^(?:part|section|sec\.?)$/i.test(prev) && /^(?:USC|CFR|U\.S\.C\.?|C\.F\.R\.?)$/.test(text(k - 2)));
    if ((m = /^§?(\d+(?:\.\d+)?)((?:\([a-zA-Z0-9]+\))+)$/.exec(t))) return `${t[0] === '§' ? 'section ' : ''}${cite(m[1])} ${m[2].match(/[a-zA-Z0-9]+/g).map((x) => (/^\d+$/.test(x) ? amount(x) : x.length === 1 ? letters(x.toUpperCase()) : x)).join(' ')}`;
    if ((m = /^§(\d+(?:\.\d+)?)$/.exec(t))) return `section ${cite(m[1])}`; if (law && /^\d+(?:\.\d+)?$/.test(t)) return cite(t); if (/^(?:1099|1040)$/.test(t) || (t === '529' && /^plans?$/i.test(next))) return cite(t);
    if ((m = PLAIN.exec(t))) {
      const n = Number(m[1]); const day0 = /^\d{1,2}$/.test(t) && n >= 1 && n <= 31; const plus = m[2] ? ' plus' : '';
      if (day0 && !SCALE.test(next) && !Object.hasOwn(UNITS, next) && !/^(?:%|percent|people|days|times|dollars)$/.test(next) && (monthOf(prev) || (a.range && a.word === at[k - 1].word && monthOf(text(k - 2))))) return ordinal(n);
      if (day0 && monthOf(next) && (/^\d{4}$/.test(at[k + 1].end ? '' : text(k + 2)) || at[k + 1].end)) return `${ordinal(n)} of`;
      if (/^\.?\d+\.\d{2,}$/.test(m[1]) || m[1].includes(',') || m[1].includes('.')) return `${minus}${amount(m[1])}${plus}`;
      return `${minus}${/^(?:1[1-9]\d{2}|20\d{2})$/.test(t) ? year(n) : amount(m[1])}${plus}`;
    }
    if ((m = re(`(${N})(k|K|M|B|bn|mn)(\\+)?`).exec(t)) && !(/K$/.test(t) && (n0(m[1]) <= 8 || /^(?:video|tvs?|screen|monitor|camera|resolution|footage)$/i.test(next)))) return `${minus}${amount(m[1])} ${SHORT[m[2]]}${m[3] ? ' plus' : ''}`;
    if ((m = re(`(${N})(${Object.keys(UNITS).join('|')})`).exec(t))) return `${minus}${amount(m[1])} ${units(m[2], m[1] === '1' || a.word === at[k + 1]?.word)}${m[2] === '°F' ? ' Fahrenheit' : m[2] === '°C' ? ' Celsius' : ''}`;
    if ((m = /^(\d{4})('s)$/.exec(t))) return `${/^(?:1[1-9]|20)/.test(t) ? year(Number(m[1])) : amount(m[1])}'s`;
    // Letters and figures together: 2FA, 5G, Web3, SHA256
    return minus + t.replace(/&/g, ' and ').replace(/[/]/g, ' ').replace(/[A-Z]{2,}s?(?![a-z])|\d[\d,]*(?:\.\d+)?|[A-Z](?![a-z])/g, (w, i, all) => (/^\d/.test(w) ? ` ${/[A-Za-z]/.test(all[i - 1] ?? '') && w.length === 3 ? cite(w) : /^\d{5,}$/.test(w) ? digits(w) : amount(w.replace(/,$/, ''))} ` : w.length === 1 ? ` ${letters(w)} ` : ` ${capitals(w, letters)} `)).replace(/\s+/g, ' ').trim();
  }
  function n0(x) { return Number(x.replace(/,/g, '')); }
  function perWord(per) { return per ? ` ${/^(?:hour|hr|h)$/.test(per) ? 'an' : 'a'} ${PER[per] ?? per}` : ''; }

  const out = new Array(list.length).fill('');
  at.forEach((a, k) => {
    const inner = `${said[k]}${add[k] ?? ''}`; const glue = k && at[k - 1].word === a.word ? (a.range && a.text !== at[k - 1].text ? ' to ' : ' ') : ''; const piece = a.before + inner + a.after;
    out[a.word] += (inner ? glue : '') + piece;
  });
  return out.map((w) => w.replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim());
}

export function sayNumbers(text, how) { return sayWords(text.split(/\s+/).filter(Boolean), how).filter(Boolean).join(' ').replace(/\s+([.,!?;:])/g, '$1').replace(/,(?:\s*,)+/g, ',').replace(/([.!?;:]),/g, '$1').trim(); }
