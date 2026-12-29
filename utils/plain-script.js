// Reads the text somebody wrote in Notepad, without any marks in it, as a script. The words stay
// exactly as they are. It only decides where one part ends and the next begins, and which lines
// aren't meant for the voice, like "Scene 1" or "[music]". Those are handed back, so the page can
// show them. No AI in here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './config.js';
import { UserError } from './logger.js';
import { headingOf, sceneFor } from './ask/talk.js';
import { sentences } from './script-file.js';

const MOST = 2e6; const LONGEST = 80000; const count = (t) => t.split(/\s+/).filter(Boolean).length;
const WORD = 'This is a Word file, and the bot reads plain text. In Word, press File, then Save As, and pick Plain Text (.txt). Or copy the words and press "Paste a script".';
const PDF = 'This is a PDF, and the bot reads plain text. Open it, copy the words, and press "Paste a script".';

/* files */
const KINDS = [[/\.(?:md|markdown|txt|text)$/i, null], [/\.(?:docx?|docm|dotx?|odt|rtf|pages|wps)$/i, WORD], [/\.pdf$/i, PDF]];
// Pictures and videos lie next to a script that shows them. The rest is Windows' own.
const NOT_WORDS = /^(?:\.|~\$|desktop\.ini$|thumbs\.db$)|\.(?:png|jpe?g|webp|gif|bmp|heic|heif|avif|svg|mp4|mov|m4v|mkv|webm|avi|mp3|wav|m4a|ogg|flac|aac|csv|json|lnk|url|tmp|bak)$/i;
export const canRead = (name) => KINDS[0][0].test(name);
export const whyNot = (name) => (NOT_WORDS.test(name) ? '' : KINDS.find(([find]) => find.test(name))?.[1] ?? (canRead(name) ? null : 'The bot reads .txt and .md files. Open this one, copy the words, and press "Paste a script".'));
const EXAMPLES = ['quick-test.md', 'sim-swap.md'];
// Everything in my-scripts that could be meant as a script: yours first and the newest on top, then
// the two that came with the bot. why: what is wrong with one that can't be used, never left out in silence.
export function folderFiles() {
  let all = []; try { all = fs.readdirSync(paths.scripts, { withFileTypes: true }); } catch { return []; }
  return all.filter((e) => !e.isDirectory()).map(({ name }) => ({ name, why: whyNot(name) })).filter((f) => f.why !== '').flatMap((f) => { try { const s = fs.statSync(path.join(paths.scripts, f.name)); return s.isFile() ? [{ ...f, version: s.mtimeMs, size: s.size }] : []; } catch { return []; } }).sort((a, b) => EXAMPLES.indexOf(a.name) - EXAMPLES.indexOf(b.name) || (EXAMPLES.includes(a.name) ? 0 : b.version - a.version) || a.name.localeCompare(b.name));
}
export const scriptFiles = () => folderFiles().filter((f) => f.why === null).map((f) => f.name);
export const inFolder = (name) => typeof name === 'string' && path.basename(name) === name && canRead(name) && scriptFiles().includes(name);

// Notepad can save as UTF-8, as "Unicode" (UTF-16) and, in older files, in Windows' own letters.
export function decode(bytes) {
  if (bytes.length > MOST) throw new UserError('This file is far too long for one video. Keep the part you want.', 'bad_script'); const starts = (t) => bytes.subarray(0, t.length).equals(Buffer.from(t, 'latin1'));
  if (starts('PK\x03\x04') || starts('\xD0\xCF\x11\xE0') || starts('{\\rtf')) throw new UserError(WORD, 'bad_script'); if (starts('%PDF')) throw new UserError(PDF, 'bad_script'); const as = (name, from = 0) => new TextDecoder(name).decode(bytes.subarray(from));
  let text; if (starts('\xEF\xBB\xBF')) text = as('utf-8', 3); else if (starts('\xFF\xFE')) text = as('utf-16le', 2); else if (starts('\xFE\xFF')) text = as('utf-16be', 2);
  else { const some = bytes.subarray(0, 4000); let odd = 0; let even = 0; some.forEach((b, i) => { if (b === 0) { if (i % 2) odd += 1; else even += 1; } }); if (odd > some.length / 5) text = as('utf-16le'); else if (even > some.length / 5) text = as('utf-16be'); else if (odd + even) throw new UserError('This file isn\'t plain text. Open it, copy the words, and press "Paste a script".', 'bad_script'); else try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = as('windows-1252'); } }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?|\u2028|\u2029|\v|\f/g, '\n').replace(/[\u200B\u200E\u200F\u2060\u00AD]/g, '').replace(/\u00A0/g, ' ');
}

