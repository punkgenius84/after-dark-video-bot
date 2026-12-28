// Lays a Spanish line beside its English one and says what doesn't match: figures, money, names,
// web addresses, and a "not" that got lost. It finds slips, it doesn't judge the Spanish.
// The two traps it is really for: "billion" is "mil millones" (a Spanish "billón" is a thousand
// times more), and "105.000" reads as one hundred five in the US and Mexico.
import { sayNumbers } from './say-numbers.js';

const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ADDRESS = /\bhttps?:\/\/[^\s)>\]"]+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b(?:[\w-]+\.)+(?:gov|com|org|net|io|edu|info|app|dev|co|tv|us|uk|me|ly)\b(?:\/[^\s)>\]"]*)?/gi;
const PHONE = /(?:\+?1[-. ])?\(?\b\d{3}\)?[-. ]\d{3}[-.]\d{4}\b/g; const HANDLE = /(?<![\w/])[@#][A-Za-z]\w+/g;
const trim = (a) => a.replace(/[.,;:!?]+$/, '');
export const addresses = (t) => [...(t.match(ADDRESS) ?? []), ...(t.replace(ADDRESS, ' ').match(PHONE) ?? []), ...(t.replace(ADDRESS, ' ').match(HANDLE) ?? [])].map(trim);
const bare = (t) => t.replace(ADDRESS, ' ').replace(PHONE, ' ').replace(HANDLE, ' ');

/* figures, by what they are worth */
const count = (list, from = 0) => Object.fromEntries(list.split(' ').map((w, i) => [w, i + from]));
const EN = { ...count('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'), twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ES = { ...count('cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve'), un: 1, una: 1, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
const SCALES = { en: { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }, es: { mil: 1e3, millon: 1e6, millones: 1e6, billon: 1e12, billones: 1e12, trillon: 1e18, trillones: 1e18 } };
const TAIL = { k: 1e3, K: 1e3, M: 1e6, m: 1e6, B: 1e9, bn: 1e9, T: 1e12 };

// What a figure in digits can mean. In English there is one way to read it, in Spanish often two.
function readings(raw, lang) {
  const us = Number(raw.replace(/,/g, '')); if (lang === 'en') return [us]; const out = new Set();
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw) || !raw.includes(',')) out.add(us); if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) out.add(Number(raw.replace(/\./g, '').replace(',', '.')));
  if (/^\d+,\d+$/.test(raw)) out.add(Number(raw.replace(',', '.'))); if (/^\d{1,3}(?: \d{3})+$/.test(raw)) out.add(Number(raw.replace(/ /g, ''))); return [...out].filter(Number.isFinite);
}

