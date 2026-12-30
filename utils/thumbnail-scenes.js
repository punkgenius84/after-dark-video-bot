// Thumbnails with a real-looking object in them: a coin breaking, a falling chart, a judge's hammer.
// The pictures were made ahead of time (scripts/thumbs) and come with the bot, so no PC has to draw them.
// Here one is picked by what the video is about, and the words are set beside it.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { coverImage } from './draw.js';
import { face } from './looks/kit.js';
import { paths } from './config.js';
import { UserError } from './logger.js';

const FAMILY = face('Anton-Regular', '"Agent Display"'); const CAPS = 0.86; // how tall its capitals are, next to its size
const FILLS = { hot: ['#ff8a3c', '#ff2b2b', '#a80716'], gold: ['#fff0a8', '#ffc02e', '#c97a00'], blue: ['#c9f6ff', '#35c3ff', '#0a63d8'], green: ['#d8ffb0', '#4be04b', '#0d8a35'] }; const WHITE = ['#ffffff', '#ffffff', '#cfd3da'];

/* what there is, and what it is for */
const DOWN = /\b(?:crash\w*|collaps\w*|over|dead|dies|dying|dump\w*|plung\w*|fall\w*|fell|drop\w*|tank\w*|los[et]\w*|losing|loss\w*|sell-?off|bear\w*|burn\w*|broke\w*|break(?:s|ing)?|worst|bubble|panic|ruin\w*|wip\w+ out|zero|bottom\w*|recession|depression|bad news|trouble|warning|danger\w*|scam\w*|fraud\w*|st[eo]l\w*|hack\w*|drain\w*|ban(?:s|ned)?|den(?:y|ied|ies)|end of|the end)\b/i;
const UP = /\b(?:ris(?:e|es|ing)|rose|rall(?:y|ies|ied)|moon\w*|soar\w*|surg\w*|pump\w*|break-?out|all-time high|ath|bull\w*|climb\w*|jump\w*|explod\w*|sky-?rocket\w*|gains?|win(?:s|ning)?|won|record high|approv\w*|good news|up \d|to \$\d[\d,.]*[kmb]?|buy(?:s|ing)?)\b/i;
export const moodOf = (words, title = '') => { for (const t of [words, title]) { const [d, u] = [DOWN.test(t), UP.test(t)]; if (d !== u) return d ? 'down' : 'up'; if (d) return 'down'; } return 'even'; };
const COINS = [['XRP', /\bxrp\w*|\bripple\b/i], ['BTC', /\bbtc\b|\bbitcoins?\b/i], ['ETH', /\beth\b|\bethereum\b|\bether\b/i], ['SOL', /\bsolana\b|\bSOL\b/], ['CRYPTO', /\bcrypto\w*|\baltcoins?\b|\bstablecoins?\b|\btokens?\b|\bcoins?\b|\bdefi\b|\bblockchain\w*/i], ['USD', /\bdollars?\b|\bmoney\b|\bcash\b|\bdebts?\b|\binflation\b|\bfed\b|\bfederal reserve\b|\bpay ?checks?\b|\bpensions?\b|\bretire\w*|\bbanks?\b|\brich\b|\bwealth\w*/i]];
const SCENES = {
  gavel: { name: 'Court', tone: 'gold', of: /\bcourts?\b|\bjudges?\b|\blaw(?:s|suits?|yers?)?\b|\bsu(?:e|es|ed|ing)\b|\blegal\w*|\bsec\b|\btrials?\b|\bverdicts?\b|\bguilty\b|\bprison\b|\bjail\w*|\barrest\w*|\bcongress\w*|\bsenat\w*|\bregulat\w*|\bban(?:s|ned)?\b|\bjustice\b|\brul(?:ing|ed)\b|\bbills?\b|\b(?:genius|clarity) act\b/i },
  phone: { name: 'Scam call', tone: 'hot', of: /\bphones?\b|\bcalls?\b|\bcaller\w*|\btexts?\b|\btext messages?\b|\bsms\b|\bsim\b|\bsim[- ]?swap\w*|\bcarriers?\b|\bscam\w*|\bimpost\w*|\bvoice clon\w*|\bnumbers?\b/i },
  vault: { name: 'Vault', tone: 'gold', of: /\bvaults?\b|\bbanks?\b|\bbanking\b|\bsavings?\b|\bgold\b|\bsilver\b|\breserves?\b|\bcustod\w*|\bfdic\b|\bestates?\b|\binherit\w*|\b(?:living|family) trusts?\b|\bsafe\b|\bdeposits?\b|\bcash\b|\bwealth\w*/i },
  chip: { name: 'Chip', tone: 'blue', of: /\bquantum\b|\bqubits?\b|\bcomputers?\b|\bcomputing\b|\bchips?\b|\bprocessors?\b|\bai\b|\bartificial intelligence\b|\bchatgpt\b|\brobots?\b|\btech\w*|\bgadgets?\b|\bsoftware\b|\bpcs?\b|\bdata\b/i },
  laptop: { name: 'Hacked', tone: 'hot', of: /\bhack\w*|\bmalware\b|\bvirus\w*|\bphish\w*|\bransom\w*|\bbreach\w*|\bleak\w*|\bcyber\w*|\be-?mails?\b|\bdrainers?\b|\bdeepfakes?\b|\bfraud\w*|\bspy\w*|\bdark web\b|\bcode\b|\bstole\w*|\bsteal\w*/i },
  padlock: { name: 'Padlock', tone: 'blue', of: /\block\w*|\bpasswords?\b|\bpasskeys?\b|\b2fa\b|\btwo[- ]factor\b|\bsecur\w*|\bprotect\w*|\bprivacy\b|\bprivate\b|\bencrypt\w*|\bvpns?\b|\bfirewalls?\b|\bidentity\b|\bshields?\b|\baccounts?\b|\bfreez\w*|\bfrozen\b/i },
  key: { name: 'Key', tone: 'gold', of: /\b(?:seed|recovery|secret|backup) (?:phrases?|words?)\b|\bseeds?\b|\bkeys?\b|\bwallets?\b|\bself[- ]custody\b|\bledger\b|\btrezor\b|\bsecrets?\b|\bunlock\w*|\baccess\b|\bopen(?:s|ed)?\b|\bhomes?\b|\bhouses?\b|\brent\w*/i },
  tools: { name: 'Gears', tone: 'gold', of: /\bfix\w*|\brepair\w*|\binstall\w*|\bset ?up\b|\btools?\b|\bbuil[dt]\w*|\bhow to\b|\bsteps?\b|\bengines?\b|\bcars?\b|\btrucks?\b|\bmechanic\w*|\bworks?\b|\bmachines?\b|\bfactor(?:y|ies)\b|\bmak(?:e|ing)\b|\bjobs?\b/i },
  bulb: { name: 'Light bulb', tone: 'gold', of: /\bscien\w*|\bphysic\w*|\bideas?\b|\btips?\b|\btricks?\b|\blearn\w*|\bexplain\w*|\benergy\b|\bpower\b|\belectric\w*|\bexperiments?\b|\bdiscover\w*|\bmyster\w*|\bwhy\b|\bwhat is\b|\blight\b|\bstud(?:y|ies)\b|\bfacts?\b/i },
  globe: { name: 'World', tone: 'blue', of: /\bworld\w*|\bglobal\w*|\bcountr(?:y|ies)\b|\bwars?\b|\bchina\b|\brussia\w*|\biran\w*|\beurope\w*|\bnations?\b|\binternational\b|\binternet\b|\bnews\b|\bmaps?\b|\btravel\w*|\bpeople\b|\bearth\b|\bpolitic\w*|\bpresident\b|\bbrics\b|\bbiblical\b|\bproph\w*/i },
  clock: { name: 'Alarm clock', tone: 'hot', of: /\bdeadlines?\b|\bminutes?\b|\bhours?\b|\bdays?\b|\btime\b|\bcountdown\b|\blast chance\b|\bbefore\b|\bsoon\b|\btoday\b|\btonight\b|\btomorrow\b|\blate\b|\bhurry\b|\b(?:january|february|march|april|june|july|august|september|october|november|december)\b|\b20\d\d\b|\bfinal\b/i },
  paper: { name: 'Paperwork', tone: 'hot', of: /\btax\w*|\birs\b|\bdocuments?\b|\bforms?\b|\bpaperwork\b|\brules?\b|\bcontracts?\b|\bllcs?\b|\binsur\w*|\bpolic(?:y|ies)\b|\bgovernment\b|\bcost basis\b|\bfiles?\b|\bofficial\w*|\bfees?\b|\bwills?\b(?= (?:and|or|kit))|\bpermits?\b/i },
};
const CHART = /\bprices?\b|\bmarkets?\b|\bcharts?\b|\binvest\w*|\bstocks?\b|\betfs?\b|\btrad(?:e|es|er|ers|ing)\b|\brates?\b|\binflation\b|\beconom\w*|\brecession\b|\bsupport\b|\bpercent\b|\d%|\$\d/i;
const FAMILY_OF = (id) => id.split('-')[0]; const fileOf = (id) => path.join(paths.root, 'assets', 'thumbs', `${id}.webp`); export const hasScenes = () => ALL.every((id) => fs.existsSync(fileOf(id)));
export const nameOf = (id) => { const [what, kind, coin] = id.split('-'); return what === 'coin' ? `${coin === 'USD' ? 'Dollar' : coin === 'CRYPTO' ? 'Crypto' : coin} coin` : what === 'chart' ? (kind === 'crash' ? 'Falling chart' : 'Rising chart') : SCENES[what].name; };
export const ALL = [...COINS.flatMap(([c]) => [`coin-break-${c}`, `coin-rise-${c}`]), 'chart-crash', 'chart-climb', ...Object.keys(SCENES)];

