// The script format: a small Markdown file a person can write in Notepad.
// The AI writers produce the same format, so every script can be read and edited.
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './logger.js';
import { decode, isMarked, keptParts, plainScript } from './plain-script.js';
import { ICON_NAMES } from './icons.js';
import { VISUAL_KINDS, readVisualTag, visualProblems, writeVisualTag } from './visual-tags.js';

export const SCENE_KINDS = ['title', 'points', 'steps', 'number', 'compare', 'quote', 'image', 'clip', ...VISUAL_KINDS, 'statement', 'end'];
// The sign in front of a [points] line: a plain dot, a check, a red cross or a warning.
export const MARKS = ['', 'ok', 'bad', 'risk']; const MARK = { ok: 'ok', v: 'ok', x: 'bad', '!': 'risk' }; const SIGN = { ok: '(ok) ', bad: '(x) ', risk: '(!) ' };
const LIMITS = { heading: 90, item: 110, items: 6, title: 100 };

export function parseScript(text, file = 'script') {
  const script = { title: '', description: '', tags: [], thumbnail: '', sources: [], notes: [], scenes: [] };
  let scene = null;
  const fail = (line, message) => { throw new UserError(`${file}, line ${line}: ${message}`, 'bad_script'); };

  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, index) => {
    const n = index + 1; const line = raw.trim();
    if (!line || line === '---' || line.startsWith('<!--')) return;
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) { scene = { kind: '', heading: heading[1].trim(), items: [], marks: [], narration: '', icon: '', big: '', label: '', image: '', clip: '', face: false, columns: [] }; script.scenes.push(scene); return; }

    if (!scene) {
      const field = /^(title|description|tags|thumbnail|source|note):\s*(.*)$/i.exec(line);
      if (!field) fail(n, `expected "title:", "description:", "tags:", "thumbnail:", "source:", "note:" or a "## Heading", found "${line.slice(0, 40)}"`);
      const [, key, value] = field;
      switch (key.toLowerCase()) {
        case 'tags': script.tags = value.split(',').map((t) => t.trim()).filter(Boolean); break;
        case 'source': {
          const bar = value.lastIndexOf('|');
          const url = (bar < 0 ? value : value.slice(bar + 1)).trim();
          if (!/^https?:\/\//i.test(url)) fail(n, 'a source needs a web address: source: Name | https://...');
          script.sources.push({ name: bar < 0 ? new URL(url).hostname : value.slice(0, bar).trim(), url }); break;
        }
        case 'note': script.notes.push(value); break;
        default: script[key.toLowerCase()] = value;
      }
      return;
    }

    const tag = /^\[(\w+)\]\s*(.*)$/.exec(line);
    if (tag) {
      const kind = tag[1].toLowerCase(); const rest = tag[2].trim();
      if (kind === 'icon') { if (!ICON_NAMES.includes(rest)) fail(n, `there is no icon "${rest}". Pick one of: ${ICON_NAMES.join(', ')}`); scene.icon = rest; return; }
      if (kind === 'face') { scene.face = true; return; }
      if (kind === 'from') { if (!scene.chart) fail(n, '[from] goes under a [chart] line and says whose numbers they are: [from] 1'); scene.chart.from = rest; return; }
      if (!SCENE_KINDS.includes(kind)) fail(n, `"[${tag[1]}]" is not a scene kind. Use one of: ${SCENE_KINDS.join(', ')}, face. A blank left in a script also looks like this, so fill it in.`);
      scene.kind = kind;
      if (VISUAL_KINDS.includes(kind)) { const wrong = readVisualTag(scene, kind, rest); if (wrong) fail(n, wrong); return; }
      const parts = rest.split('|').map((p) => p.trim());
      if (kind === 'number') { [scene.big, scene.label = ''] = parts; if (!scene.big) fail(n, '[number] needs the figure: [number] 971 | reports in 2025'); }
      if (kind === 'quote') { scene.label = rest; }
      if (kind === 'image') { scene.image = rest; if (!rest) fail(n, '[image] needs a file name'); }
      if (kind === 'clip') { scene.clip = rest; if (!rest) fail(n, '[clip] needs a file name'); }
      if (kind === 'compare') { if (parts.length !== 2) fail(n, '[compare] needs two column names: [compare] Text codes | App codes'); scene.columns = parts; }
      return;
    }
    const bullet = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line);
    if (bullet) { const sign = /^\((ok|v|x|!)\)\s+(.+)$/i.exec(bullet[1].trim()); scene.items.push(sign ? sign[2] : bullet[1].trim()); scene.marks.push(sign ? MARK[sign[1].toLowerCase()] : ''); return; }
    scene.narration += (scene.narration ? ' ' : '') + line;
  });

  script.scenes.forEach((s, i) => { if (!s.kind) s.kind = s.items.length ? 'points' : s.face ? 'face' : i === 0 ? 'title' : 'statement'; });
  return script;
}

