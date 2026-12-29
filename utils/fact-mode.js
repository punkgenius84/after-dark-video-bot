// How strict a video is about its facts, and which subjects can be written without a page.
//   auto  the bot decides: an everyday subject, like fixing a sink, may be written from what the AI
//         knows, without figures. News, money, health, law and anything dangerous needs a page.
//   on    every subject needs a page.
//   off   nothing about a subject or a script stops, skips or drops a video. Pages that fit are used.
//         Without one it is written as commentary: opinion, explaining, questions, what it would take.
// Either way the video says how it was written, so whoever approves it knows.
import { UserError } from './logger.js';

export const FACT_MODES = ['auto', 'on', 'off'];
export function factMode(value) { const v = value ?? 'auto'; if (!FACT_MODES.includes(v)) throw new UserError('The fact check can be auto, on or off.'); return v; }

const NEWS = /\b(?:breaking|news|announc\w*|just (?:happened|said|dropped|announced|confirmed)|yesterday|last (?:night|week|month|year)|arrest\w*|charged with|lawsuits?|sued|sues|hacked|breach\w*|leaked|banned|recall(?:s|ed)?|elections?|congress|senate|minister|parliament|killed|died|dies|shooting|earthquakes?|hurricanes?|says|said|accus\w*|alleg\w*|scandal|happened to|shutting down|shut(?:s)? down|rumou?rs?|wildfires?|erupt\w*|crash(?:es|ed|ing) (?:in|into|on)|who won|step(?:s|ped)? down|layoffs?|protest\w*|resign\w*)\b/i;
// Softer signs: somebody or something real, or recent. It looks for a page then, but with the check off it can go without.
const REAL = /\b(?:latest|this (?:week|month|year)|president|war|wars|predict\w*|prophe\w*|warns?|warned|claims?|claimed|release date|super bowl|world cup|explained why|exposed|strikes?|20[2-9]\d)\b/i;
const CARE = new RegExp(`\\b(?:${[
  'health\\w*|medic(?:al|ine|ines|ation|ations)|doctors?|diseases?|cancer|diabet\\w*|symptoms?|cures?|treatments?|pills?|drugs?|dos(?:e|es|age|ing)|vitamins?|supplements?|vaccin\\w*|pregnan\\w*|bab(?:y|ies)|diets?|fasting|weight loss|lose weight|blood|heart attack|pain|allerg\\w*|depress\\w*|anxiety|adhd|autis\\w*|suicid\\w*|detox\\w*|remed(?:y|ies)|heals?|healing|infect\\w*|virus(?:es)?',
  'money|invest\\w*|stocks?|crypto\\w*|bitcoin|btc|xrp|ethereum|eth|doge|litecoin|ltc|cardano|hbar|altcoins?|tokens?|coins?|wallets?|bank(?:s|ing)?|loans?|mortgages?|credit|debts?|tax(?:es)?|irs|insurance|retire\\w*|401k|inflation|interest rates?|fed|fdic|dollars?|income|profits?|refunds?|social security|medicare|benefits',
  'law|laws|legal|illegal|lawyers?|attorneys?|courts?|police|rights|contracts?|llc|trusts|living trust|wills|visas?|immigra\\w*|divorce|custody|evict\\w*',
  'scam\\w*|fraud\\w*|crim(?:e|es|inals?)|thie(?:f|ves)|theft|steal\\w*|stolen|identity|hackers?|hacking|malware|ransom\\w*|phish\\w*',
  'guns?|firearms?|ammo|ammunition|weapons?|explosi\\w*|fireworks?|bleach|ammonia|acids?|chemicals?|poison\\w*|toxic|mold|asbestos|gas (?:lines?|leaks?|stoves?|heaters?|pipes?)|propane|carbon monoxide|electric(?:al|ity)?|wiring|rewir\\w*|outlets?|breakers?|voltage|lithium|roof\\w*|chainsaws?|trees? (?:felling|removal|cutting)|airbags?|brakes?|jacks? stands?|climb\\w*|scuba|wild mushrooms?|forag\\w*|canning|botulism|car seats?|cribs?|child safety|seizures?|chok(?:e|es|ing)|cpr|first aid|emergenc(?:y|ies)|surviv\\w*',
  'polic(?:y|ies)|politic\\w*|vot(?:e|es|ing|ers?)|government|religio\\w*|racis\\w*|gender|abortion|climate|conspirac\\w*',
  // More from trying a few hundred real kinds of titles. A word too many only means that it looks for a page.
  'apnea|cholesterol|headaches?|migraines?|back (?:pain|problems?)|treat a|burns?|sciatica|nosebleeds?|stroke|melatonin|creatine|ozempic|quit smoking|vap(?:e|es|ing)|sober|panic attacks?|newborns?|infants?|toddlers?|ibuprofen|tylenol|aspirin|essential oils?|testosterone|hormon\\w*|menopause|keto|carnivore|(?:day|water|dry) fast|fasts?|belly fat|calories|lose \\d+ (?:pounds|lbs|kilos)|stop eating|kidneys?|liver|heart|brain|sleep (?:less|better|disorder)|raw milk|expired|sit out|food poisoning|ferment\\w*|(?:how to|to) can|pickl\\w*|dogs? (?:eat|ibuprofen)|cats? eat|fluoride|5g|tourniquets?',
  'pay off|save for|budget\\w*|salar(?:y|ies)|wages?|trad(?:e|es|ing|ers?)|forex|options|index funds?|etfs?|401|roth|ira|leas(?:e|es|ing)|rent(?:ers?|ing)?|landlords?|tenants?|realtors?|sell(?:ing)? your (?:house|home)|housing market|nfts?|solana|dogecoin|ripple|swift|blockchain|seed phrases?|private keys?|ledger|trezor|pyramid schemes?|side hustles?|passive income|get rich|make money|sim swaps?|passwords?|passkeys?|vpns?|privacy|tariffs?|prices?|econom\\w*|layoffs?|minimum wage|food stamps|medicaid|snap|fico|bankrupt\\w*|foreclos\\w*|repossess\\w*',
  'speeding|tickets?|pulled over|permits?|jury|patents?|copyright|hide assets|pick(?:ing)? a? ?locks?|lock ?picking|thermite|moonshine|cannons?|kni(?:fe|ves)|explod\\w*|homemade gun|jump start\\w*|car battery|tires?|highway|lift(?:ing)? a car|ceiling fans?|light (?:switch\\w*|fixtures?)|three way|wire|wires|garage door|springs?|water heaters?|pilot light|furnaces?|pressure washers?|(?:table|circular|miter) saws?|saws?|ladders?|cut(?:ting)? down|fires?|campfires?|deep fry\\w*|gasoline|space heaters?|generators?|wood stoves?|chimneys?|lead paint|pesticides?|herbicides?|rats?|purify|drinking water|smoke detectors?|torch|drain cleaners?|cleaning products|peroxide|swim\\w*|tornado\\w*|floods?|lightning|avalanche|hik(?:e|ing) alone|self defense',
  'safe|safely|safety|dangerous|teeth|tooth|dentist\\w*|moles?|ticks?|skin care|eczema|acne|tan|cysts?|dementia|alzheimer\\w*|abus\\w*|cheating|snor(?:e|ing)|posture|abs|alcohol|drinking|weed|cannabis|marijuana|(?:magic|psychedelic) mushrooms?|raw|sauna|hold your breath|backflips?|free solo|con artists?|dark web|anonymous|nuclear|bombs?|drones?|drain a pool',
  'iphones?|tesla|boeing|titanic|iran|israel|gaza|ukrain\\w*|russia\\w*|china|taiwan|north korea|trump|biden|harris|elon musk|holocaust|slavery|epstein|serial killers?|murder\\w*|missing|cults?|islam\\w*|muslims?|jew(?:s|ish)?|christian\\w*|catholic\\w*|bible|god|end times|prophec(?:y|ies)|trans|black people|black americans|white people|immigrants?|chemtrails?|flat earth|ufos?|aliens?|moon landing|land on the moon',
].join('|')})\\b`, 'i');