// Words that say little about a subject. They still help to rank the pictures, but one of them alone doesn't make a picture fit.
const LOOSE = /\b(?:numbers?|people|days?|time|minutes?|hours?|before|today|tonight|tomorrow|soon|late|final|open(?:s|ed)?|homes?|houses?|works?|how to|steps?|why|what is|light|facts?|mak(?:e|ing)|jobs?|built|build|tips?|tricks?|ideas?|power|learn\w*|explain\w*|data|news|world\w*|safe|access|secrets?|rules?|files?|forms?|accounts?|codes?|calls?|20\d\d|january|february|march|april|june|july|august|september|october|november|december|over|support|\$\d|\d%)(?=\W|$)/gi;
// The three that fit best, best first, and never two of the same thing. The words on the picture count
// most, then the title, then the headings. What is only said in passing counts a little.
export function scenesFor(script, words) {
  const title = script.title ?? ''; const [firmWords, firmTitle] = [words, title].map((t) => t.replace(LOOSE, ' ')); const mood = moodOf(words, title); const said = script.scenes.map((s) => s.narration).join(' '); const heads = script.scenes.map((s) => `${s.heading ?? ''} ${(s.items ?? []).join(' ')}`).join('. '); const every = (re, t) => (t.match(new RegExp(re.source, `${re.flags}g`)) ?? []).length;
  const score = (re) => (re.test(firmWords) ? 6 : re.test(words) ? 2.5 : 0) + (re.test(firmTitle) ? 4 : re.test(title) ? 1.5 : 0) + Math.min(3, every(re, heads)) + (re.test((script.tags ?? []).join(', ')) ? 1 : 0) + Math.min(3, every(re, said) * 0.4); const found = [];
  COINS.forEach(([coin, re], i) => { const n = score(re); if (n) found.push([`coin-${mood === 'down' ? 'break' : 'rise'}-${coin}`, n + (i < 4 ? 1.5 : i === 4 ? 0.5 : -1)]); }); const c = score(CHART); if (c) found.push([`chart-${mood === 'down' ? 'crash' : 'climb'}`, c - 0.5 + (mood === 'even' ? -1.5 : 0.5)]);
  for (const [id, s] of Object.entries(SCENES)) { const n = score(s.of); if (n) found.push([id, n]); }
  found.sort((a, b) => b[1] - a[1]); const out = []; for (const id of [...found.map(([x]) => x), ...(mood === 'down' ? ['clock', 'laptop', 'paper'] : ['bulb', 'globe', 'tools'])]) if (out.length < 3 && !out.some((x) => FAMILY_OF(x) === FAMILY_OF(id))) out.push(id); return out;
}

