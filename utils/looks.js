// The looks a video can have: which there are, their colors, and which one suits what. How one
// is drawn is in utils/looks/<id>.js, and utils/looks/stage.js does the measuring for all of them.
import { WHITE, contrast, fade, isColor, mix, on, readable } from './looks/kit.js';
import { UserError } from './logger.js';
import { SUBJECTS, subjectsOf } from './looks/subjects.js';
import { nameSeed } from './looks/vary.js';
import neural from './looks/neural.js';
import circuit from './looks/circuit.js';
import terminal from './looks/terminal.js';
import vault from './looks/vault.js';
import quantum from './looks/quantum.js';
import market from './looks/market.js';
import newsroom from './looks/newsroom.js';
import poster from './looks/poster.js';
import comic from './looks/comic.js';
import synth from './looks/synth.js';
import ink from './looks/ink.js';
import paper from './looks/paper.js';
import blueprint from './looks/blueprint.js';
import chalkboard from './looks/chalkboard.js';
import magazine from './looks/magazine.js';
import aurora from './looks/aurora.js';
import meadow from './looks/meadow.js';
import space from './looks/space.js';
import command from './looks/command.js';
import cipher from './looks/cipher.js';
import chain from './looks/chain.js';
import casefile from './looks/casefile.js';
import engraved from './looks/engraved.js';
import redacted from './looks/redacted.js';
import nightwatch from './looks/nightwatch.js';
import atlas from './looks/atlas.js';
import neon from './looks/neon.js';
import gameday from './looks/gameday.js';
import watercolor from './looks/watercolor.js';
import stained from './looks/stained.js';
import shapes from './looks/shapes.js';
import speedway from './looks/speedway.js';

export const LOOKS = Object.fromEntries([neural, circuit, terminal, vault, quantum, market, newsroom, poster, comic, synth, ink, paper, blueprint, chalkboard, magazine, aurora, meadow, space, command, cipher, chain, casefile, engraved, redacted, nightwatch, atlas, neon, gameday, watercolor, stained, shapes, speedway].map((l) => [l.id, l]));
export const LOOK_IDS = Object.keys(LOOKS);
export const COLOR_NAMES = ['back', 'main', 'second'];

/* colors: three come from the look or its owner, the rest is worked out from them */
// Black or white has to stand out well from the back color, so a middle gray is moved until it does.
function settle(back, least = 7.5) { const text = on(back); const away = text === WHITE ? '#000000' : '#ffffff'; for (let k = 0; k < 1; k += 0.03) { const c = mix(back, away, k); if (contrast(c, text) >= least) return c; } return away; }
export function paint(look, given = {}) {
  const { back, main, second } = { ...look.colors, ...given }; const bg = settle(back, look.least); const pole = on(bg); const text = look.text && contrast(look.text, bg) >= 8 ? look.text : mix(pole, main, pole === WHITE ? 0.05 : 0.08); const accent = main;
  // Art behind words uses only colors that this has pulled close enough to the back color.
  const hush = (c, least = 5.2) => { for (let k = 0; k < 1; k += 0.04) { const m = mix(c, bg, k); if (contrast(m, text) >= least) return m; } return bg; };
  const t = { id: look.id, back: bg, main, second, bg, text, accent, onAccent: on(accent), onSecond: on(second), dark: pole === WHITE, hush };
  t.panel = look.panel?.(t) ?? mix(bg, text, 0.07); t.line = look.line?.(t) ?? mix(bg, text, 0.18); t.onPanel = contrast(text, t.panel) >= 7 ? text : on(t.panel);
  // Words in a color of their own have to stand out from the art of this look too, not only from its back color.
  const grounds = [bg, ...(look.behind?.(t) ?? [])]; const clear = (c) => grounds.reduce((d, g) => readable(d, g, text, 5.2), c); t.muted = clear(mix(text, bg, 0.36)); t.hot = clear(accent); t.hot2 = clear(second); t.hotPanel = readable(accent, t.panel, t.onPanel, 5.4); t.hot2Panel = readable(second, t.panel, t.onPanel, 5.4); t.mutedPanel = readable(mix(t.onPanel, t.panel, 0.36), t.panel, t.onPanel); t.glow = fade(accent, 0.13);
  Object.assign(t, { capBack: bg, capText: text, capBlock: accent }, look.tune?.(t)); t.capHot ??= readable(accent, t.capBack, t.capText, 4.6); t.capLater ??= readable(mix(t.capText, t.capBack, 0.4), t.capBack, t.capText, 4.6); t.onCapBlock ??= on(t.capBlock); t.fonts = look.fonts; t.look = look; t.given = given; t.with = (c) => paint(look, c); return t;
}
export function cleanColors(raw) {
  if (raw === null || raw === undefined) return {}; if (typeof raw !== 'object' || Array.isArray(raw)) throw new UserError('Colors must look like #f6b73c.'); const out = {};
  for (const k of Object.keys(raw)) if (!COLOR_NAMES.includes(k)) throw new UserError('A look has three colors: back, main and second.'); for (const k of COLOR_NAMES) { if (raw[k] === undefined || raw[k] === null || raw[k] === '') continue; if (!isColor(raw[k])) throw new UserError(`The ${k} color must look like #f6b73c.`); out[k] = raw[k].toLowerCase(); } return out;
}
// "10151d-f6b73c-x" as it stands in a web address, x for the look's own.
export function colorsFrom(text) { const parts = String(text ?? '').split('-'); if (parts.length !== 3 || !parts.every((p) => p === 'x' || /^[0-9a-f]{6}$/i.test(p))) throw new UserError('Those colors can\'t be read. Pick them again.'); return cleanColors(Object.fromEntries(parts.map((p, i) => [COLOR_NAMES[i], p === 'x' ? null : `#${p}`]))); }

