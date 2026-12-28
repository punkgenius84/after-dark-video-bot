// Puts what two listeners heard together. Whisper writes the words and gets numbers right,
// Parakeet says when each word was spoken. Nothing here listens, so all of it can be tested.
const low = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

// Parakeet answers in pieces of words with a time for each. "last" is when the last piece began.
// A comma or a full stop is written late, just before the next word, so its time doesn't count.
export function wordsOf(tokens, times) {
  const out = [];
  tokens.forEach((token, i) => { const t = token.replace(/^▁/, ' '); if (/^\s/.test(t) || !out.length) out.push({ text: t.trim(), at: times[i], last: times[i] }); else { out.at(-1).text += t; if (/[\p{L}\p{N}]/u.test(t)) out.at(-1).last = times[i]; } });
  return out.filter((w) => w.text);
}

function alike(a, b) {
  if (a === b) return 0; if (!a || !b) return 1; if (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))) return 0.3;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  const d = row[b.length] / Math.max(a.length, b.length); return d <= 0.4 ? d : 1.2;
}

// Which of Whisper's words is which of Parakeet's: the cheapest way to lay one list on the other.
function pairs(a, b) {
  const [n, m] = [a.length, b.length]; const cost = Array.from({ length: n + 1 }, () => new Float32Array(m + 1)); const how = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i += 1) { cost[i][0] = i * 0.7; how[i][0] = 1; } for (let j = 1; j <= m; j += 1) { cost[0][j] = j * 0.7; how[0][j] = 2; }
  for (let i = 1; i <= n; i += 1) for (let j = 1; j <= m; j += 1) { const c = [cost[i - 1][j - 1] + alike(a[i - 1], b[j - 1]), cost[i - 1][j] + 0.7, cost[i][j - 1] + 0.7]; const k = c.indexOf(Math.min(...c)); cost[i][j] = c[k]; how[i][j] = k; }
  const out = new Array(n).fill(null); let [i, j] = [n, m]; while (i > 0 || j > 0) { if (i > 0 && j > 0 && how[i][j] === 0) { i -= 1; j -= 1; if (alike(a[i], b[j]) < 1) out[i] = j; } else if (i > 0 && (j === 0 || how[i][j] === 1)) i -= 1; else j -= 1; } return out;
}

const endOf = (words, j, until) => Math.min(words[j].last + 0.28, words[j + 1]?.at ?? until);
// text: Whisper's sentence or sentences for one stretch. timed: Parakeet's words of the same stretch.
// Gives [{ text, start, end }]. When the two tell different stories, the one with the times wins.
export function together(text, timed, until) {
  const own = () => timed.map((w, j) => ({ text: w.text, start: w.at, end: endOf(timed, j, until) })); const list = String(text ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}$%&]/u.test(w)); if (!timed.length) return []; if (!list.length) return own();
  const match = pairs(list.map(low), timed.map((w) => low(w.text))); const sure = match.filter((m) => m !== null).length;
  // Whisper can loop, or make up a sentence in the quiet. Numbers are the one place where they should differ.
  if (sure < Math.min(list.length, timed.length) * 0.5 || list.length > timed.length * 1.6 + 4) return own();
  const out = list.map((w, i) => (match[i] === null ? { text: w } : { text: w, start: timed[match[i]].at, end: endOf(timed, match[i], until) }));
  for (let i = 0; i < out.length; i += 1) {
    if (out[i].start !== undefined) continue; let z = i; while (z < out.length && out[z].start === undefined) z += 1;
    // Words that only one of them has share the time in between, longer ones get more.
    const before = i ? match[i - 1] : -1; const after = z < out.length ? match[z] : timed.length; const from = before + 1 < after ? timed[before + 1].at : before >= 0 ? timed[before].last + 0.05 : timed[0].at; const to = Math.max(from + 0.05, after < timed.length ? timed[after].at : before + 1 < after ? endOf(timed, timed.length - 1, until) : until);
    if (before + 1 >= after && i) out[i - 1].end = Math.min(out[i - 1].end, from); const sum = out.slice(i, z).reduce((n, w) => n + w.text.length + 1, 0); let at = from; for (let k = i; k < z; k += 1) { out[k].start = at; at += (out[k].text.length + 1) / sum * (to - from); out[k].end = at; } i = z;
  }
  for (let i = 1; i < out.length; i += 1) { out[i].start = Math.max(out[i].start, out[i - 1].start + 0.01); out[i - 1].end = Math.max(out[i - 1].start + 0.01, Math.min(out[i - 1].end, out[i].start)); } out.at(-1).end = Math.max(out.at(-1).end, out.at(-1).start + 0.05); return out;
}

/* sentences */
const ABBREVIATION = /^(?:(?:[A-Za-z]\.)+|(?:Mr|Mrs|Ms|Dr|St|vs|etc|Inc|Ltd|Jr|Sr|No|Sec|Fig|approx)\.)$/i;
export const endsSentence = (word) => /[.!?]["')\]”’]*$/.test(word) && !ABBREVIATION.test(word.replace(/["')\]”’]+$/, '').replace(/^["'(“‘]+/, ''));
// Lines for captions and scenes: at a full stop, at a long breath, and where something was cut out.
export function linesOf(words, { breaks = new Set(), breath = 0.9, most = 34 } = {}) {
  const out = []; let now = []; const close = () => { if (now.length) out.push(now); now = []; };
  words.forEach((w, i) => {
    if (breaks.has(i)) close(); now.push(w); const next = words[i + 1]; if (!next) return; const gap = next.start - w.end;
    if ((endsSentence(w.text) && (gap > 0.12 || /^["'(“‘]?[A-Z0-9$]/.test(next.text))) || gap > breath || (now.length >= most && (gap > 0.25 || /[,;:]$/.test(w.text)))) close();
  }); close(); return out;
}
export { low };
