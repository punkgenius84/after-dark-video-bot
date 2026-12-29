// Turns a recording into what the video maker needs: the sound without the requests, the
// exact time of every word, and scenes that follow what was said. No AI in here.
import { RATE } from '../tts.js';
import { sentences } from '../script-file.js';
import { ICON_NAMES } from '../icons.js';
import { UserError } from '../logger.js';
import { endsSentence } from './words.js';
import { cutFor, cutSound, keptPieces, lengthOf, moved } from './cut.js';

const TAIL = 1.4; const capital = (t) => t.replace(/^(["'(“‘]?)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());
const NO_BREAK = 30; // this many words without a full stop get one at the longest breath

// Words into sentences, the same way the script file splits them, so a script written from
// this and the timing never disagree.
export function sentencesOf(words) {
  const list = words.map((w) => ({ ...w })); let from = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (endsSentence(list[i].text)) { from = i + 1; if (list[from]) list[from].text = capital(list[from].text); continue; }
    if (i - from < NO_BREAK) continue; let best = i; let gap = -1; for (let k = from + 7; k < i; k += 1) { const g = list[k + 1].start - list[k].end + (/[,;:]$/.test(list[k].text) ? 0.2 : 0); if (g > gap) { gap = g; best = k; } }
    list[best].text = `${list[best].text.replace(/[,;:]+$/, '')}.`; if (list[best + 1]) list[best + 1].text = capital(list[best + 1].text); from = best + 1; i = Math.max(i, best);
  }
  if (list.length) { list[0].text = capital(list[0].text); const z = list.at(-1); if (!/[.!?]["')\]”’]*$/.test(z.text)) z.text = `${z.text.replace(/[,;:]+$/, '')}.`; }
  let at = 0; return sentences(list.map((w) => w.text).join(' ')).map((text) => { const n = text.split(/\s+/).length; const mine = list.slice(at, at + n); at += n; return { text, start: mine[0].start, end: mine.at(-1).end, words: mine.map((w) => ({ word: w.text, start: w.start, end: w.end })) }; });
}

// requests: the ones to cut, as [{ from, to }] over the words. Gives the new sound, the kept
// words at their new times, and where each request was.
export function takeOut({ samples, words, requests, fps = null, tail = TAIL }) {
  const seconds = samples.length / RATE; const cuts = requests.map((r) => cutFor(samples, words, r, seconds)); const pieces = keptPieces(cuts, seconds, { fps }); const gone = new Set(requests.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i)));
  const kept = []; words.forEach((w, i) => { if (gone.has(i)) return; const start = moved(w.start, pieces); kept.push({ text: w.text, start, end: Math.max(start + 0.03, moved(w.end, pieces)) }); });
  if (kept.length < 3) throw new UserError('Without your requests there is almost nothing left in this recording. Talk about your topic too, and say "hey AI" in between.', 'nothing_said');
  for (let i = 1; i < kept.length; i += 1) if (kept[i - 1].end > kept[i].start) kept[i - 1].end = Math.max(kept[i - 1].start + 0.02, kept[i].start);
  // A long quiet end is cut short, and a hasty one gets a moment to land. A video of you keeps its own end.
  let sound = cutSound(samples, pieces); const long = lengthOf(pieces); const want = fps ? long : Math.max(kept.at(-1).end + tail, Math.min(long, kept.at(-1).end + tail + 0.6)); const total = Math.ceil(want * 30 - 1e-6) / 30; const audio = new Int16Array(Math.round(total * RATE)); audio.set(sound.subarray(0, audio.length)); sound = audio;
  if (!fps && want < long) { const n = Math.round(RATE * 0.25); for (let i = 0; i < n; i += 1) audio[audio.length - n + i] *= 1 - i / n; }
  return { audio, words: kept, pieces, seconds: total, spots: cuts.map((c) => moved(c.start, pieces)) };
}

/* scenes from what was said */
const WEAK = new Set('a an the and or but so because that this these those it its is are was were be been being of to in on at for from with by as if then than when while i you he she we they me him her us them my your his our their not no just really very like um uh well okay ok know mean gonna going get got have has had do does did will would can could should there here what which who how about some any all also even still one thing things stuff kind sort lot'.split(' '));
const START = /^(?:(?:(?:and|but|so|because|then|now|well|okay|ok|um|uh|also|basically|actually|honestly|anyway|alright|all right),?|(?:like|you know|i mean|look|listen|see),)\s+)+/i; const TURN = /^(?:now|so|first|second|third|next|finally|here's|anyway|okay|ok|alright|all right|the (?:first|second|third|next|last|other) (?:thing|one|sign|step|reason))\b/i;
function clauses(text) { return text.replace(/["“”]/g, '').split(/(?<=[a-z0-9%])(?:[.!?;:]|,)\s+|\s+(?=(?:because|but|which|unless|until|before|after|while|instead|so that|and (?:then|you|they|we|he|she|it|i))\b)/i).map((c) => c.replace(START, '').replace(/[.!?,;:\s]+$/, '').trim()).filter(Boolean); }
// The strongest few words of what was said, word for word.
export function headingOf(list, { most = 58, used = new Set() } = {}) {
  let best = null; list.forEach((s, line) => clauses(s.text).forEach((c, k) => {
    const w = c.split(/\s+/); if (c.length > most || w.length < 2) return; const strong = w.filter((x) => !WEAK.has(x.toLowerCase().replace(/[^a-z0-9$%']/g, ''))).length; if (!strong) return;
    const n = strong * 1.1 + (/[$%\d]/.test(c) ? 2.4 : 0) + (w.length >= 3 && w.length <= 8 ? 1.5 : 0) - Math.max(0, w.length - 8) * 0.5 - line * 0.35 - k * 0.15 - (/^(?:it|he|she|they|this|that|which|there)\b/i.test(c) ? 1.2 : 0) - (/\b(?:a|an|the|of|to|in|on|for|with|and|or|is|are|was|my|your)$/i.test(c) ? 3 : 0) - (used.has(c.toLowerCase()) ? 5 : 0); if (!best || n > best.n) best = { c, n };
  }));
  let out = best?.c; if (!out) { const w = list[0].text.replace(START, '').split(/\s+/); out = ''; for (const x of w) { if (`${out} ${x}`.trim().length > most - 2) break; out = `${out} ${x}`.trim(); } while (/\s(?:a|an|the|of|to|in|on|for|with|and|or|is|are|was|my|your|that|this|so|but)$/i.test(out)) out = out.replace(/\s\S+$/, ''); out = out.replace(/[.!?,;:]+$/, ''); }
  used.add(out.toLowerCase()); return capital(out);
}
const ICONS = [[/\b(?:sim swap\w*|sim card)\b/i, 'sim'], [/\b(?:seed phrase|recovery phrase|private keys?|passkeys?)\b/i, 'key'], [/\b(?:passwords?|passcodes?|log ?in|vault|locked?)\b/i, 'lock'], [/\b(?:scam\w*|fraud\w*|fake\w*|warn\w*|careful|danger\w*|risk\w*|hack\w*)\b/i, 'warning'], [/\b(?:safe\w*|protect\w*|secur\w*|privacy|private)\b/i, 'shield'], [/\b(?:text(?:ed|s)?|messages?|e-?mails?|chat|dms?)\b/i, 'chat'], [/\b(?:phones?|call(?:ed|s|ing)?)\b/i, 'phone'], [/\b(?:prices?|charts?|markets?|trad\w+)\b/i, 'chart'], [/\b(?:money|dollars?|cash|pay(?:s|ing|ment)?|banks?|crypto\w*|bitcoin|xrp|coins?|wallets?)\b/i, 'money'], [/\b(?:look(?:ed)? up|search\w*|check(?:ed)? (?:it|the|who))\b/i, 'search'], [/\b(?:time|hours?|minutes?|days?|weeks?|deadline)\b/i, 'clock'], [/\b(?:websites?|online|internet|web)\b/i, 'globe'], [/\b(?:ideas?|tips?|remember)\b/i, 'bulb'], [/\b(?:family|people|friends?|somebody|someone|everybody)\b/i, 'person']];
const iconOf = (text, last) => { for (const [find, name] of ICONS) if (name !== last && find.test(text) && ICON_NAMES.includes(name)) return name; return ''; };
const FIGURE = /(?:\$\s?\d[\d,.]*\d?(?:\s?(?:thousand|million|billion|trillion|[KMB]\b))?|\b\d[\d,.]*\s?(?:%|percent\b)|\b\d[\d,.]*\s(?:thousand|million|billion|trillion)(?:\sdollars)?)/i;

// A scene lasts six to fourteen seconds and changes in a pause. The figure somebody says out
// loud goes up big, exactly as it was said.
export function scenesOf(list, seconds, { title }) {
  const groups = []; let now = []; list.forEach((s, i) => { now.push(s); const next = list[i + 1]; if (!next) return; const long = next.start - now[0].start; const pause = next.start - s.end; if (long >= 10 || (long >= 6 && pause > 0.45) || (long >= 3 && pause > 1.6) || (long >= 4.5 && TURN.test(next.text)) || next.end - now[0].start > 15) { groups.push(now); now = []; } }); if (now.length) { if (groups.length && list.at(-1).end - now[0].start < 2.6 && now[0].start - groups.at(-1)[0].start < 12) groups.at(-1).push(...now); else groups.push(now); }
  const used = new Set([title.toLowerCase()]); let icon = '';
  const scenes = groups.map((g, i) => {
    const narration = g.map((s) => s.text).join(' '); const base = { items: [], marks: [], narration, icon: '', big: '', label: '', image: '', clip: '', face: false, columns: [] }; if (i === 0) { icon = iconOf(`${title} ${narration}`, ''); return { ...base, kind: 'title', heading: title.slice(0, 90), icon }; }
    // Its figure goes up big when the words beside it don't already hold it.
    const hit = g.map((s) => FIGURE.exec(s.text)).find(Boolean); const heading = headingOf(g, { used }); if (hit && !heading.includes(hit[0])) return { ...base, kind: 'number', heading, big: hit[0].replace(/\spercent$/i, '%').replace(/[.,]+$/, '') }; icon = iconOf(narration, icon); return { ...base, kind: 'statement', heading, icon };
  });
  const times = groups.map((g, i) => ({ start: i ? (groups[i - 1].at(-1).end + g[0].start) / 2 : 0, end: groups[i + 1] ? (g.at(-1).end + groups[i + 1][0].start) / 2 : seconds, sentences: g })); return { scenes, times };
}
// One part of a script somebody typed without marks: a heading out of its own words, a small picture,
// and its figure big, like in a recording. p: { text, items, kind, cut: { name } }
export function sceneFor(p, { first, title, used, icon }) {
  const base = { items: p.items ?? [], marks: (p.items ?? []).map(() => ''), narration: p.text, icon: '', big: '', label: '', image: '', clip: '', face: false, columns: [] }; const list = sentences(p.text).map((text) => ({ text })); const named = p.cut?.name?.slice(0, 88);
  if (named) used.add(named.toLowerCase()); if (p.items) return { ...base, kind: p.kind, heading: named || (/:/.test(p.text) && p.text.indexOf(':') < 70 ? capital(p.text.slice(0, p.text.indexOf(':'))) : first ? title.slice(0, 88) : headingOf(list, { used })) }; if (first) return { ...base, kind: 'title', heading: named || title.slice(0, 88), icon: iconOf(`${title} ${p.text}`, '') };
  const hit = list.map((s) => FIGURE.exec(s.text)).find(Boolean); const heading = named || headingOf(list, { used }); if (hit && !heading.includes(hit[0])) return { ...base, kind: 'number', heading, big: hit[0].replace(/\spercent$/i, '%').replace(/[.,]+$/, '') }; return { ...base, kind: 'statement', heading, icon: iconOf(p.text, icon) };
}
export function titleFrom(words, name = '') { const n = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim(); if (n && /[a-z]{3,} [a-z]{2,}/i.test(n) && !/^(?:recording|new recording|voice|audio|video|vid|img|dsc|movie|mov|pxl|whatsapp|untitled|screen)\b/i.test(n)) return capital(n).slice(0, 90); const list = sentencesOf(words.slice(0, 60)); return headingOf(list, { most: 70 }).replace(/[<>]/g, ''); }

// The whole recording as a script and a timeline.
export function talkScript(cut, { title, description = '', tags = [] }) {
  const list = sentencesOf(cut.words); const { scenes, times } = scenesOf(list, cut.seconds, { title }); return { script: { title, description, tags, thumbnail: '', sources: [], notes: [], scenes }, timeline: { seconds: cut.seconds, scenes: times, audio: cut.audio } };
}
