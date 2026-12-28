// What a found clip may be used for: its license, and whether it could make somebody look
// like something they aren't. A stranger or a company next to a crime story says something
// false about them, and the free licenses forbid it. The owner's own files aren't judged here.
const LICENSE = {
  pexels: { kind: 'free', name: 'Pexels License', url: 'https://www.pexels.com/license/' },
  pixabay: { kind: 'free', name: 'Pixabay Content License', url: 'https://pixabay.com/service/license-summary/' },
  nasa: { kind: 'public', name: 'NASA media guidelines', url: 'https://www.nasa.gov/nasa-brand-center/images-and-media/' },
};
export const siteLicense = (source) => LICENSE[source];

// Only what lets you earn with a cut version, and doesn't ask for the whole video to be given
// away on the same terms. So not NC, not ND and not SA, and nothing that isn't clear.
export function openLicense(name = '', url = '') {
  const n = String(name).toLowerCase().replace(/[\s_]+/g, '-'); const u = String(url).toLowerCase().trim(); if (/\b(?:nc|nd|sa)\b|noncommercial|noderiv|sharealike|fair-use|gfdl/.test(`${n} ${u.replace(/[/-]/g, ' ')}`)) return null;
  const web = /^(?:https?:)?\/\/(?:www\.)?creativecommons\.org\/(licenses\/by\/([\d.]+)|publicdomain\/(zero|mark)\/([\d.]+)|licenses\/publicdomain)/.exec(u);
  if (web?.[2]) return { kind: 'by', name: `CC BY ${web[2]}`, url: `https://creativecommons.org/licenses/by/${web[2]}/` };
  if (web) return { kind: 'public', name: web[3] === 'zero' ? 'CC0' : 'Public domain', url: web[3] ? `https://creativecommons.org/publicdomain/${web[3]}/${web[4]}/` : '' }; if (u && !/wikipedia\.org|wikimedia\.org/.test(u)) return null;
  const by = /^cc-by-([1-4]\.\d)$/.exec(n); if (by) return { kind: 'by', name: `CC BY ${by[1]}`, url: `https://creativecommons.org/licenses/by/${by[1]}/` };
  if (/^(?:cc0|cc-zero)(?:-1\.0)?$/.test(n)) return { kind: 'public', name: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' }; return /^(?:public-domain|pd|pd-[a-z-]+)$/.test(n) ? { kind: 'public', name: 'Public domain', url: '' } : null;
}

// Stories where a stranger's face or a company's name would look like an accusation.
const TOUCHY = /\b(?:scam\w*|fraud\w*|fake\w*|crim(?:e|es|inals?)|thie(?:f|ves)|theft|steal\w*|stole\w*|rob(?:s|bed|bery|bers?)?|hack(?:s|ed|ers?|ing)?|phish\w*|swindl\w*|launder\w*|ransom\w*|extort\w*|blackmail\w*|kidnap\w*|arrest\w*|jail\w*|prison\w*|bail|sentenced|convict\w*|guilty|indict\w*|charged with|lawsuits?|sued|sues|victims?|murder\w*|kill\w*|died|dies|dead|deaths?|suicid\w*|assault\w*|abus\w*|rap(?:e|ed|ist)|violen\w*|shoot(?:ing|er)s?|terror\w*|traffick\w*|drugs?|addict\w*|overdos\w*|drunk\w*|cancer|disease\w*|diagnos\w*|depress\w*|mental|hiv|aids|std|bankrupt\w*|foreclos\w*|in debt|evict\w*|homeless\w*|cheat\w*|liars?|corrupt\w*|brib\w*|ponzi|rug ?pulls?|spy(?:ing|ware)?|stalk\w*|porn\w*|prostitut\w*|escort|malware|virus(?:es)?|exploit\w*|breach\w*|deepfakes?|impersonat\w*|con artists?|cult)\b/i;
export const touchy = (text) => TOUCHY.test(text);
// One crime story makes all of its scenes one: "Picking a code word" is about the scam too.
export function touchyScenes(script) { const hits = script.scenes.map((s) => touchy(`${s.heading} ${(s.items ?? []).join(' ')} ${s.narration}`)); const all = Boolean(script.careful) || touchy(`${script.title} ${script.description}`) || hits.filter(Boolean).length >= hits.length * 0.4; return hits.map((h) => h || all); }

const PEOPLE = /\b(?:m[ae]n|wom[ae]n|males?|females?|lad(?:y|ies)|guys?|boys?|girls?|child(?:ren)?|kids?|bab(?:y|ies)|toddlers?|teen\w*|people|persons|couples?|famil(?:y|ies)|friends?|mothers?|fathers?|moms?|dads?|parents?|grand\w+|seniors?|elderly|old(?:er)? (?:person|adult)s?|adults?|teams?|colleagues?|cowork\w*|staff|crowds?|audience|students?|teachers?|doctors?|nurses?|patients?|lawyers?|judges?|police(?:m[ae]n|wom[ae]n)?|officers?|cops?|soldiers?|prisoners?|inmates?|workers?|engineers?|astronauts?|scientists?|business ?(?:m[ae]n|wom[ae]n|people|person)|entrepreneurs?|customers?|models?|actors?|actress|singers?|dancers?|athletes?|players?|faces?|facial|portraits?|selfies?|smil\w*|laugh\w*|cry(?:ing)?|sad|angry|happy|worried|interviews?|speech|speak(?:s|er|ing)|vlog\w*|influencers?|president|senators?|bride|groom|asian|african|european|hispanic|muslim|blonde?|beard\w*|hijab)\b/i;
const SOMEBODY = /\b(?:person|someone|somebody|user|hackers?|hands?|fingers?|using|holding|talking|calling|texting|typing|writing|walking|working|sitting|standing|looking|wearing|counting|signing|paying|shopping|driving|reading)\b/i;
const FACELESS = /\b(?:hands?|fingers?|silhouettes?|faceless|anonymous|from behind|back view|hooded)\b/i;
// 0 nobody, 1 somebody but likely only hands or a back, 2 a face can be in it, or it doesn't say.
export function faceRisk(c) { const t = c.words ?? ''; if (PEOPLE.test(t)) return FACELESS.test(t) && !/\b(?:faces?|facial|portraits?|selfies?|smil\w*|interviews?|crying|child(?:ren)?|kids?)\b/i.test(t) ? 1.5 : 2; if (SOMEBODY.test(t)) return FACELESS.test(t) ? 1 : 1.5; return t.split(/\s+/).filter((w) => w.length > 2).length < 2 ? 2 : 0; }

const BRANDS = /\b(?:apple (?:logo|store|watch|inc)|iphones?|ipads?|macbooks?|imacs?|samsung|google|gmail|facebook|instagram|whatsapp|tiktok|twitter|snapchat|telegram|youtube|netflix|spotify|linkedin|reddit|discord|amazon|ebay|microsoft|xbox|playstation|nintendo|paypal|venmo|cash ?app|zelle|stripe|visa|mastercard|american express|western union|moneygram|coinbase|binance|kraken|robinhood|trezor|metamask|opensea|blackrock|jp ?morgan|wells fargo|bank of america|citibank|hsbc|goldman|barclays|walmart|costco|starbucks|mcdonald'?s?|coca[- ]?cola|pepsi|nike|adidas|gucci|disney|tesla|spacex|boeing|toyota|ford|bmw|mercedes(?:-benz)?|audi|porsche|ferrari|lamborghini|uber|lyft|airbnb|fedex|dhl|ups truck|openai|chatgpt|nvidia|intel|logos?|trademark\w*|brand(?:ed|s)?|advert\w*|commercial)\b/i;
export const brandIn = (c) => BRANDS.test(c.words ?? '');
export const SPACE = /\b(?:space(?:craft|flight|ship)?|nasa|planets?|mars|moon|lunar|jupiter|saturn|venus|galax(?:y|ies)|stars?|solar|sun|orbit\w*|satellites?|rockets?|astronom\w*|telescopes?|asteroids?|comets?|nebula\w*|black holes?|hurricanes?|earth|climate|cosmic|cosmos|universe)\b/i;
const MONEY = /\b(?:crypto\w*|bitcoin|xrp|ethereum|tokens?|coins?|nfts?|invest\w*|stocks?|trading|traders?|wallets?)\b/i;
// NASA's name must not look like a recommendation, least of all for crypto.
export const nasaFits = (text, scriptText) => SPACE.test(text) && !MONEY.test(scriptText) && !touchy(scriptText);

// Why a clip can't go on this scene, or null. "eyes" means its picture gets looked at too.
export function refuse(c, { careful, eyes = false }) {
  if (!c.license) return 'license'; if (brandIn(c)) return 'brand'; if (c.source === 'nasa' && faceRisk(c) > 1) return 'people'; if (!careful) return null; const risk = faceRisk(c); if (c.source === 'nasa') return 'people'; return risk > (eyes ? 1.5 : 1) ? 'people' : null;
}
// The same question once the picture was seen. "seen" comes from footage-eyes.js.
export function refuseSeen(seen, { careful }) { if (!seen) return null; if (seen.brand || seen.watermark) return 'brand'; if (careful && seen.face) return 'people'; return seen.fits === 0 ? 'no match' : null; }