export const THEMES = Object.fromEntries(LOOK_IDS.map((id) => [id, paint(LOOKS[id])]));
// "auto" lets the bot pick. The pick needs the script, so it is made in the pipeline (see pickLook).
// Whatever is drawn before that, or without a script, uses this one.
export const AUTO = 'auto'; export const BASE = 'ink'; const real = (id) => (id === AUTO || id === undefined ? BASE : id); export const isLook = (id) => id === AUTO || Object.hasOwn(LOOKS, id);
export function needLook(id) { if (!Object.hasOwn(LOOKS, id)) throw new UserError(`theme "${id}" isn't one of: ${LOOK_IDS.join(', ')}`); return LOOKS[id]; }

// What the drawer needs, from the settings: the look by its id in "theme", your colors for it in
// "lookColors", and "accent", which is one main color for every look.
export function lookFor(settings) {
  const look = needLook(real(settings.theme)); if (settings.accent && !isColor(settings.accent)) throw new UserError('accent must look like #f6b73c'); const own = settings.lookColors; const mine = cleanColors(own && typeof own === 'object' && Object.hasOwn(own, look.id) ? own[look.id] : null); const given = { ...(settings.accent ? { main: settings.accent } : {}), ...mine };
  return Object.keys(given).length ? paint(look, given) : THEMES[look.id];
}
export const themeFor = lookFor;
// The colors that go with a video, so making it again later, or its thumbnail, looks the same
// even when the settings have changed since. Null: the look's own.
export function colorsOf(settings) { const id = needLook(real(settings.theme)).id; const mine = Object.hasOwn(settings.lookColors ?? {}, id) ? cleanColors(settings.lookColors[id]) : {}; const all = { ...(settings.accent ? { main: settings.accent } : {}), ...mine }; return Object.keys(all).length ? all : null; }
// The settings with the look a video was made in. An older video has no colors with it.
export function asMade(settings, { theme, colors } = {}) { const id = real(theme ?? settings.theme); return { ...settings, theme: id, ...(colors === undefined ? {} : { accent: '', lookColors: { [id]: colors ?? {} } }) }; }

/* for the page */
export function aboutLook(id, settings = {}) { const { name, blurb, group, colors } = needLook(id); const mine = Object.hasOwn(settings.lookColors ?? {}, id) ? settings.lookColors[id] : null; return { id, name, blurb, group, colors: { ...colors }, mine: mine && Object.keys(mine).length ? { ...mine } : null }; }
export const aboutLooks = (settings) => LOOK_IDS.map((id) => aboutLook(id, settings));
export function withColors(settings, id, raw) { needLook(id); const colors = cleanColors(raw); const next = { ...(settings.lookColors ?? {}) }; if (Object.keys(colors).length) next[id] = colors; else delete next[id]; return next; }

// The look that suits a kind of video. kind: news, explainer, mistakes, howto, story, reaction or
// compare. energy: calm, steady or high.
const FITS = {
  news: { calm: 'magazine', steady: 'newsroom', high: 'newsroom' }, explainer: { calm: 'aurora', steady: 'neural', high: 'poster' }, mistakes: { calm: 'chalkboard', steady: 'vault', high: 'comic' },
  howto: { calm: 'paper', steady: 'blueprint', high: 'poster' }, story: { calm: 'magazine', steady: 'space', high: 'synth' }, reaction: { calm: 'ink', steady: 'poster', high: 'comic' }, compare: { calm: 'ink', steady: 'circuit', high: 'market' },
};
export function lookForStyle({ kind, energy } = {}) { const row = Object.hasOwn(FITS, kind) ? FITS[kind] : FITS.explainer; return Object.hasOwn(row, energy) ? row[energy] : row.steady; }