// Every figure in a line: { at, end, raw, values, scale, digits, was }
export function figures(line, lang) {
  const text = bare(line); const out = []; const taken = new Array(text.length).fill(false); const scales = SCALES[lang]; const words = lang === 'en' ? EN : ES; const low = fold(text).length === text.length ? fold(text) : text.toLowerCase();
  const DIGITS = /(?<![\w.,/:])(?:[$€£]\s?)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)(bn|[kKMBT](?![\w]))?(?:(?:st|nd|rd|th|s|º|ª|o|a)\b)?/g;
  for (const m of text.matchAll(DIGITS)) {
    let scale = m[2] ? TAIL[m[2]] : 1; let end = m.index + m[0].length; if (/^[/:]\d/.test(text.slice(end)) || (/^[A-Za-z]/.test(text.slice(end)))) continue;
    for (;;) { const w = /^[\s-]+([a-z]+)/.exec(low.slice(end)); if (!w || !Object.hasOwn(scales, w[1])) break; scale *= scales[w[1]]; end += w[0].length; }
    for (let i = m.index; i < end; i += 1) taken[i] = true; const at = m.index + m[0].indexOf(m[1]); out.push({ at, end, raw: m[1], tail: m[2] ?? '', scale, digits: true, ordinal: /\d(?:st|nd|rd|th|º|ª)$/.test(m[0]), decade: lang === 'en' && /0s$/.test(m[0]), values: readings(m[1], lang).map((v) => v * scale) });
  }
  // Written out: "nine", "twenty-five", "three hundred thousand", "treinta y cinco mil"
  let run = null; const close = () => { if (run && !(run.total === 0 && run.now <= 1) && run.real) out.push({ at: run.at, end: run.end, raw: text.slice(run.at, run.end), scale: 1, digits: false, values: [run.total + run.now] }); run = null; };
  for (const m of low.matchAll(/[a-z]+|[^\sa-z-]/g)) {
    const w = m[0]; if (taken[m.index]) { close(); continue; } const end = m.index + w.length;
    if (Object.hasOwn(words, w)) { run ??= { at: m.index, total: 0, now: 0 }; run.now += words[w]; run.end = end; run.real = true; }
    else if (Object.hasOwn(scales, w) && (run || (lang === 'en' ? /\ba\s+$/.test(low.slice(0, m.index)) : w === 'mil'))) { run ??= { at: m.index, total: 0, now: 0 }; if (w === 'hundred') run.now = (run.now || 1) * 100; else if (lang === 'es' && scales[w] >= 1e6 && run.total) { run.total = (run.total + run.now) * scales[w]; run.now = 0; } else { run.total += (run.now || 1) * scales[w]; run.now = 0; } run.end = end; run.real = true; }
    else if (!(run && (w === 'y' || w === 'and') && /^\s+[a-z]+/.test(low.slice(end)) && Object.hasOwn(words, /^\s+([a-z]+)/.exec(low.slice(end))[1]))) close();
  }
  close(); return out.sort((a, b) => a.at - b.at);
}
const same = (a, b) => Math.abs(a - b) <= Math.abs(b) * 1e-9;
const us = (v) => { const [i, d] = String(v).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? `.${d}` : ''); };

// Which English figure each Spanish one stands for.
function pair(en, es) {
  const a = figures(en, 'en').map((f) => ({ ...f, to: null })); const b = figures(es, 'es').map((f) => ({ ...f, to: null }));
  for (const f of a) { const g = b.find((x) => !x.to && x.values.some((v) => same(v, f.values[0]))); if (g) { f.to = g; g.to = f; } }
  // The same figure said twice in Spanish is no mistake.
  for (const g of b) if (!g.to) { const f = a.find((x) => g.values.some((v) => same(v, x.values[0]))); if (f) g.to = f; }
  return { a, b };
}

// Puts figures into the form the English has: 105,000 and 5.5, "$1.3" without a gap, and the
// right word for billion when the digits are the same. Changes nothing it can't be sure of.
export function tidy(en, es) {
  let out = es.replace(/([$€£])\s+(?=\d)/g, '$1'); const { a, b } = pair(en, out);
  for (const g of [...b].reverse()) {
    if (!g.digits) continue; const f = g.to ?? a.find((x) => x.digits && !x.to && x.raw === g.raw && x.scale >= 1e9 && g.scale === x.scale * 1000); if (!f) continue; const v = f.values[0];
    const scale = g.to ? g.scale : f.scale; const digits = /[.,]/.test(g.raw) && g.to ? us(Number((v / scale).toPrecision(12))) : g.raw; const word = { 1e9: ' mil millones', 1e12: ' billones' };
    const rest = out.slice(g.at + g.raw.length, g.end); const said = !g.to ? word[f.scale] ?? rest : g.tail && g.tail !== 'k' && scale > 1 ? { 1e3: ' mil', 1e6: ' millones', ...word }[scale] ?? rest : rest; out = out.slice(0, g.at) + digits + said + out.slice(g.end);
  }
  return out;
}

