// Finds "hey AI, show this" in what was said. A request is something that sounds like the
// name AND an action right after it, so "hey, AI scams are everywhere" isn't one.
import { endsSentence, low } from './words.js';

const HEY = /^(?:hey|hay|pay|hei|he|pey|hi|hate|hae|ay|a|they|may|day)$/; const NAME = /^(?:ai|aya|ayah|aye|aai|aon|ei|eyeai|ia)$/; const JOINED = /^(?:(?:hey|hay|pay|he|hate|h)a+i|aai|aaai)$/;
const ACTION = new Set('show put find give get pull play add quote zoom make use look throw drop bring display full chart graph insert search grab open place draw post pop overlay flash cut scratch cancel forget undo remove picture photo clip video number law statute'.split(' '));
// How a listener may write "put", "use", "give" and "want". Good enough to ask about, not to cut on.
const MISHEARD = new Set('but used gave won pet foot shows shown pulled finds'.split(' '));
const POLITE = new Set('please just now uh um ok okay so well go ahead and then quickly real quick'.split(' '));
const PAUSE = 0.85;
// What may still belong to a request after its first sentence: "Make it full screen."
const MORE = /^(?:(?:and |then |also )?(?:make|put|keep|leave|do) (?:it|that|this) (?:up |there )?(?:full|big|small|on|to|for|at)|(?:on|to) (?:the )?(?:left|right|top|side)|full ?screen|for (?:about )?\w+ seconds)/;
const OPTION = /^(?:and|then|also|make|put|keep|leave|do|it|that|this|up|there|full|screen|fullscreen|big|bigger|small|smaller|on|to|the|left|right|top|side|half|for|at|about|\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|seconds?|please)$/;

// A few loose words of the request that got a full stop of their own: "December 15th, 2023. Daily chart."
const LOOSE = /^(?:and )?(?:(?:a |the )?(?:daily|weekly|monthly|hourly)(?: price)?(?: charts?| candles?| view)?|(?:right )?(?:here|there)(?: please)?|please|thanks|thank you|zoom in(?: on (?:it|that|this))?|and quote it|quote it|real big|nice and big|on (?:the )?screen)$/;
// Where the action word stands after the name, or -1.
function action(words, from) {
  let i = from; for (let n = 0; n < 6 && words[i]; n += 1, i += 1) {
    const w = low(words[i].text); const next = low(words[i + 1]?.text ?? ''); if (POLITE.has(w) && n < 4) continue;
    if (/^(?:can|could|will|would)$/.test(w) && next === 'you') { i += 1; continue; } if (/^(?:i|we)$/.test(w) && /^(?:want|need|wanna|won)$/.test(next)) return i; if (/^(?:never)$/.test(w) && next === 'mind') return i; if (/^(?:a|the|full)$/.test(w) && ACTION.has(next)) return i;
    return ACTION.has(w) || MISHEARD.has(w) ? i : -1;
  } return -1;
}
const say = (words, a, z) => words.slice(a, z + 1).map((w) => w.text).join(' ');
export const isScratch = (text) => /^(?:scratch|cancel|forget|undo|never ?mind|remove|drop)(?: (?:that|this|it|the last (?:one|request|thing)|last (?:one|request)))?(?: (?:one|request|please))?[.!]?$/i.test(text.replace(/[,.!?]+/g, ' ').replace(/\s+/g, ' ').replace(/^(?:please|just|and|ok|okay|uh|um) /i, '').trim());

