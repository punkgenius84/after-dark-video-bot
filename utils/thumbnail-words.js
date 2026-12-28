// The words and the icon on a thumbnail. Words are only ever cut out of the script, never
// made up, and a figure is used only when the fact check found it in a source or a note.
import { backs, findFigures } from '../agents/fact-check-agent.js';
import { UserError } from './logger.js';

export const MOST = 40; // characters in the box on the page

// First match wins, so the exact subjects come before the wide ones.
const SUBJECTS = [
  [/\bsim[- ]?(?:swap\w*|cards?|jack\w*|locks?)|\bport[- ]?outs?\b|\be-?sims?\b/i, 'sim'],
  [/\b(?:seed|recovery|secret|backup) (?:phrases?|words?)|\bseeds?\b|\bprivate keys?\b|\bpassphrases?\b|\b(?:hardware|cold|hot|crypto|bitcoin|paper) wallets?\b|\bwallets?\b|\bself[- ]custody\b|\bledger\b|\btrezor\b|\bcoldcard\b|\bkeys?\b/i, 'key'],
  [/\bphish\w*|\bsmish\w*|\bscam\w*|\bfraud\w*|\bimpost\w*|\bdeepfakes?\b|\bmalware\b|\bransom\w*|\bvirus\w*|\bdrainers?\b/i, 'warning'],
  [/\bpasswords?\b|\bpasskeys?\b|\bpasscodes?\b|\b2fa\b|\bmfa\b|\btwo[- ]factor\b|\bauthenticat\w*|\blog-?ins?\b|\baccounts?\b(?= (?:security|takeover|locked))|\bencrypt\w*|\block\w*|\bdeadbolts?\b|\bprivacy\b|\bprivate\b/i, 'lock'],
  [/\btrack(?:s|ed|ers?|ing)\b|\bspy\w*|\bsurveil\w*|\bdata brokers?\b|\bwatching you\b/i, 'search'],
  [/\bcyber\w*|\bsecurity\b|\bhack\w*|\bdata breach\w*|\bbreach\w*|\bfirewalls?\b|\bprotect\w*|\bllcs?\b|\b(?:living|family|land|revocable|irrevocable|crypto|wyoming|a|your|the|and|or|vs) trusts?\b(?! (?:this|that|me|him|her|them|anyone|your))|\basset protection\b|\bestates?\b|\binherit\w*|\binsur\w*/i, 'shield'],
  [/\bquantum\b|\bqubits?\b|\bscien\w*|\bphysic\w*|\blasers?\b|\bphotons?\b|\bphonons?\b|\bexperiments?\b|\benergy\b/i, 'bulb'],
  [/\btax\w*|\birs\b|\bcost basis\b|\bfdic\b|\bmoney\b|\bcash\b|\bbanks?\b|\bdollars?\b|\bcrypto\w*|\bbitcoins?\b|\bxrp\b|\bripple\b|\bethereum\b|\bstablecoins?\b|\bcoins?\b|\bpay\w*|\bsavings?\b|\bfinanc\w*/i, 'money'],
  [/\btext messages?\b|\bsms\b|\btexts?\b|\be-?mails?\b|\bmessages?\b|\bdiscord\b|\btelegram\b/i, 'chat'],
  [/\bphones?\b|\bcarriers?\b|\biphones?\b|\bandroid\b|\bmobile\b/i, 'phone'],
  [/\bprices?\b|\bmarkets?\b|\bcharts?\b|\binvest\w*|\binflation\b|\brates?\b|\betfs?\b/i, 'chart'],
  [/\bvpns?\b|\binternet\b|\bwi-?fi\b|\bbrowsers?\b|\bwebsites?\b|\bonline\b|\bnetworks?\b|\bworld\b/i, 'globe'],
  [/\bidentity\b|\bpeople\b|\bwho\b/i, 'person'], [/\bdeadlines?\b|\bminutes?\b|\bhours?\b|\btime\b/i, 'clock'], [/\bfix\w*|\brepair\w*|\binstall\w*|\bset ?up\b|\btools?\b|\bbuild\w*/i, 'tool'],
];
export const subjectOf = (text) => { for (const [pattern, icon] of SUBJECTS) { const m = pattern.exec(text ?? ''); if (m) return { icon, text: m[0] }; } return null; };
export const isSeed = (text) => /\b(?:seed|recovery|secret|backup) (?:phrases?|words?)\b/i.test(text ?? '');
const headingsOf = (script) => script.scenes.map((s) => s.heading).filter((h) => h && !/^Part \d+$/.test(h)); // "Part 1" is ours, for words typed over a video
const saidIn = (script) => script.scenes.map((s) => s.narration).join(' ');

export function iconFor(script) {
  return subjectOf(`${script.thumbnail}. ${script.title}`)?.icon ?? script.scenes.find((s) => s.icon)?.icon ?? subjectOf([...headingsOf(script), script.tags.join(', '), saidIn(script)].join('. '))?.icon ?? 'bulb';
}

