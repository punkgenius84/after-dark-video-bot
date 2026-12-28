// "eighteen U S C thirteen forty three" as "18 usc 1343". People say long numbers in pairs,
// and the listener sometimes writes them out in words.
const UNITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 }; const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }; const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const ORDER = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };
const known = (w) => Object.hasOwn(UNITS, w) || Object.hasOwn(TEENS, w) || Object.hasOwn(TENS, w);

// A run of number words, as people say them: "thirteen forty three" is 1343, "five hundred" is 500.
function run(words) {
  let text = ''; let i = 0; const two = () => { const w = words[i]; if (Object.hasOwn(TENS, w)) { i += 1; const u = UNITS[words[i]]; if (u) { i += 1; return TENS[w] + u; } return TENS[w]; } if (Object.hasOwn(TEENS, w)) { i += 1; return TEENS[w]; } if (Object.hasOwn(UNITS, w)) { i += 1; return UNITS[w]; } return null; };
  while (i < words.length) {
    if (words[i] === 'point' || words[i] === 'dot') { text += '.'; i += 1; while (i < words.length) { const n = two(); if (n === null) break; text += String(n); } continue; }
    let n = two(); if (n === null) { i += 1; continue; } if (words[i] === 'hundred') { i += 1; if (words[i] === 'and') i += 1; n *= 100; const more = i < words.length && known(words[i]) ? two() : 0; n += more ?? 0; } text += String(n);
  } return text;
}
export function digits(text) {
  // Hyphens between number words only, so "twenty-one" splits and "sim-swap" stays.
  const parts = String(text).replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?=[a-z])/gi, '$1 ').split(/(\s+)/); const out = []; let now = [];
  const close = () => { if (!now.length) return; const tail = []; while (now.length && ['and', 'point', 'dot', ' '].includes(now.at(-1).trim() || ' ')) tail.unshift(now.pop()); const words = now.map((w) => w.trim()).filter(Boolean).map((w) => w.toLowerCase().replace(/[,.]+$/, '')); const end = /[,.]+$/.exec(now.at(-1) ?? '')?.[0] ?? ''; if (words.length) { if (words.length === 1 && Object.hasOwn(UNITS, words[0]) && ['oh'].includes(words[0])) out.push(now.join('')); else out.push(run(words) + end); } out.push(...tail); now = []; };
  parts.forEach((p, i) => {
    const w = p.toLowerCase().replace(/[,.]+$/, ''); if (!p.trim()) { if (now.length) now.push(p); else out.push(p); return; } const next = parts[i + 2]?.toLowerCase().replace(/[,.]+$/, '') ?? '';
    if (Object.hasOwn(ORDER, w)) { const tens = now.map((x) => x.trim()).filter(Boolean).at(-1); if (tens && Object.hasOwn(TENS, tens.toLowerCase()) && ORDER[w] < 10) { while (now.length && now.at(-1).trim().toLowerCase() !== tens.toLowerCase()) now.pop(); now.pop(); close(); out.push(`${TENS[tens.toLowerCase()] + ORDER[w]}th`); return; } close(); if (['first', 'second', 'third'].includes(w)) out.push(p); else out.push(`${ORDER[w]}th${/[,.]+$/.exec(p)?.[0] ?? ''}`); return; }
    if (known(w) || (now.length && (w === 'hundred' || ((w === 'point' || w === 'dot' || w === 'and') && known(next))))) { if (w === 'and' && now.map((x) => x.trim()).filter(Boolean).at(-1)?.toLowerCase() !== 'hundred') { close(); out.push(p); return; } now.push(p); if (/[,.]$/.test(p)) close(); return; }
    close(); out.push(p);
  }); close(); return out.join('');
}
export { SCALES };
