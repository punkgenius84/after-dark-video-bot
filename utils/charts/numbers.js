// Reads the numbers a chart is drawn from, exactly as they are written: "$1.2 billion",
// "45%", "1,202 reports". Nothing is guessed. What can't be read stops the job.
import { UserError } from '../logger.js';

const SCALE = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, b: 1e9, bn: 1e9, trillion: 1e12 };
const VALUE = /^([-−]?)([$€£]?)([-−]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)\s*(%|percent\b|thousand\b|million\b|billion\b|trillion\b|bn\b|[kmb]\b)?(?:\s+(\p{L}[^|]{0,23}))?$/iu;

// { value, kind: 'money' | 'percent' | 'number', sign, words, text } or null.
export function parseValue(text) {
  const shown = String(text ?? '').replace(/\s+/g, ' ').trim(); const m = VALUE.exec(shown); if (!m) return null;
  const unit = (m[5] ?? '').toLowerCase(); const percent = unit === '%' || unit === 'percent'; if (percent && m[2]) return null;
  const value = Number(m[4].replace(/,/g, '')) * (SCALE[unit] ?? 1) * (m[1] || m[3] ? -1 : 1); if (!Number.isFinite(value)) return null;
  return { value, kind: percent ? 'percent' : m[2] ? 'money' : 'number', sign: m[2] || '', words: (m[6] ?? '').trim(), text: shown };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const day = (y, m, d) => { const at = Date.UTC(y, m - 1, d); const back = new Date(at); return y >= 1900 && y <= 2100 && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? at : null; };
const monthOf = (name) => { const n = name.toLowerCase().replace(/\.$/, ''); const i = MONTHS.findIndex((m) => m === n || (n.length >= 3 && m.startsWith(n))); return i < 0 ? null : i + 1; };

// A label that is a date: 2025, Q1 2025, Mar 2025, March 4, 2025, 2025-03-04, 3/4/2025 (month first).
// Gives { at, step } with step saying how exact it is, or null when it is just a name.
export function parseDate(text) {
  const t = String(text ?? '').trim(); let m; let at = null; let step = 'day';
  if ((m = /^(\d{4})$/.exec(t))) { at = day(+m[1], 1, 1); step = 'year'; }
  else if ((m = /^Q([1-4])\s+(\d{4})$/i.exec(t))) { at = day(+m[2], m[1] * 3 - 2, 1); step = 'quarter'; }
  else if ((m = /^(\d{4})-(\d{1,2})$/.exec(t))) { at = day(+m[1], +m[2], 1); step = 'month'; }
  else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(t))) at = day(+m[1], +m[2], +m[3]);
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) at = day(+m[3], +m[1], +m[2]);
  else if ((m = /^([a-z]+\.?)\s+(\d{4})$/i.exec(t)) && monthOf(m[1])) { at = day(+m[2], monthOf(m[1]), 1); step = 'month'; }
  else if ((m = /^([a-z]+\.?)\s+(\d{1,2}),?\s+(\d{4})$/i.exec(t)) && monthOf(m[1])) at = day(+m[3], monthOf(m[1]), +m[2]);
  return at === null ? null : { at, step };
}
export const DAY = 86400000;
export const longDate = (at) => new Date(at).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
export const shortDate = (at, step = 'day') => new Date(at).toLocaleDateString('en-US', { timeZone: 'UTC', ...(step === 'year' ? { year: 'numeric' } : step === 'day' ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' }) });

// Money for one coin. Cheap coins need more digits, or the line and its label disagree.
export function price(v) { const a = Math.abs(v); const digits = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.1 ? 3 : Math.min(8, 2 - Math.floor(Math.log10(a || 1))); return `$${v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`; }
export const change = (from, to) => (to - from) / from * 100;
export const percent = (v, digits = Math.abs(v) < 10 ? 1 : 0) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(digits)}%`;

// Round steps for an axis: 1, 2, 2.5 or 5 times a power of ten, with the data inside.
export function niceTicks(low, high, want = 4) {
  if (low === high) { const pad = Math.abs(low) * 0.1 || 1; low -= pad; high += pad; }
  const raw = (high - low) / want; const power = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= raw * 0.999);
  const ticks = []; for (let i = Math.floor(low / step + 1e-9); ; i += 1) { ticks.push(Number((i * step).toPrecision(12))); if (i * step >= high - step * 1e-9) break; }
  return ticks;
}
// An axis label in the unit of the data. Digits follow the step, so two ticks never read the same.
export function tick(v, { kind, sign }, step) {
  const top = Math.abs(v); const [size, name] = step >= 1e9 || top >= 1e10 ? [1e9, 'B'] : step >= 1e6 || top >= 1e7 ? [1e6, 'M'] : step >= 1e3 && top >= 1e4 ? [1e3, 'K'] : [1, '']; const s = step / size;
  const digits = Math.max(0, Math.min(8, -Math.floor(Math.log10(s) + 1e-9) + (Number((s / 10 ** Math.floor(Math.log10(s) + 1e-9)).toPrecision(6)) % 1 ? 1 : 0)));
  const d = sign && !name && digits === 1 ? 2 : digits; return `${v < 0 ? '−' : ''}${sign ?? ''}${(top / size).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${name}${kind === 'percent' ? '%' : ''}`;
}

/* a file with numbers in it */
// Splits CSV text into rows. Commas, semicolons or tabs, with or without quotes.
export function csvRows(text) {
  const clean = text.replace(/^\uFEFF/, ''); const first = clean.split(/\r?\n/, 1)[0]; const count = (c) => first.split(c).length; const comma = [',', ';', '\t', '|'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean[i];
    if (quoted) { if (c === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c; continue; }
    if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === comma) { row.push(cell.trim()); cell = ''; } else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  row.push(cell.trim()); rows.push(row); return rows.filter((r) => r.some(Boolean));
}

// First column: names or dates. The next one to three columns: numbers.
// An empty cell is a gap in the line, never a zero.
export function readTable(text, name) {
  const rows = csvRows(text); if (rows.length > 5000) throw new UserError(`${name} has over 5,000 rows. Cut it down to what the chart should show.`, 'bad_chart');
  const head = rows.length && !rows[0].slice(1).some((c) => parseValue(c)) ? rows.shift() : null; const wide = Math.min(4, Math.max(0, ...rows.map((r) => r.length)));
  if (!rows.length || wide < 2) throw new UserError(`${name} needs at least two columns: a name or date, then a number. If it's an Excel file, use Save As and pick CSV.`, 'bad_chart');
  return Array.from({ length: wide - 1 }, (_, c) => ({ name: head?.[c + 1] || '', rows: rows.map((r, i) => {
    const cell = r[c + 1] ?? ''; if (!cell) return { label: r[0], cell: null }; const v = parseValue(cell);
    if (!v) throw new UserError(`${name}, row ${i + 1 + (head ? 1 : 0)}: "${cell.slice(0, 30)}" isn't a number I can read.`, 'bad_chart'); return { label: r[0], cell: v };
  }) }));
}