const DANGER = /\b(?:st[eo]l\w*|steal\w*|thie\w*|scam\w*|fraud\w*|hack\w*|drain\w*|los[et]\w*|losing|mistake\w*|never|stop|warning|danger\w*|risk\w*|attack\w*|fake\w*|phish\w*|lock(?:s|ed)? (?:you )?out|trap\w*|leak\w*|breach\w*|malware|ransom\w*|swap\w*|beware|avoid|worst|gone|wrong|don'?t|no service)\b/i;
export const dangerous = (text) => DANGER.test(text ?? '');
// What the third design looks like: a warning sign, a question, or neither.
export function toneOf(script, words) { if (/\?\s*$/.test(words)) return 'question'; if (dangerous(`${words} ${script.title}`)) return 'warning'; return /\?\s*$|^(?:how|why|what|who|when|where|is|are|can|does|do|should|will)\b/i.test(script.title) ? 'question' : 'plain'; }

// The scene with the most to show, for the drawing in the second design.
export function strongestScene(script) {
  const title = roots(script.title); let best = null;
  script.scenes.forEach((s, i) => { const text = `${s.heading} ${s.items.join(' ')}`; const icon = s.icon || subjectOf(text)?.icon; if (!icon) return; const score = (dangerous(s.heading) ? 3 : 0) + [...roots(text)].filter((r) => title.has(r)).length - (s.kind === 'end' ? 2 : 0) - i * 0.01; if (!best || score > best.score) best = { icon, score, scene: s }; });
  return best;
}

/* cutting words out of the title */
const SMALL = new Set('a an the to of in on at by for from with into onto and or but nor so as than then is are was were be been it its this that these those your my our their his her you i we they he she them us me how why what when where who which'.split(' '));
const CUTS = /\s+(?:that|which|and|but|because|when|before|after|while|with|without|for|from|in|on|at|so|using|by|into)\s+/i;
// Cutting one of these in two can turn it into the opposite, so they are used whole or not at all.
const TRICKY = /^(?:how to )?(?:stop|avoid)\b|\b(?:myths?|lies?|wrong|false|fake|claims?|says?|said|if|whether|or|unless|not|no|never|without|nobody|none|isn'?t|aren'?t|wasn'?t|can'?t|cannot|won'?t|don'?t|doesn'?t|didn'?t|shouldn'?t|almost|nearly|may|might|could|instead)\b/i;
// These only turn the words after them, so the part up to the next "from" or "with" still says the same.
const TURNS = /^(?:not|no|never|\w+n'?t|cannot|stop|avoid)$/i;
const words = (t) => t.split(/\s+/).filter(Boolean); const bare = (w) => w.toLowerCase().replace(/’/g, '\'').replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, '');
const tidy = (t) => String(t ?? '').replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
const fits = (t) => { const n = words(t).length; return n >= 2 && n <= 5 && t.length <= 34; };

// Everything that could stand on its own, each a run of words exactly as they are written.
function pieces(text) {
  const out = [];
  for (const m of tidy(text).replace(/\([^)]*\)|\[[^\]]*\]/g, '. ').matchAll(/[^.!?;:|–—]+(?:\.(?=\d)[^.!?;:|–—]*)*[!?]?/g)) {
    const asks = m[0].trim().endsWith('?'); const whole = m[0].trim().replace(/[\s,!?"“”]+$/, '').replace(/^["“”,\s]+/, ''); if (!whole) continue; const end = asks ? '?' : '';
    const without = whole.replace(/^(?:how to|here(?:'s|’s| is) how|this is|the|a|an)\s+/i, ''); const loose = asks ? whole : without.replace(/^(?:how|why|when)\s+(?!to\b)/i, ''); // "how thieves steal it" can stand as "thieves steal it"
    for (const t of new Set([whole, without, ...(TRICKY.test(whole) ? [] : [loose])])) out.push({ text: `${t}${end}`, whole: t === whole });
    if (!asks && TRICKY.test(whole) && words(whole).filter((w) => TRICKY.test(w)).every((w) => TURNS.test(bare(w)))) { const start = whole.split(/,|\s+(?:and|but|because|when|with|from|by|before|after|any)\s+/i)[0].replace(/^why\s+/i, ''); if (start !== whole && words(whole.slice(start.length)).every((w) => !TRICKY.test(w))) out.push({ text: start, whole: false }); }
    if (asks || TRICKY.test(whole)) continue; for (const part of whole.split(/,\s+(?:and\s+)?/)) for (const p of part.split(CUTS)) { const t = p.replace(/^(?:how to|how|why|the|a|an)\s+/i, '').trim(); if (t && t !== whole) out.push({ text: t, whole: false }); }
  }
  return out;
}
const lead = (t) => t.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

// A figure can go on a picture when the fact check found it. "3 ways" counts the video itself.
function openFigure(text, facts) { return findFigures(text).some((f) => !(f.kind === 'number' && !f.money && f.step === 1 && f.value <= 12) && !facts?.figures?.some((k) => ['in source', 'your note'].includes(k.status) && findFigures(k.figure).some((have) => backs(have, f)))); }

export function wordsFor(script, facts) {
  const given = tidy(script.thumbnail); if (given && words(given).length <= 5 && given.length <= MOST && !openFigure(given, facts)) return given;
  const title = roots(script.title); const list = [];
  [given, script.title, ...headingsOf(script)].forEach((text, from) => { if (!text) return; for (const p of pieces(text)) {
    if (!fits(p.text) || openFigure(p.text, facts)) continue; const all = words(p.text); if (from > 1 && all.every((w) => SMALL.has(bare(w)))) continue; if (SMALL.has(bare(all.at(-1))) && !p.whole) continue;
    if (from > 1 && ![...roots(p.text)].some((r) => title.has(r))) continue; list.push({ text: p.text, score: (from === 0 ? 4 : from === 1 ? 3 : 0) + (subjectOf(p.text) ? 2 : 0) + (dangerous(p.text) ? 2 : 0) + (p.whole ? 1 : 0) + (all.length >= 3 ? 1.5 : 0) - list.length * 0.01 });
  } });
  const best = list.sort((a, b) => b.score - a.score)[0]; if (best) return lead(best.text);
  // Nothing stands on its own. The start of the title, and three dots that say it goes on.
  const safe = tidy(script.title); if (words(safe).length <= 5 && safe.length <= MOST && !openFigure(safe, facts)) return safe; const cut = []; for (const w of words(safe)) { if (cut.length === 5 || [...cut, w].join(' ').length > 30 || /\d/.test(w)) break; cut.push(w); } while (cut.length > 2 && SMALL.has(bare(cut.at(-1)))) cut.pop();
  return cut.length ? `${cut.join(' ').replace(/[,:;.]$/, '')}\u2026` : lead(subjectOf(script.title)?.text ?? 'Watch this');
}

/* words the owner types */
export function cleanWords(raw) {
  const text = String(raw ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim(); if (!text) throw new UserError('Type the words for the thumbnail first.'); if ([...text].length > MOST) throw new UserError(`That is over ${MOST} characters. Five words or fewer read best on a phone.`);
  if (/\p{Extended_Pictographic}/u.test(text)) throw new UserError('Emoji can\'t be drawn here. Use words only.'); return text;
}
const COUNTS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ODD = { stole: 'steal', stolen: 'steal', theft: 'steal', thieves: 'thief', lost: 'lose', losing: 'lose', loss: 'lose', losses: 'lose', fake: 'fake', hid: 'hide', hidden: 'hide', took: 'take', taken: 'take', gone: 'go', paid: 'pay', broke: 'break', broken: 'break', keys: 'key', lives: 'life', got: 'get', gave: 'give', kept: 'keep', bought: 'buy', sold: 'sell', sent: 'send' };
function root(word) { const w = bare(word).replace(/'(?:s|re|ll|ve|d|m)$/, '').replace(/s'$/, 's'); if (ODD[w]) return ODD[w]; return w.length > 4 ? w.replace(/(?:ies|ied)$/, 'y').replace(/(?:ing|ed|es|s|er|ers|ly)$/, '').replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '') : w.replace(/s$/, ''); }
function roots(text) { return new Set(words(String(text ?? '').replace(/[-/–—]/g, ' ')).map((w) => (SMALL.has(bare(w)) ? '' : root(w))).filter(Boolean)); }
// These ask you to look, or point at the video. They say nothing about the world.
const NEUTRAL = roots('watch look see here now today stop wait before do dont don\'t not no yes please read listen learn know guide explained explain tips tip basics beginner simple step steps video part intro let lets about really warning careful beware attention help question answer');

// What the typed words say that the video doesn't. It goes by words and figures, so it can't
// tell when the right words are put together into something wrong. That stays with the owner.
export function notInVideo(typed, script) {
  const text = [script.title, script.description, script.thumbnail, ...script.notes, ...script.scenes.flatMap((s) => [s.heading, s.big, s.label, ...s.items, ...(s.columns ?? []), s.narration])].filter(Boolean).join('. '); const have = findFigures(text); const lower = ` ${text.toLowerCase()} `; const out = []; let rest = typed;
  for (const f of findFigures(typed)) { const spelled = f.kind === 'number' && !f.money && COUNTS[f.value]; if (!have.some((h) => backs(h, f)) && !(spelled && new RegExp(`\\b${spelled}\\b`).test(lower))) out.push(f.text); rest = rest.replace(f.text, ' '); }
  const known = roots(text); for (const w of words(rest.replace(/[-/–—]/g, ' '))) { const b = bare(w); if (!b || SMALL.has(b)) continue; const r = root(w); const count = COUNTS.indexOf(b); if (known.has(r) || NEUTRAL.has(r) || (count >= 0 && have.some((h) => h.value === count))) continue; out.push(w.replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, '')); }
  return [...new Set(out)];
}
