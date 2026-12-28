// What a script is about, in subjects. A look names its subjects in `tags`, and these are the
// words that give each of them away. A tag that isn't here counts when that very word is said.
// Two words that belong together are joined with _.
export const SUBJECTS = {
  crypto: 'bitcoin btc xrp ethereum eth ledger coin token blockchain stablecoin defi nft altcoin satoshi coinbase binance cryptocurrency wallet seed_phrase',
  security: 'hacker hacked hack password passkey scam phishing malware ransomware breach thief stolen steal lock vault secure protect sim_swap two_factor login fraud firewall',
  privacy: 'private tracking tracker vpn encrypted encryption surveillance spy anonymous metadata personal_data data_broker cookie browser',
  money: 'bank cash saving budget debt loan mortgage tax income salary insurance credit retirement pension wealth dollar trust estate llc afford pay bill',
  finance: 'market stock invest investor investing trade trader trading price bond fund etf interest_rate inflation fed economy crash bull bear portfolio profit',
  news: 'breaking today announced announcement report update headline election president senate court ruling government minister yesterday latest',
  law: 'lawyer lawsuit judge court legal contract will estate probate police rights',
  ai: 'chatgpt gemini claude model neural robot machine_learning artificial_intelligence algorithm automation chatbot agent',
  tech: 'computer phone software hardware app device internet network chip server cloud laptop android iphone windows gadget',
  coding: 'code program developer python javascript linux terminal github api script bug database programming',
  hardware: 'circuit chip processor gpu cpu motherboard solder battery sensor radio antenna electronics arduino raspberry',
  science: 'scientist experiment theory atom molecule chemistry biology physics research laboratory evolution gene energy particle',
  physics: 'quantum particle wave gravity photon electron relativity light energy',
  space: 'planet star galaxy moon mars rocket nasa orbit universe telescope astronaut asteroid cosmos black_hole solar_system',
  history: 'ancient century war empire king queen roman egypt medieval revolution civilization archaeology museum',
  faith: 'god jesus bible prayer pray church gospel christian prophecy prophet scripture faith spiritual pastor psalm lord holy',
  food: 'recipe cook cooking bake baking kitchen meal dinner breakfast flavor ingredient bread chef eat restaurant soup',
  health: 'doctor sleep heart blood disease diet exercise vitamin symptom medicine brain body stress anxiety pain hospital',
  wellness: 'calm mindfulness meditation breathe breathing relax habit therapy peace gratitude yoga',
  nature: 'forest animal bird tree ocean garden river mountain weather climate plant wildlife farm soil flower storm',
  home: 'house garage roof yard furniture clean cleaning kitchen homestead',
  building: 'build builder tool wood drill repair fix install wiring plumbing diy workshop concrete paint measure solar generator',
  cars: 'car engine truck tire driver brake vehicle mechanic motor garage tow',
  family: 'kid child children parent mother father baby grandparent family marriage wife husband home',
  education: 'school teacher student lesson learn study exam class college homework math grammar explained',
  crafts: 'craft sew knit scrapbook handmade paper origami draw drawing',
  sport: 'team game football basketball soccer coach score league player match championship race boxing',
  fitness: 'workout muscle gym training strength run running lift protein cardio',
  music: 'song album band guitar singer concert beat rapper melody studio',
  games: 'gaming gamer xbox playstation nintendo console minecraft level boss esports',
  movies: 'film movie actor netflix cinema director scene series episode trailer',
  stories: 'story mystery disappeared secret night happened true_crime legend ghost told',
  travel: 'trip flight hotel passport beach airport vacation destination tourist visit country city',
  business: 'company startup customer sell marketing brand employee boss manager product founder ceo client office',
  opinion: 'truth wrong believe opinion argue nobody should problem',
  fun: 'funny weird fact joke crazy laugh strangest meme',
  survival: 'emergency prepper prepare water shelter outage grid hurricane radio first_aid kit supplies',
  beauty: 'makeup skin hair fashion style dress outfit',
};
const STOP = new Set('the a an and or but of to in on for with your you it is are was be this that these those from at by as not no do does did how why what when who which can will just than then so if into out up about our we they them their his her its i my me have has had one two three more most very every all any some get make'.split(' '));
export const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') ? w.slice(0, -1) : w);
export const plainWords = (text) => (String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
export const keyWords = (text) => plainWords(text).filter((w) => w.length > 2 && !STOP.has(w));
const ready = Object.fromEntries(Object.entries(SUBJECTS).map(([name, list]) => { const all = list.split(' '); return [name, { single: new Set([name, ...all.filter((w) => !w.includes('_'))].map(stem)), long: all.filter((w) => w.includes('_')).map((w) => w.split('_').map(stem).join(' ')) }]; }));

// How strongly a script is about each subject, 0 to 1. The title, topic and tags count for more than what is said.
export function subjectsOf({ top = '', text = '' }) {
  const [a, b] = [top, text].map((t) => { const list = plainWords(t); const n = new Map(); for (const w of list) n.set(w, (n.get(w) ?? 0) + 1); return { n, line: ` ${list.join(' ')} ` }; }); const out = new Map();
  const hits = (list, longs) => { let sum = 0; for (const w of list) sum += Math.min(2, a.n.get(w) ?? 0) * 3 + Math.min(3, b.n.get(w) ?? 0); for (const p of longs) { if (a.line.includes(` ${p} `)) sum += 4; if (b.line.includes(` ${p} `)) sum += 2; } return sum; };
  for (const [name, { single, long }] of Object.entries(ready)) { const s = hits(single, long); if (s) out.set(name, s); }
  const most = Math.max(4, ...out.values()); for (const [k, v] of out) out.set(k, (v / (v + 3)) * (0.35 + 0.65 * v / most)); const word = (tag) => { const w = plainWords(tag); const s = w.length > 1 ? hits([], [w.join(' ')]) : STOP.has(tag) || (a.n.get(w[0]) ?? 0) * 3 + (b.n.get(w[0]) ?? 0) < 2 ? 0 : hits(w, []); return s ? (s / (s + 3)) * (0.35 + 0.65 * Math.min(1, s / most)) : 0; };
  return { get: (tag) => Math.max(out.get(tag) ?? 0, word(tag)) };
}