const testOf = (id) => { const [what, , coin] = id.split('-'); return what === 'coin' ? COINS.find(([c]) => c === coin)[1] : what === 'chart' ? CHART : SCENES[what].of; };
// Is the best one really about this? It is when the title or the words name its subject. A mention in the script, or a word like "time", isn't enough.
export const fits = (script, words) => testOf(scenesFor(script, words)[0]).test(`${words}. ${script.title ?? ''}`.replace(LOOSE, ' '));

/* the words */
const probe = createCanvas(8, 8).getContext('2d'); const widthOf = (t, size = 200) => { probe.font = `${size}px ${FAMILY}`; return probe.measureText(t).width; };
// Every way to break them over lines. Each line gets as big as it can, and a short word may be twice as big as a long line.
function lay(text, { width, height, max = 300 }) {
  const list = text.split(' '); const n = Math.min(list.length - 1, 9); let best = null;
  for (let cut = 0; cut < 2 ** n; cut += 1) {
    const lines = [list[0]]; for (let i = 1; i < list.length; i += 1) { if (i <= n && cut & (1 << (i - 1))) lines.push(list[i]); else lines[lines.length - 1] += ` ${list[i]}`; }
    let sizes = lines.map((l) => Math.min(max, width / widthOf(l) * 200)); const least = Math.min(...sizes); sizes = sizes.map((s) => Math.min(s, least * 1.9)); const fit = Math.min(1, height / sizes.reduce((a, s) => a + s, 0)); sizes = sizes.map((s) => Math.floor(s * fit)); const area = lines.reduce((a, l, i) => a + widthOf(l, sizes[i]) * sizes[i], 0); const small = Math.min(...sizes); const score = (small * 3 + Math.sqrt(area)) * (/^(?:the|a|an|is|to|of|in|on|and|what|how|why|your|my)$/i.test(lines[0]) ? 0.9 : 1); // a small word alone on top says nothing
    if (!best || score > best.score) best = { lines, sizes, score, size: small, height: sizes.reduce((a, s) => a + s, 0) };
  }
  return best;
}
// The loud line is the last one, in color, the way people do it on YouTube. One line alone is all color.
function drawWords(g, block, x, y, tone, align) {
  g.save(); g.lineJoin = 'round'; g.textBaseline = 'alphabetic'; g.textAlign = align; let at = y; const rows = block.lines.map((l, i) => { at += block.sizes[i]; return { l, s: block.sizes[i], at: at - block.sizes[i] * 0.09 }; }); const each = (draw) => rows.forEach((r, i) => { g.save(); g.font = `${r.s}px ${FAMILY}`; g.translate(x, r.at); g.transform(1, 0, -0.08, 1, 0, 0); draw(r, i === rows.length - 1); g.restore(); });
  each((r) => { g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 34; g.shadowOffsetY = 10; g.strokeStyle = '#060206'; g.lineWidth = Math.max(16, Math.min(26, r.s * 0.13)); g.strokeText(r.l, 0, 0); });
  each((r, loud) => { const f = g.createLinearGradient(0, -r.s * CAPS, 0, 0); const [a, b, c] = loud ? FILLS[tone] : WHITE; f.addColorStop(0, a); f.addColorStop(0.5, b); f.addColorStop(1, c); g.fillStyle = f; g.fillText(r.l, 0, 0); }); g.restore();
}