/* the bot's own pick */
const KIND_SAYS = { news: 'it suits news', explainer: 'it suits an explainer', mistakes: 'it suits a video about mistakes', howto: 'it suits a how-to', story: 'it suits a story', reaction: 'it suits an opinion', compare: 'it suits a comparison' }; const TAG_SAYS = { ai: 'AI', fun: 'fun facts', building: 'building things', stories: 'a story', cars: 'cars', news: 'the news' };
const kindOf = (script) => { const n = (k) => script?.scenes?.filter((s) => s.kind === k).length ?? 0; const bad = script?.scenes?.flatMap((s) => s.marks ?? []).filter((m) => m === 'bad').length ?? 0; return bad > 1 ? 'mistakes' : n('compare') ? 'compare' : n('steps') ? 'howto' : null; };
// The looks of the last videos, newest first.
export const recentLooks = (videos = [], but = null) => videos.filter((v) => v.id !== but && v.details?.plan?.theme !== AUTO).map((v) => v.details?.theme ?? v.details?.plan?.theme).filter((id) => Object.hasOwn(LOOKS, id ?? '')).slice(0, 8);
// Which look suits a video: what it is about, what kind it is and how much energy it has, and not
// what the last four videos had. The same video with the same history always gets the same look.
// style: { kind, energy } when it is known. recent: look ids, newest first. lean: one to prefer, like
// the one a Trends row showed. Answers { id, name, why }.
export function pickLook({ title = '', topic = '', tags = [], text = '', script = null, style = {}, recent = [], settings = {}, lean = null, only = LOOK_IDS } = {}) {
  const said = script?.scenes?.map((s) => [s.heading, ...(s.items ?? []), s.narration].join(' ')).join(' ') ?? ''; const top = [title || script?.title, topic, ...(tags.length ? tags : script?.tags ?? [])].filter(Boolean).join(' '); const about = subjectsOf({ top, text: `${text} ${said}` }); const kind = Object.hasOwn(KIND_SAYS, style?.kind ?? '') ? style.kind : kindOf(script); const { energy } = style ?? {};
  const seen = recent.filter((id) => Object.hasOwn(LOOKS, id)); const banned = new Set(seen.slice(0, 4)); const off = new Set(Array.isArray(settings.looksOff) ? settings.looksOff : []); let ids = only.filter((id) => !banned.has(id) && !off.has(id)); if (!ids.length) ids = only.filter((id) => id !== seen[0]); if (!ids.length) ids = only;
  const last = LOOKS[seen[0]]; let best = null; for (const id of ids) {
    const look = LOOKS[id]; const list = (look.tags ?? []).map((tag, i) => ({ tag, s: about.get(tag) * Math.max(0.6, 1 - i * 0.07) })).sort((a, b) => b.s - a.s); const fits = look.suits ?? {}; const subject = (list[0]?.s ?? 0) * 6 + (list[1]?.s ?? 0) * 1.2; const suits = kind && fits.kinds?.includes(kind) ? 1.7 - fits.kinds.indexOf(kind) * 0.35 : 0;
    const score = subject + suits + (energy && fits.energy?.length ? (fits.energy.includes(energy) ? 1.2 : -0.8) : 0) + (id === lean ? 5 : 0) + (look.tags?.includes('any') ? 0.8 : 0) - (seen.slice(4).includes(id) ? 1.2 : 0) - (last && last.group === look.group ? 0.5 : 0) + (nameSeed(`${top}|${id}`) % 1000) / 1000;
    if (!best || score > best.score) best = { id, score, subject, suits, tag: list.find((x) => Object.hasOwn(SUBJECTS, x.tag) && x.s > list[0].s * 0.4)?.tag, word: list[0]?.tag };
  }
  const because = best.subject > 1.2 ? (best.tag ? `it's about ${TAG_SAYS[best.tag] ?? best.tag}` : `the script talks about "${best.word}"`) : best.suits > 0.5 ? KIND_SAYS[kind] : 'it goes with anything'; const { name } = LOOKS[best.id]; return { id: best.id, name, why: `${name}, because ${because}${last ? `, and your last video used ${last.name}` : ''}` };
}