// The bot's own format has "## " lines, with nothing but "title:" and the like above the first one.
const FIELD = /^(title|description|tags|thumbnail|source|note):\s*(.*)$/i;
export function isMarked(text) { for (const raw of text.split('\n')) { const line = raw.trim(); if (!line || line === '---' || line.startsWith('<!--') || FIELD.test(line)) continue; return /^##\s+\S/.test(line); } return /^\s*(?:title|description):/im.test(text); }

/* which lines are for the voice */
const NUMBER = '(?:#?\\s*\\d{1,3}|[ivx]{1,4}|one|two|three|four|five|six|seven|eight|nine|ten)';
const LABEL = new RegExp(`^(?:scene|part|section|chapter|segment)\\s*${NUMBER}\\s*(?:[:.\\-\\u2013\\u2014]+\\s*|$)(.*)$`, 'i');
const NAMES = 'intro|introduction|outro|hook|conclusion|ending|closing|cold open|opening|body|main part|main content|call to action|cta|teaser'; const BARE = new RegExp(`^(?:${NAMES})\\s*:?$`, 'i'); const LED = new RegExp(`^(?:${NAMES})\\s*:\\s+(.+)$`, 'i');
const SPEAKER = /^(?:narrator|narration|voice[ -]?over|v\.?\s?o\.?|host|speaker(?: ?\d+)?|presenter|announcer)\s*(?:\([^)]*\))?\s*:\s*/i;
const NOTE = /^(?:visuals?|b-?roll|on[- ]?screen(?: text)?|text on screen|music|sfx|sound(?: effects?)?|camera(?: angle)?|shot|cut to|fade (?:in|out|to)|transition|graphics?|footage|editor'?s? note|note to editor)\s*:/i; const PLACE = /^(?:INT|EXT)\.\s/;
const CUE = '(?:(?:short |long |brief |dramatic )?(?:beat|pause|silence)|(?:\\w+ ){0,3}music\\b[^)*]*|sfx\\b[^)*]*|sound (?:of|effect)[^)*]*|laugh(?:s|ing|ter)?|sigh(?:s|ing)?|applause|whisper(?:s|ing)?|cut to[^)*]*|b-?roll[^)*]*|transition[^)*]*|fade[^)*]*|zoom[^)*]*|on screen[^)*]*|smil(?:es|ing))';
const INLINE = new RegExp(`\\[[^\\]\\n]*\\]|\\(${CUE}\\)|\\*${CUE}\\*`, 'gi');
const CLOCK = '\\d{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?'; const RANGE = `${CLOCK}\\s*(?:-->|-|\\u2013|\\u2014|to)\\s*${CLOCK}`; const TIME = new RegExp(`^(?:[\\[(]\\s*(?:${RANGE}|${CLOCK})\\s*[\\])]|${RANGE}|0{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?|${CLOCK}$)\\s*[:\\-\\u2013\\u2014]?\\s*`);
const BULLET = /^(?:([-*\u2022\u25CF\u25AA\u25E6\u2023\u25B6\u2192\u27A1\u2713\u2714]\uFE0F?|(?=\D)\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*)|(\d{1,2})[.)])\s+(.+)$/u; const RULE = /^(?:[-=_*~\u2014]\s*){3,}$/; const ends = (t) => /[.!?:;,\u2026]["')\]\u201D\u2019]*$/.test(t);
// A line that was broken off by the edge of the page is full, or goes on in small letters. This one had
// room for the next word, and the next line starts anew.
const GOES_ON = /(?:^|\s)(?:a|an|the|of|to|in|on|at|by|for|from|with|and|or|but|nor|as|if|than|that|which|who|is|are|was|were|be|my|your|his|her|its|our|their|mr|mrs|ms|dr|st)\.?$/i;
// Somebody who types no capitals and no stops means every line for itself, unless the next one goes on.
const looseLines = (rows) => rows.length > 2 && rows.every((r) => r.text.length <= 60 && !/[.!?:;,]/.test(r.text) && !/^\p{Lu}/u.test(r.text)); const AND = /^(?:and|or|but|because|that|which|who|so that|than|to|of|with|for|in|on)\b/i;
// What a chat window says before the script it wrote.
const CHAT = /^(?:sure|certainly|of course|absolutely|great|okay|ok|here(?:'|\u2019)s|here is)\b.*\b(?:script|video|voice ?over|narration)\b.*[:!.]$/i;
const standsAlone = (line, next, widest) => !ends(line) && !GOES_ON.test(line) && /^["'(\u201C\u2018]?[\p{Lu}\p{N}]/u.test(next) && line.length + 1 + next.split(' ')[0].length <= widest;
const plainMarks = (t) => t.replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/(^|\s)([*_])(?=\S)([^*_]+?)(?<=\S)\2(?=[\s.,!?;:]|$)/g, '$1$3').replace(/^>\s*/, '');

const titleOfFile = (name) => { const t = name.replace(/(?:\.(?:md|markdown|txt|text))+$/i, '').replace(/[-_]+/g, ' ').replace(/\s*\(\d+\)$/, '').replace(/\s+/g, ' ').trim(); return !t || /^(?:my |new |the |final |draft )*(?:text document|script|untitled|text|doc|document|note|notes|video|test)?\s*\d*$/i.test(t) ? '' : t[0].toUpperCase() + t.slice(1); };

// Gives { script, left }. left: what isn't read out loud, as [{ line, text, why }].
export function plainScript(text, name = 'script.txt') {
  if (text.length > LONGEST) throw new UserError('That is too long for one video. Keep the part you want, or make two files of it.', 'bad_script'); const left = []; const out = (line, t, why) => { left.push({ line, text: t.trim().slice(0, 300), why }); };
  const lines = text.split('\n').map((raw, i) => ({ n: i + 1, text: raw.replace(/\s+/g, ' ').trim() })); const script = { title: '', description: '', tags: [], thumbnail: '', sources: [], notes: [], scenes: [] };
  const source = (t) => { const url = /https?:\/\/[^\s|)>\]]+/i.exec(t)?.[0].replace(/[.,;]+$/, ''); if (!url || !URL.canParse(url)) return false; const called = t.replace(url, '').replace(/^sources?\s*(?:\d+)?\s*:\s*/i, '').replace(/[|\-\u2013\s:]+$/, '').trim(); script.sources.push({ name: called || new URL(url).hostname, url }); return true; };
  // Blocks: what stands between blank lines. A cut starts a new part, with or without a name.
  const blocks = []; let now = null; const shut = () => { if (now?.rows.length) blocks.push(now); now = null; }; let cut = null; let any = false;
  lines.forEach(({ n, text: whole }, i) => {
    if (!whole || RULE.test(whole)) { shut(); return; } let t = whole;
    if (/^\d{1,4}$/.test(t) && new RegExp(`^${RANGE}`).test(lines[i + 1]?.text ?? '')) return; // the numbers of a subtitle file
    if (!any && !blocks.length) { const f = FIELD.exec(t); if (f && f[1].toLowerCase() !== 'source' && !(f[1].toLowerCase() === 'note' && !f[2])) { const key = f[1].toLowerCase(); if (key === 'tags') script.tags = f[2].split(',').map((x) => x.trim()).filter(Boolean); else if (key === 'note') { script.notes.push(f[2]); out(n, whole, 'a note'); } else script[key] = f[2]; if (key === 'title') out(n, whole, 'the title'); return; } }
    if (!any && !blocks.length && !now && CHAT.test(plainMarks(t))) { out(n, whole, 'what a chat window said'); return; } if (!any && !blocks.length && /^\*\*(?:title)\s*:/i.test(t) && !script.title) { script.title = plainMarks(t).replace(/^title\s*:\s*/i, '').trim(); out(n, whole, 'the title'); return; }
    if (/^sources?\b[^:]{0,12}:/i.test(t) && source(t)) { out(n, whole, 'a source'); return; } if (/^https?:\/\/\S+$/i.test(t) && source(t)) { out(n, whole, 'a source'); return; }
    if (/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(t)) { script.tags.push(...t.split(/\s+/).map((x) => x.slice(1)).filter(Boolean)); out(n, whole, 'tags'); return; }
    const hash = /^#{1,6}\s+(.+?)\s*#*$/.exec(t); if (hash) { shut(); const h = plainMarks(hash[1]); if (!any && !script.title && /^#\s/.test(t)) { script.title = h; out(n, whole, 'the title'); } else { cut = { name: LABEL.exec(h)?.[1] ?? (BARE.test(h) ? '' : h) }; out(n, whole, 'the name of a part'); } return; }
    t = plainMarks(t).trim(); const time = TIME.exec(t); if (time) { const rest = t.slice(time[0].length).trim(); out(n, time[0], 'a time'); if (!rest) { shut(); return; } t = rest; }
    const label = LABEL.exec(t.replace(/^[[(]\s*(.*?)\s*[\])]:?$/, '$1')); if (label) { const named = label[1].trim(); shut(); if (!named || (named.length <= 70 && !/[.!?]$/.test(named))) { cut = { name: named }; out(n, whole, named ? 'the name of a part' : 'a mark for you'); return; } cut = { name: '' }; out(n, t.slice(0, t.length - label[1].length), 'a mark for you'); t = named; }
    if (BARE.test(t.replace(/^[[(]\s*(.*?)\s*[\])]:?$/, '$1'))) { shut(); cut = { name: '' }; out(n, whole, 'a mark for you'); return; } const led = LED.exec(t); if (led) { shut(); cut = { name: '' }; out(n, t.slice(0, t.length - led[1].length), 'a mark for you'); t = led[1]; }
    if (NOTE.test(t) || PLACE.test(t)) { out(n, whole, 'a note for the picture or the sound'); return; } const who = SPEAKER.exec(t); if (who) { out(n, who[0], 'who speaks'); t = t.slice(who[0].length); }
    t = t.replace(INLINE, (m) => { out(n, m, 'a note for the picture or the sound'); return ' '; }).replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim(); if (!/[\p{L}\p{N}]/u.test(t)) return;
    if (!now || cut) { shut(); now = { cut, rows: [] }; cut = null; } any = true; const b = BULLET.exec(t); now.rows.push(b ? { n, item: b[3], sign: b[2] ? 'n' : '-' } : { n, text: t });
  }); shut();
  // The title: a short first line with nothing behind it, the file's name, or the strongest first words.
  const one = blocks[0]; if (!script.title && blocks.length > 1 && one.rows.length === 1 && one.rows[0].text && one.rows[0].text.length <= 90 && !ends(one.rows[0].text)) { script.title = one.rows[0].text; out(one.rows[0].n, one.rows[0].text, 'the title'); blocks.shift(); if (one.cut && !blocks[0].cut) blocks[0].cut = one.cut; }
  if (!blocks.length) throw new UserError('There are no words for the voice in this file yet.', 'bad_script');
  // Lines that Notepad or a mail program broke in the middle belong together. A block without a full stop gets one, so the voice breathes.
  // Short lines under each other, like steps without a bullet, are said one by one.
  const joined = (rows) => { const widest = Math.max(50, ...rows.map((r) => r.text.length)); const loose = looseLines(rows); const t = rows.map((r, i) => (rows[i + 1] && (loose ? !GOES_ON.test(r.text) && !AND.test(rows[i + 1].text) : standsAlone(r.text, rows[i + 1].text, widest)) ? `${r.text}.` : r.text)).join(' '); return ends(t) ? t.replace(/[,;:]+$/, '.') : `${t}.`; }; 
  const first = blocks[0].rows; const own = first[1]?.text && first[0].text && first[0].text.length <= 70 && standsAlone(first[0].text, first[1].text, Math.max(50, ...first.map((r) => (r.text ?? r.item).length))) ? first[0].text : ''; const all = blocks.map((b) => joined(b.rows.map((r) => ({ text: r.text ?? r.item })))).join(' ');
  script.title = (script.title || titleOfFile(name) || own || headingOf(sentences(all).slice(0, 4).map((x) => ({ text: x })), { most: 70 })).replace(/[<>]/g, '').slice(0, 100).trim();
  const pieces = [];
  for (const b of blocks) {
    let mark = b.cut; const add = (p) => { pieces.push({ ...p, cut: mark }); mark = null; }; let run = []; let rows = b.rows;
    while (rows.length) { const k = rows.findIndex((r) => r.item); if (k !== 0) { run = k < 0 ? rows : rows.slice(0, k); rows = k < 0 ? [] : rows.slice(k); if (!rows.length || !/:$/.test(run.at(-1).text)) { add({ text: joined(run) }); run = []; } } if (!rows.length) break;
      const stop = rows.findIndex((r) => !r.item); const list = stop < 0 ? rows : rows.slice(0, stop); rows = stop < 0 ? [] : rows.slice(stop); const say = list.map((r) => joined([{ text: r.item }])); const lead = run.map((r) => r.text).join(' '); run = [];
      if (list.length > 1 && list.every((r) => r.item.length <= 100)) for (let i = 0; i < list.length; i += 6) { const some = list.slice(i, i + 6); add({ text: [i ? '' : lead, ...say.slice(i, i + 6)].filter(Boolean).join(' '), items: some.map((r) => r.item.replace(/[.;,]+$/, '')), kind: some[0].sign === 'n' && !i ? 'steps' : 'points' }); } else add({ text: [lead, ...say].filter(Boolean).join(' ') }); }
  }
  // Each block is a part. Very short ones go together, and a long one is cut between two sentences.
  const parts = []; for (const p of pieces) { const last = parts.at(-1); if (p.items) { parts.push(p); continue; } if (last && !last.items && !p.cut && (count(last.text) < 16 || count(p.text) < 8) && count(last.text) + count(p.text) <= 60) { last.text += ` ${p.text}`; continue; } if (count(p.text) <= 70) { parts.push({ ...p }); continue; }
    const list = sentences(p.text); const goal = count(p.text) / Math.round(count(p.text) / 45); let text_ = ''; let first = true; const give = () => { parts.push({ text: text_, cut: first ? p.cut : null }); first = false; text_ = ''; }; for (const s of list) { if (text_ && count(text_) + count(s) / 2 > goal) give(); text_ = `${text_} ${s}`.trim(); } if (text_) { if (!first && count(text_) < 10) parts.at(-1).text += ` ${text_}`; else give(); } }
  const used = new Set([script.title.toLowerCase()]); let icon = ''; script.scenes = parts.map((p, i) => { const s = sceneFor(p, { first: i === 0, title: script.title, used, icon }); icon = s.icon || icon; return s; }); return { script, left: left.sort((a, b) => a.line - b.line) };
}

/* parts you changed on the page. The file itself stays as you wrote it. */
const home = () => path.join(paths.data, 'script-parts'); const keptFile = (bytes) => path.join(home(), `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.md`);
export const keptParts = (bytes) => { try { return fs.readFileSync(keptFile(bytes), 'utf8'); } catch { return null; } };
export const partsChanged = (bytes) => { try { return fs.statSync(keptFile(bytes)).mtimeMs; } catch { return 0; } };
// When a script changed last: the file itself, or its parts on the page.
export function versionOf(file) { const { mtimeMs } = fs.statSync(file); let bytes = null; try { bytes = fs.readFileSync(file); } catch { /* the time says enough */ } return Math.max(mtimeMs, bytes ? partsChanged(bytes) : 0); }
export function keepParts(bytes, text) { const file = keptFile(bytes); if (text === null) { fs.rmSync(file, { force: true }); return; } fs.mkdirSync(home(), { recursive: true }); fs.writeFileSync(file, text); }