/* the picture */
export const leastScene = ({ W, H }) => Math.ceil(0.09 * Math.min(W, H) / CAPS); // a capital fills 9% of the picture, so it reads on a phone
const toneOf = (id) => { const [what, kind, coin] = id.split('-'); return what === 'coin' ? (kind === 'break' ? 'hot' : coin === 'BTC' || coin === 'USD' ? 'gold' : 'green') : what === 'chart' ? (kind === 'crash' ? 'hot' : 'green') : SCENES[what].tone; };
// scene: one of ALL. picture: one of your own instead, on the side where the object would be. made: one that
// was made for this video, laid out like a scene. Without words nothing is written or darkened for them.
function bare(g, im, { W, H, tall, own, fade }) {
  if (own || !tall) { coverImage(g, im, 0, 0, W, H, 1, 0.5, 0.4); return; } // a tall one keeps its object whole, in the middle, and fades out above and below
  const h = 1330; const y = (H - h) / 2; const s = Math.max(h / im.height, W / im.width); const w = W / s; const from = im.width > im.height ? Math.min(im.width - w, im.width * 0.725 - w / 2) : (im.width - w) / 2; g.drawImage(im, from, 0, w, h / s, 0, y, W, h); fade([0, y], [0, y + 230], [[0, 1], [1, 0]], [0, y - 1, W, 232]); fade([0, y + h - 230], [0, y + h], [[0, 0], [1, 1]], [0, y + h - 231, W, 233]);
}
export async function drawScene({ scene, picture = null, made = null, words = '', format = 'wide', strict = false, down = false }) {
  const tall = format === 'short'; const [W, H] = tall ? [1080, 1920] : [1280, 720]; const im = picture ?? made ?? await loadImage(fileOf(scene)); const tone = picture || made ? (down ? 'hot' : 'gold') : toneOf(scene); const canvas = createCanvas(W, H); const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; const fade = (from, to, stops, box) => { const f = g.createLinearGradient(...from, ...to); for (const [at, a] of stops) f.addColorStop(at, `rgba(4,3,7,${a})`); g.fillStyle = f; g.fillRect(...box); };
  g.fillStyle = '#040307'; g.fillRect(0, 0, W, H); const text = words.trim().toUpperCase(); if (!text) { bare(g, im, { W, H, tall, own: Boolean(picture), fade }); return { canvas, block: null }; } const box = tall ? { width: W - 130, height: 560, max: 330 } : { width: 570, height: 610 }; const wider = tall ? box : { width: W - 110, height: 430 }; const least = leastScene({ W, H }); let block = lay(text, box); let under = false;
  if (block.size < least && !tall) { block = lay(text, wider); under = true; } if (block.size < least && strict) throw new UserError('Those words are too long to read on a phone. Use fewer or shorter ones.', 'bad_words');
  if (tall) { // the object on top, its own floor and wall carried on behind the words
    const top = 1330; if (picture) coverImage(g, im, 0, 0, W, top, 1, 0.5, 0.4); else { const s = Math.max(top / im.height, W / im.width); const w = W / s; const from = made ? (im.width - w) / 2 : Math.min(im.width - w, im.width * 0.725 - w / 2); g.drawImage(im, from, 0, w, top / s, 0, 0, W, top); } fade([0, top - 430], [0, top], [[0, 0], [0.75, 0.86], [1, 1]], [0, top - 430, W, 432]); fade([0, 0], [0, 260], [[0, 0.55], [1, 0]], [0, 0, W, 260]); drawWords(g, block, W / 2, 1085 + (box.height - block.height) / 2, tone, 'center');
  } else {
    if (picture) { const x = under ? 0 : 430; coverImage(g, im, x, 0, W - x, H, 1, 0.5, 0.4); if (!under) fade([x, 0], [x + 380, 0], [[0, 1], [0.35, 0.8], [1, 0]], [x - 2, 0, 384, H]); fade([0, H * 0.4], [0, H], [[0, 0], [1, under ? 0.85 : 0.5]], [0, H * 0.4, W, H]); } else { if (made) { coverImage(g, im, 0, 0, W, H, 1, 0.5, 0.5); if (!under) fade([0, 0], [W * 0.55, 0], [[0, 0.72], [0.6, 0.4], [1, 0]], [0, 0, W * 0.55, H]); } else g.drawImage(im, 0, 0, W, H); if (under) fade([0, H * 0.3], [0, H], [[0, 0], [0.6, 0.72], [1, 0.85]], [0, H * 0.3, W, H]); }
    drawWords(g, block, 46, under ? H - 40 - block.height : (H - block.height) / 2, tone, 'left');
  }
  return { canvas, block };
}