/* names */
const SAID_AS_WORDS = /^(?:SIM|PIN|NASA|NATO|FEMA|FINRA|OFAC|CISA|FICO|HIPAA|COVID|SWAT|ICE|DAO|GIF)$/;
const IN_SPANISH = { AI: 'ia|inteligencia artificial', US: 'ee\\.? ?uu|estados unidos|eua|estadounidense|us', USA: 'ee\\.? ?uu|estados unidos|eua|estadounidense|usa', UK: 'reino unido|uk', ID: 'id|identifica|identidad|documento', ATM: 'cajero|atm', UN: 'onu|naciones unidas', EU: 'ue|union europea', NATO: 'otan', DNA: 'adn', CEO: 'ceo|director', PC: 'pc|computador|ordenador', TV: 'tv|tele', '2FA': '2fa|dos pasos|dos factores', GDP: 'pib', NGO: 'ong', IQ: 'ci|coeficiente', DIY: 'hazlo|bricolaje|diy', FAQ: 'preguntas|faq' };
const CHANGES = new Set(('jan feb mar apr jun jul aug sep sept oct nov dec january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday internet christmas easter thanksgiving god lord bible jesus christ congress senate house president court department attorney judge state states county city river ocean sea north south east west northern southern eastern western america american americans english spanish french german chinese russian russia china japan japanese germany france spain italy italian mexico mexican canada canadian britain british england europe european africa african asia asian india indian ukraine korea korean israel iran iraq york washington jersey carolina dakota virginia hampshire orleans philippines brazil netherlands dutch switzerland swiss sweden turkey greece egypt mom dad grandma grandpa mother father mr mrs ms dr sir i ok street avenue bank act law earth sun moon mars catholic christian jewish muslim').split(' '));
const SMALL = /^(?:with|from|into|over|than|that|your|when|what|this|before|after|about|under|without|between|through)$/;
export function names(en) {
  const text = bare(en); const out = new Set();
  for (const m of text.matchAll(/(?<![\w$])(?:\d?[A-Z][A-Z0-9]+s?|(?:[A-Z]\.){2,})(?![\w])/g)) { const w = m[0].replace(/\./g, '').replace(/s$/, ''); if (/^(?:AM|PM|OK|II|III|IV|VI+)$/.test(w) || /^\d+$/.test(w)) continue; if (SAID_AS_WORDS.test(w) || w === 'AI' || /^\d/.test(w) || (/[A-Z]/.test(w) && sayNumbers(w).includes(' '))) out.add(w); }
  for (const m of text.matchAll(/\b[A-Za-z]*[a-z][A-Z]\w*\b/g)) if (!/^(?:Mc|Mac)$/.test(m[0]) && !/^[A-Z0-9]+s$/.test(m[0])) out.add(m[0]);
  for (const part of text.split(/:\s+/)) {
    const long = part.match(/\b[A-Za-z]{4,}/g) ?? []; if (long.length > 2 && long.every((w) => /^[A-Z]/.test(w) || SMALL.test(w))) continue; // a Title Where Every Word Is Big
    // A capital inside a sentence, alone. Two in a row, like Federal Trade Commission, often have a Spanish name.
    for (const m of part.matchAll(/(?<=[a-z0-9,;]\s)([A-Z][a-z]{2,})(?:'s)?(?=[\s,.;:!?]|$)(?!\s+(?:of\s+|and\s+)?[A-Z])/g)) if (!CHANGES.has(m[1].toLowerCase()) && (!/(?:^|\s)[A-Z][\w.]*\s+$/.test(part.slice(0, m.index)) || /(?:^|[.!?]\s+)(?:Call|Ask|Use|Open|Buy|Try|Visit|Contact|Trust|Tell|At|With|From|On|And|But|If|When|Then|So)\s+$/.test(part.slice(0, m.index)))) out.add(m[1]);
  }
  return [...out];
}
function hasName(name, es) {
  const t = fold(es); const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (IN_SPANISH[name] && new RegExp(`(?<![a-z])(?:${IN_SPANISH[name]})`).test(t)) return true;
  if (/^[A-Z0-9]+$/.test(name)) return new RegExp(`(?<![A-Za-z0-9])${esc(name)}s?(?![A-Za-z])`).test(es.replace(/(?<=\b[A-Z])\.(?=[A-Z]\b)/g, '')); if (/[a-z][A-Z]/.test(name)) return t.includes(fold(name));
  return t.includes(fold(name).slice(0, Math.max(4, name.length - 2)));
}

const NOT_EN = /\b(?:not|never|no|none|nobody|nothing|neither|nor|without|cannot|\w+n't)\b/i; const NOT_ES = /(?<![a-z])(?:no|nunca|jamas|nadie|nada|ningun\w*|ni|sin|tampoco|imposible|evit\w*|deja\w*|in\w+ble)(?![a-z])/;
const NO_IN_SPIRIT = /\b(?:stop|avoid|refuse|fail\w*|hardly|barely|unless|isn|only|until|lack\w*|too|impossible|un\w+|in\w+|im\w+|dis\w+|free|missing|away|off|out|hang|rather|less|instead|lost|gone|forget|deny|denied|ignore\w*|stay|leave|skip\w*|other|else|wrong|doubt)\b/i;
const MANY = /[A-Za-z]{2,}/g;

// What a person should look at in this line. An empty list means nothing stood out.
export function checkLine(en, es) {
  const text = es.trim(); if (!text) return [{ kind: 'empty', text: 'There is no Spanish here yet.' }]; const out = []; const say = (kind, t) => out.push({ kind, text: t });
  const { a, b } = pair(en, text); const words = fold(text);
  for (const f of a) {
    if (f.to) continue; const v = f.values[0]; if (f.decade && new RegExp(`${v}|(?:19|20)?${v % 100}\\b|noventa|ochenta|setenta|sesenta|cincuenta|decada`).test(words)) continue; if (f.ordinal && v <= 10) continue; if (!f.digits && v <= 1) continue;
    const big = b.find((g) => !g.to && g.values.some((x) => same(x, v * 1000) || same(x * 1000, v))); const shown = en.slice(f.at, f.end); if (big) { say('figure', `The English says ${shown.trim()}. The Spanish says ${text.slice(big.at, big.end).trim()}, which is a thousand times ${big.values[0] > v ? 'more' : 'less'}.${v >= 1e9 ? ' In Spanish a billion is "mil millones".' : ''}`); big.to = f; continue; }
    if (f.digits || v !== 2) say('figure', `"${shown.trim()}" isn't in the Spanish.`);
  }
  const fine = new Set([...en.matchAll(/(?<!\d)(\d{1,2}):00\b/g)].map((m) => String(Number(m[1])))); if (/\b24\/7\b/.test(en)) { fine.add('24'); fine.add('7'); } // "9:00" is "las 9", "24/7" is "24 horas"
  for (const g of b) if (!g.to && g.digits && !fine.has(g.raw)) say('figure', `The Spanish says ${text.slice(g.at, g.end).trim()}. The English doesn't.`);
  for (const m of bare(en).matchAll(/(?<![\w/])(\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)(?![\w/])/g)) { const t = m[1]; const eq = { '1/2': 'mitad|medi[oa]', '1/3': 'terci|tercera', '2/3': 'dos terci', '1/4': 'cuart', '3/4': 'tres cuart', '24/7': '24 horas' }[t]; const [h, x] = t.split(':'); if (!text.includes(t) && !(eq && new RegExp(eq).test(words)) && !(x === '00' && new RegExp(`\\b${Number(h)}\\b`).test(text))) say('figure', `"${t}" isn't in the Spanish.`); }
  if (/[$]\s?\d/.test(en) && !/[$]|dolar|usd/i.test(words)) say('money', 'The dollar sign got lost.'); if (/\d\s?%/.test(en) && !/%|por ?ciento/.test(words)) say('figure', 'The percent sign got lost.');
  for (const x of new Set(addresses(en))) if (!text.includes(x)) say('address', `"${x}" has to stay exactly like that.`);
  for (const n of names(en)) if (!hasName(n, text)) say('name', `Check the name "${n}". It isn't in the Spanish.`);
  const no = NOT_EN.test(bare(en).replace(/\bNo\. ?\d/g, '')); const nope = NOT_ES.test(words); if (no && !nope) say('not', 'The English says "not" or "no" here, and the Spanish doesn\'t seem to.'); else if (!no && /(?<![a-z])(?:no|nunca|jamas)(?![a-z])/.test(words) && !/¿no\?/.test(words) && !NO_IN_SPIRIT.test(en)) say('not', 'The Spanish says "no" here, and the English doesn\'t.');
  const many = en.match(MANY)?.length ?? 0; if (many >= 4 && fold(en).trim() === words.trim()) say('same', 'This is still in English.'); else if (many >= 6 && (text.length > en.length * 2.4 || text.length < en.length * 0.4)) say('length', 'The Spanish is a lot longer or shorter than the English.');
  return out;
}
