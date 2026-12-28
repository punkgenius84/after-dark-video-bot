// The [source] and [chart] lines of a script: reading them, writing them back, and what
// has to be right before anything is made. Getting the page or the prices comes later.
import { parseValue } from './charts/numbers.js';
import { COINS, coinCode } from './charts/prices.js';

export const VISUAL_KINDS = ['source', 'chart'];
export const CHARTS = ['bar', 'line', 'share', 'number', 'price'];
const DAYS = { day: 1, d: 1, week: 7, w: 7, month: 30, year: 365, y: 365 };
const WORDS = [8, 260]; const ROWS = { bar: [2, 8], share: [1, 5], line: [3, 60] };

export const HELP = {
  source: '[source] 1 | the exact words to zoom in on. 1 is the first "source:" line',
  chart: '[chart] bar | what the numbers are, then "- label | number" lines. Or: [chart] price | XRP | 90 days',
};

export function daysOf(text) { const m = /^(?:last\s+)?(\d{1,3})?\s*(day|d|week|w|month|year|y)s?$/i.exec(String(text ?? '').trim()); return m ? Number(m[1] ?? 1) * DAYS[m[2].toLowerCase()] : null; }

// Puts the line's meaning on the scene. Returns what is wrong with it, or nothing.
export function readVisualTag(scene, kind, rest) {
  const parts = rest.split('|').map((p) => p.trim());
  if (kind === 'source') {
    const n = Number(parts[0]); if (!/^\d{1,2}$/.test(parts[0]) || parts.length < 2) return `[source] needs the number of a source and the words on the page: ${HELP.source}`;
    scene.page = { n, words: parts.slice(1).join(' | ').replace(/^["“]\s*|\s*["”]$/g, '') }; return '';
  }
  const type = parts[0].toLowerCase(); if (!CHARTS.includes(type)) return `[chart] needs a type: ${CHARTS.join(', ')}. Like this: ${HELP.chart}`;
  const chart = { type, title: '', file: '', coins: [], days: 0, from: scene.chart?.from ?? '' }; scene.chart = chart;
  if (type === 'price') {
    chart.coins = (parts[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean); chart.days = daysOf(parts[2] ?? '90 days') ?? 0; return '';
  }
  if (type === 'number') { [scene.big, scene.label = ''] = parts.slice(1); scene.big ??= ''; return ''; }
  if (parts.length > 2 || /\.(?:csv|tsv|txt)$/i.test(parts.at(-1))) chart.file = parts.pop(); chart.title = parts.slice(1).join(' | '); return '';
}

export function writeVisualTag(scene) {
  if (scene.kind === 'source') return [`[source] ${scene.page.n} | ${scene.page.words}`];
  const c = scene.chart; const body = c.type === 'price' ? `price | ${c.coins.join(', ')} | ${c.days} days` : c.type === 'number' ? `number | ${scene.big} | ${scene.label}` : [c.type, c.title, c.file].filter(Boolean).join(' | ');
  return [`[chart] ${body}`, ...(c.from ? [`[from] ${c.from}`] : [])];
}

// "[from] 2" is the second source line. Anything else is shown as it is written.
export function fromSource(from, sources) { return /^\d{1,2}$/.test(from) ? sources[Number(from) - 1] ?? null : null; }
export const rowOf = (item) => { const bar = item.lastIndexOf('|'); return bar < 0 ? null : { label: item.slice(0, bar).trim(), cell: parseValue(item.slice(bar + 1)) }; };
export const sameUnit = (cells) => cells.every((c) => c.kind === cells[0].kind && c.sign === cells[0].sign && c.words.toLowerCase() === cells[0].words.toLowerCase());

export function visualProblems(scene, script) {
  const out = []; if (scene.face) out.push(`a [${scene.kind}] scene has no room for a [face]`);
  if (scene.kind === 'source') {
    const { n, words } = scene.page; const many = script.sources.length;
    if (!script.sources[n - 1]) out.push(many ? `it shows source ${n}, and the script has ${many} "source:" line${many === 1 ? '' : 's'}` : 'it needs a "source: Name | https://..." line at the top of the script');
    if (words.length < WORDS[0] || words.length > WORDS[1]) out.push(`the words to zoom in on must be ${WORDS[0]} to ${WORDS[1]} characters, copied exactly from the page`);
    if (scene.items.length) out.push('a [source] scene has no room for "- " lines'); return out;
  }
  const c = scene.chart; const { items } = scene; const nth = Number(c.from);
  if (/^\d{1,2}$/.test(c.from) && !script.sources[nth - 1]) out.push(`[from] ${c.from} is not one of its "source:" lines`);
  if (c.type === 'price') {
    if (!c.coins.length || c.coins.length > 3) out.push('a price chart shows 1 to 3 coins'); for (const name of c.coins) if (!coinCode(name)) out.push(`"${name.slice(0, 20)}" isn't a coin I have prices for. I have: ${Object.keys(COINS).join(', ').toUpperCase()}`);
    if (!(c.days >= 7 && c.days <= 730)) out.push('a price chart needs a length from 7 days to 2 years, like "90 days"'); if (items.length) out.push('a price chart gets its own numbers, so take out the "- " lines'); return out;
  }
  if (c.type === 'number') { if (!parseValue(scene.big)) out.push('it needs one number: [chart] number | $5 million | what it is'); if (items.length) out.push('a [chart] number scene has no room for "- " lines'); return out; }
  if (!c.title) out.push(`say what the numbers are: [chart] ${c.type} | Money lost to scams`); if (c.title.length > 90) out.push('the words after the chart type are over 90 characters');
  if (c.file) { if (items.length) out.push('it has a file and "- " lines. Use one of them'); if (!/^[^\\/:*?"<>|]+\.(?:csv|tsv|txt)$/i.test(c.file) || c.file.startsWith('.')) out.push('the file has to be a CSV beside the script, like "losses.csv"'); if (!c.from) out.push('say where the file\'s numbers come from: [from] FBI, 2025 report'); return out; }
  const rows = items.map(rowOf); rows.forEach((r, i) => { if (!r?.label || !r.cell) out.push(`line ${i + 1} must be "- label | number", and this isn't: "${items[i].slice(0, 40)}"`); }); if (out.length) return out;
  return [...out, ...rowProblems(c.type, rows.map((r) => r.cell))];
}

// The same checks for typed lines and for a file.
export function rowProblems(type, cells) {
  const out = []; const [least, most] = ROWS[type]; const known = cells.filter(Boolean);
  if (cells.length < least || (type !== 'line' && cells.length > most)) return [`a ${type} chart needs ${least} to ${most} lines, and this has ${cells.length}`]; if (known.length < Math.min(least, 2)) return [`a ${type} chart needs at least ${Math.min(least, 2)} numbers`];
  if (!sameUnit(known)) out.push('all its numbers must be the same kind, like all in dollars or all in percent');
  if (type === 'share') {
    if (known.some((c) => c.value < 0)) out.push('a share can\'t be below zero'); const sum = known.reduce((n, c) => n + c.value, 0); if (sum <= 0) out.push('the shares add up to nothing');
    if (known[0].kind === 'percent' && sum > 100.6) out.push(`its shares add up to ${Number(sum.toFixed(1))}%, which is more than the whole. Use a bar chart if they overlap`); if (known[0].kind !== 'percent' && known.length < 2) out.push('one share has to be a percent');
  }
  return out;
}

// What the fact check has to look at, on top of the scene's heading, lines and spoken text.
export const visualClaims = (scene) => (scene.kind === 'source' ? [scene.page.words] : scene.kind === 'chart' && scene.chart.title ? [scene.chart.title] : []);

/* the AI writer */
export const WRITER_KINDS = `source (shows the real web page and zooms in on a line. label = the number n of the source, big = 5 to 30 words copied exactly from that source, one sentence or part of one. Use it once or twice for the most important fact, and only for a source with a web address),
chart (big = bar, line, share or price; label = what the numbers are, in a few words; items = "name | number" with every number copied from the sources. bar: 2 to 8 items. line: 3 or more items with dates in order. share: parts of one whole in percent. price: daily crypto prices that are fetched for you, label = "XRP | 90 days", no items, and don't say any price unless a source has it). Don't use a chart when the sources don't have the numbers`;

// The writer answers with the fields every scene has. This turns them into the ones used here.
// The number of its first good source goes with a chart.
export function fromWriter(scene) {
  if (!VISUAL_KINDS.includes(scene.kind)) return scene; const next = { ...scene, face: false, icon: '' };
  const wrong = readVisualTag(next, scene.kind, scene.kind === 'source' ? `${scene.label.replace(/\D/g, '')} | ${scene.big}` : `${scene.big} | ${scene.label}`);
  if (scene.kind === 'source' || next.chart?.type !== 'number') { next.big = ''; next.label = ''; }
  if (next.chart?.file) { next.chart.title = [next.chart.title, next.chart.file].filter(Boolean).join(' | '); next.chart.file = ''; }
  return wrong ? simple(scene) : next;
}
export const plainScene = simple; // hoisted
function simple(scene) { const items = scene.items.map((x) => x.replace(/\s*\|\s*/g, ': ')).slice(0, 6); return { ...scene, page: undefined, chart: undefined, kind: items.length > 1 ? 'points' : 'statement', items: items.length > 1 ? items : [], marks: [], big: '', label: '' }; }
// A chart or page that the writer got wrong becomes a plain scene, so one slip doesn't cost the whole draft.
export const soften = (script) => ({ ...script, scenes: script.scenes.map((s) => (VISUAL_KINDS.includes(s.kind) && visualProblems(s, script).length ? simple(s) : s)) });