// words: [{ text, start, end }]. Answers [{ from, to, first, sure, end }]: "from" is the hey, "first"
// the action, "to" the last word of the request. sure: false means "AI, show ..." without a hey.
// end: 'stop', 'pause' or 'last' when it is clear where the request is over, 'open' when it isn't.
export function findRequests(words) {
  const out = []; const gap = (i) => words[i + 1].start - words[i].end;
  for (let i = 0; i < words.length; i += 1) {
    const w = low(words[i].text); const [b, c] = [low(words[i + 1]?.text ?? ''), low(words[i + 2]?.text ?? '')]; let name = -1; let sure = true;
    if (JOINED.test(w)) name = i; else if (HEY.test(w) && gapOk(i)) { if (w === 'a' && b === 'a' && c === 'i') name = i + 2; else if (b === 'a' && /^(?:i|eye)$/.test(c)) name = i + 2; else if (/^(?:aye|ay)$/.test(b) && /^(?:aye|ay|i)$/.test(c)) name = i + 2; else if (NAME.test(b)) name = i + 1; }
    else if (/^(?:ai|aai)$/.test(w) && (i === 0 || endsSentence(words[i - 1].text) || words[i].start - words[i - 1].end > 0.4)) { name = i; sure = false; }
    if (name < 0) continue; const first = action(words, name + 1); if (first < 0) continue;
    // Without the hey, only a clear order counts: "AI, show me" and not "AI makes" or "AI. Look, ...".
    const order = /^(?:show|put|find|pull|add|give)$/.test(low(words[first].text)); if (!sure && !(first === name + 1 ? order || /,$/.test(words[name].text) : order && /^(?:can|could|will|would|please)$/.test(low(words[name + 1].text)))) continue;
    if (MISHEARD.has(low(words[first].text)) || low(words[first + 1]?.text ?? '') === 'won') sure = false;
    let to = first; let end = 'open'; const most = Math.min(words.length - 1, first + 70);
    for (; to < most; to += 1) { const quiet = gap(to); if (to - first < 1 && !/^(?:fullscreen|scratch|cancel|undo)$/.test(low(words[to].text))) { if (quiet > 2.5) break; continue; } if (endsSentence(words[to].text)) { end = 'stop'; break; } if (quiet > PAUSE) { end = 'pause'; break; } }
    if (to === words.length - 1) end = 'last';
    while (end === 'stop' && words[to + 1] && gap(to) < 1.2) { if (!MORE.test(say(words, to + 1, to + 8).toLowerCase().replace(/[,.]/g, ''))) break; let z = to + 1; while (z < words.length - 1 && !endsSentence(words[z].text) && OPTION.test(low(words[z + 1].text)) && gap(z) < PAUSE) z += 1; while (z > to + 1 && /^(?:and|then|also|that|it|the|on|to|for)$/.test(low(words[z].text)) && !endsSentence(words[z].text)) z -= 1; to = z; if (to === words.length - 1) { end = 'last'; break; } }
    if (end === 'stop' && words[to + 1] && gap(to) < 1.2) { let z = to + 1; while (z < words.length - 1 && z < to + 5 && !endsSentence(words[z].text) && gap(z) < PAUSE) z += 1; if (LOOSE.test(say(words, to + 1, z).toLowerCase().replace(/[,.!]/g, ''))) { to = z; if (to === words.length - 1) end = 'last'; } }
    out.push({ from: i, to, first, sure, end }); i = to;
  }
  return out;
  function gapOk(i) { return !words[i + 1] || gap(i) < 0.9; }
}
export const requestText = (words, r) => say(words, r.first, r.to);

// Requests in what both listeners wrote. One that only the second heard is laid on the words of the first.
export function requestsIn({ words, timed = [] }) {
  const out = findRequests(words); const at = (t) => { let best = 0; words.forEach((w, i) => { if (Math.abs(w.start - t) < Math.abs(words[best].start - t)) best = i; }); return best; };
  for (const r of words.length ? findRequests(timed) : []) {
    const [a, z] = [timed[r.from].start, timed[r.to].end]; if (out.some((o) => words[o.from].start < z && words[o.to].end > a)) continue;
    const from = at(a); const to = Math.max(from, at(timed[r.to].start)); const first = Math.min(to, Math.max(from, at(timed[r.first].start))); out.push({ ...r, from, first, to, end: to === words.length - 1 ? 'last' : r.end });
  } return out.sort((x, y) => x.from - y.from);
}