export function validateScript(script) {
  const problems = [];
  if (!script.title) problems.push('it has no "title:" line');
  if (script.title.length > LIMITS.title) problems.push(`the title is ${script.title.length} characters and YouTube allows ${LIMITS.title}`);
  if (/[<>]/.test(script.title)) problems.push("YouTube doesn't allow < or > in a title");
  if (!script.scenes.length) problems.push('it has no scenes ("## Heading")');
  script.scenes.forEach((s, i) => {
    const where = `scene ${i + 1} ("${s.heading.slice(0, 40)}")`;
    if (!s.narration.trim()) problems.push(`${where} has no spoken text`);
    if (s.heading.length > LIMITS.heading) problems.push(`${where}: the heading is over ${LIMITS.heading} characters`);
    if (VISUAL_KINDS.includes(s.kind)) problems.push(...visualProblems(s, script).map((p) => `${where}: ${p}`));
    if (s.kind !== 'chart' && s.items.length > LIMITS.items) problems.push(`${where} has ${s.items.length} bullets and ${LIMITS.items} fit on screen`);
    for (const item of s.items) if (item.length > LIMITS.item) problems.push(`${where}: a bullet is over ${LIMITS.item} characters`);
    if (['points', 'steps'].includes(s.kind) && !s.items.length) problems.push(`${where} is [${s.kind}] but has no "- " lines`);
    if (s.face && ['compare', 'image', 'clip'].includes(s.kind)) problems.push(`${where}: a [${s.kind}] scene has no room for a [face]`);
    if (s.kind === 'compare' && (!s.items.length || s.items.some((x) => x.split('|').length !== 2))) problems.push(`${where}: each [compare] line needs both sides: - left | right`);
    if (/\[[^\]]{3,}\]|\b(?:lorem ipsum|TODO|TBD)\b/i.test(`${s.heading} ${s.items.join(' ')} ${s.narration}`)) problems.push(`${where} still has a blank to fill in`);
  });
  if (problems.length) throw new UserError(`This script can't be made into a video yet: ${problems.join('; ')}.`, 'bad_script');
  return script;
}

// A script file as it lies on the disk, in the bot's own format or as plain text. text: always in the
// bot's own format. left: the lines of plain text that aren't read out loud. changed: you moved its parts.
export function openScript(file) {
  if (!fs.existsSync(file)) throw new UserError(`There is no script file at ${file}`, 'no_script'); const name = path.basename(file); const bytes = fs.readFileSync(file); const raw = decode(bytes); if (!raw.trim()) throw new UserError('This file is empty.', 'bad_script');
  if (isMarked(raw)) return { text: raw, script: parseScript(raw, name), plain: false, left: [], changed: false, bytes }; const { script, left } = plainScript(raw, name); const kept = keptParts(bytes); const text = kept ?? formatScript(script); return { text, script: parseScript(text, name), plain: true, left, changed: kept !== null, bytes };
}
export function readScript(file) {
  const script = validateScript(openScript(file).script);
  for (const s of script.scenes) {
    if (!['image', 'clip'].includes(s.kind)) continue;
    const name = s[s.kind]; s[`${s.kind}File`] = path.resolve(path.dirname(file), name);
    if (!fs.existsSync(s[`${s.kind}File`])) throw new UserError(`The ${s.kind === 'clip' ? 'video' : 'picture'} ${name} isn't beside the script (looked in ${path.dirname(file)})`, 'no_image');
  }
  return script;
}

const oneLine = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

export function formatScript(script) {
  const out = [`title: ${oneLine(script.title)}`, `description: ${oneLine(script.description)}`, `tags: ${script.tags.map(oneLine).join(', ')}`];
  if (script.thumbnail) out.push(`thumbnail: ${oneLine(script.thumbnail)}`);
  for (const s of script.sources) out.push(`source: ${oneLine(s.name).replace(/\|/g, '/')} | ${s.url}`);
  for (const n of script.notes) out.push(`note: ${oneLine(n)}`);
  for (const s of script.scenes) {
    out.push('', `## ${oneLine(s.heading)}`);
    const extra = { number: `${s.big} | ${s.label}`, quote: s.label, image: s.image, clip: s.clip, compare: (s.columns ?? []).join(' | ') }[s.kind] ?? '';
    if (VISUAL_KINDS.includes(s.kind)) out.push(...writeVisualTag(s).map(oneLine));
    else if (s.kind !== 'face') out.push(`[${s.kind}] ${oneLine(extra)}`.trim());
    if (s.face) out.push('[face]');
    if (s.icon) out.push(`[icon] ${s.icon}`);
    (s.items ?? []).forEach((item, i) => out.push(`- ${s.kind === 'points' ? SIGN[s.marks?.[i]] ?? '' : ''}${oneLine(item)}`));
    out.push(oneLine(s.narration));
  }
  return `${out.join('\n')}\n`;
}

// Sentences are the unit for voice, captions and timing.
export function sentences(text) {
  const parts = []; let start = 0;
  const abbreviation = /(?:\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|Inc|Ltd|Jr|Sr|No|e\.g|i\.e|a\.m|p\.m|U\.S|U\.K)\.|\b[A-Z]\.)$/;
  const boundary = /[.!?]+["')\]”’]*(?=\s+["'(“‘]?[A-Z0-9$])/g;
  for (const m of text.matchAll(boundary)) {
    const end = m.index + m[0].length;
    if (abbreviation.test(text.slice(start, end))) continue;
    parts.push(text.slice(start, end).trim()); start = end;
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}