// 'news', 'care', 'real' or 'everyday'. A feel of news or a claim counts, whatever the words are. Two
// names in a row in a plain sentence, like Dana Reyes, mean it is about somebody.
export function levelOf(text, style = null) {
  const t = String(text ?? '').normalize('NFKC'); if (style?.kind === 'news' || style?.claim || NEWS.test(t)) return 'news'; const words = t.match(/[\p{L}][\p{L}'’]*/gu) ?? []; const capped = words.slice(1).filter((w) => /^\p{Lu}\p{Ll}/u.test(w)).length;
  if (words.length > 3 && capped <= words.length / 3 && /(?<=\p{Ll},? )\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+/u.test(t)) return 'real'; return CARE.test(t) ? 'care' : REAL.test(t) ? 'real' : 'everyday';
}
export const needsPage = (mode, level) => (mode === 'on' ? true : mode === 'off' ? false : level !== 'everyday');
// Whether the writer may use what it knows. Always with the check off. Else not when real pages about the subject were found, and never when a page is needed.
export const mayKnow = (mode, level, solid) => mode === 'off' || (!needsPage(mode, level) && !solid);
// Commentary: a subject the AI can't know the latest on, written anyway because the check is off.
export const isOpen = (mode, level) => mode === 'off' && level !== 'everyday';

export const WHY = { news: 'it\'s about something that happened or something somebody said, and the AI can\'t know that by itself', real: 'it\'s about something recent, or about a real person, company or product', care: 'it touches money, health, law, crime or safety' };
export const noPage = (level, mode) => `I found no page to take the facts from, and this one needs one because ${mode === 'on' ? 'your fact check is set to On' : WHY[level] ?? WHY.care}. ${mode === 'on' ? 'Set it to Automatic, or paste' : 'Paste'} the address of an article about it, or pick another subject.`;

// The line that goes with the finished video.
export function basisOf({ loose, sources, open = false }) {
  if (!loose) return null; const read = sources.filter((s) => s.text && s.kind !== 'prices'); const prices = sources.find((s) => s.text && s.kind === 'prices');
  if (open) return `Written ${read.length ? `as commentary, with ${read.length === 1 ? read[0].name : `${read.length} pages`} for background` : 'without a page, as commentary: opinion, questions and how things work'}.${prices ? ` The prices in it are real daily ones, from ${prices.name}.` : ''} What the AI says in it was not checked, so listen for anything that sounds wrong before you approve it.`;
  return read.length ? `Written from what the AI knows, with ${read.length === 1 ? read[0].name : `${read.length} pages`} for background. Listen for anything that sounds wrong before you approve it.` : 'Written without a page, from what the AI knows. No figure or claim in it was checked, so listen for anything that sounds wrong before you approve it.';
}
// With the check off, nothing is held up. What isn't backed is still counted, never hidden.
export function applyMode(facts, mode, { basis = null } = {}) {
  let next = basis ? { ...facts, basis } : facts; if (mode !== 'off') return next; const open = facts.figures.filter((f) => !['in source', 'your note'].includes(f.status)).length;
  return { ...next, off: true, needsReview: false, summary: `The fact check was off for this video.${open ? ` ${open === 1 ? 'One figure in it isn\'t' : `${open} figures in it aren't`} backed by a page and didn't come from you.` : ''}${facts.sourceNote ? ` ${facts.sourceNote}` : ''}` };
}
