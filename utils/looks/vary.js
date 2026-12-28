// What makes two videos in the same look differ, and two scenes in the same video. Everything
// here follows from one number, the video's variant, so the same video is always drawn the same.
// Without a variant (null, as in the samples) a look is drawn just as it was designed.
//
// A look can leave things out with `vary`: { title, list, number, compare, quote: the layouts it
// takes, by the names below; covers: names from COVERS in moves.js; side, moves, glow, tone: false }.
import { contrast, dice, on, rgb } from './kit.js';

export function nameSeed(text) { let h = 2166136261; for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; }
// The number for a video: from its title and the day it is made.
export const variantOf = (title, day = new Date()) => nameSeed(`${title}|${new Date(day).toLocaleDateString('en-CA')}`) % 1000000 + 1;

const shuffled = (list, r) => { const out = [...list]; for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
export const kindName = (kind) => (['title', 'statement', 'end', 'face'].includes(kind) ? 'title' : ['points', 'steps'].includes(kind) ? 'list' : kind);
export const LAYOUTS = { title: ['own', 'center', 'words', 'split', 'low'], list: ['rows', 'columns', 'cards', 'spot'], number: ['own', 'center', 'side', 'count'], quote: ['own', 'full'], compare: ['own', 'turned'] };

// Moves that belong together. A look's own move can be swapped for one of its kin.
const KIN = { rise: ['fall', 'peek', 'left'], fall: ['rise', 'slam', 'unroll'], left: ['rise', 'wipe', 'slide'], wipe: ['lift', 'slide', 'unroll'], lift: ['wipe', 'unroll', 'slide'], unroll: ['wipe', 'lift', 'fall'], slide: ['wipe', 'lift', 'left'], pop: ['slam', 'settle', 'flip'], slam: ['pop', 'fall', 'lift'], fade: ['rise', 'depth', 'peek'], depth: ['fade', 'rise', 'merge'], merge: ['depth', 'fade', 'flip'], flip: ['unroll', 'depth', 'lift'], settle: ['pop', 'fall', 'rise'], peek: ['rise', 'fade', 'lift'], type: ['wipe', 'unroll', 'type'] };
const WORDS = { pop: 'pop', slam: 'slam', flip: 'pop', settle: 'fall', merge: 'fade', depth: 'fade', fade: 'fade', type: 'fade', peek: 'rise' };
const LEAVE_KIN = { fade: ['sink', 'left', 'right'], still: ['fade', 'sink'], past: ['past', 'fade'], none: ['none'] };
const COVER_KIN = { Tech: ['shutters', 'blinds', 'corner'], Clean: ['sweep', 'corner', 'veil'], Bold: ['blinds', 'corner', 'iris'], Calm: ['veil', 'iris', 'sweep'] };

// Picks for one video. next(scene) gives the layouts to try for a scene, best first. took() keeps
// what it became, so the next scene of that kind gets another one.
export class Variety {
  constructor({ variant, look, set, tall, faces = {} }) { Object.assign(this, { variant, look, set, tall, faces, last: {}, side: null, cover: null }); const r = dice(variant); this.shift = Math.floor(r() * 45); this.order = Object.fromEntries(Object.entries(LAYOUTS).map(([k, list]) => [k, shuffled(list.filter((n) => look.vary?.[k]?.includes(n) ?? true), r)])); this.turn = {}; this.covers = shuffled(['own', 'own', ...(look.vary?.covers ?? COVER_KIN[look.group] ?? ['sweep', 'corner'])], r); }
  can(name, scene, face, picture) {
    const { tall } = this; const n = scene.items?.length ?? 0; const long = Math.max(0, ...(scene.items ?? []).map((x) => x.length)); const words = scene.heading.split(/\s+/).length;
    return { 'title:split': words > 3 && words < 13, 'title:low': !(scene.kind === 'end' && tall), 'title:words': words > 1 && words < 14, 'list:columns': !tall && n > 3 && n < 9 && long < 64, 'list:cards': n > 1 && n < 7 && (!tall || n === 2 || n > 3) && long < 70, 'list:spot': n > 1 && n < 9, 'number:side': !tall && !picture, 'number:count': /^\D{0,3}\d[\d.,]*\D{0,10}$/.test(scene.big ?? ''), 'quote:full': Boolean(scene.icon) && !face }[name] ?? true;
  }
  next(scene, index) {
    const kind = kindName(scene.kind); const face = Boolean(this.faces[index]); const r = dice(this.variant * 31 + index); const { look, set, tall } = this; const out = { cover: this.cover_(r, index), leave: set.leave };
    if (r() < 0.5) { const kin = LEAVE_KIN[set.leave] ?? [set.leave]; out.leave = kin[Math.floor(r() * kin.length)]; }
    const rolls = [r(), r(), r(), r(), r(), r()]; const moves = {}; if (look.vary?.moves !== false) ['row', 'label', 'head', 'cell', 'icon', 'quote'].forEach((k, i) => { const own = set.moves[k]; const kin = KIN[own]; if (kin && rolls[i] > 0.55 && !(k === 'head' && own === 'type')) moves[k] = kin[Math.floor((rolls[i] - 0.55) / 0.45 * kin.length)]; }); out.moves = moves;
    const sides = tall ? ['left', 'middle', 'right'] : ['left', 'right']; let side = sides[Math.floor(r() * sides.length)]; if (side === this.side && r() < 0.75) side = sides[(sides.indexOf(side) + 1) % sides.length]; out.side = look.vary?.side === false ? null : side;
    const order = this.order[kind]; if (!order?.length) return { ...out, layouts: [] }; const from = this.turn[kind] ??= 0; out.layouts = order.map((_, i) => order[(from + i) % order.length]).filter((n) => `${kind}:${n}` !== this.last[kind] && this.can(`${kind}:${n}`, scene, face, Boolean(scene.backdrop))); return out;
  }
  took(kind, name, side) { const k = kindName(kind); this.last[k] = `${k}:${name}`; if (side) this.side = side; const at = this.order[k]?.indexOf(name) ?? -1; if (at >= 0) this.turn[k] = at + 1; }
  // How one scene becomes the next. The look's own way comes up most.
  cover_(r, index) { if (!this.look.cover) return null; const name = this.covers[index % this.covers.length]; return name === 'own' ? null : name; }

  // What a layout changes in the look's own measures.
  settings(name, pick, scene) {
    const { set, tall } = this; const { side } = pick; const centered = set.align === 'center'; const icon = {}; if (side) { if (tall) icon.shortSide = centered && !['low', 'split'].includes(name) ? 'middle' : side; else if (set.icon.side !== 'top' || ['low', 'split'].includes(name)) icon.side = side; } const base = { leave: pick.leave, moves: { ...pick.moves }, icon }; const wide = Math.min(set.icon.wide, 330);
    const t = set.moves.title; const word = `words:${WORDS[t.replace('words:', '')] ?? 'rise'}`; const kind = kindName(scene.kind);
    if (kind === 'title') {
      if (name === 'own' && !t.startsWith('words:') && KIN[t] && dice(this.variant * 7 + scene.heading.length)() > 0.5) base.moves.title = KIN[t][this.variant % 3];
      if (name === 'center') Object.assign(base, { align: 'center', valign: 'middle', icon: { side: 'top', wide, room: 34, shortSide: 'middle' } }); if (name === 'words') Object.assign(base, { valign: 'middle', moves: { ...base.moves, title: word } });
      if (name === 'low') Object.assign(base, { align: 'left', valign: 'bottom', title: { max: Math.round(set.title.max * 1.12), short: Math.round(set.title.short * 1.08) } }); if (name === 'split') Object.assign(base, { align: 'left' });
    }
    if (kind === 'number' && name === 'center') Object.assign(base, { align: 'center', number: { side: 0 } }); if (kind === 'compare' && name === 'turned') base.align = centered ? 'left' : 'center'; return base;
  }
}

// The second color a touch warmer or cooler. Colors that were picked by hand stay as they are.
export function toned(theme, variant) {
  if (theme.given?.second || theme.look?.vary?.tone === false || !theme.with) return theme; const by = (variant % 5) - 2; if (!by) return theme; const [r, g, b] = rgb(theme.second).map((v) => v / 255); const a = by * 7 * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a);
  const m = [[0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928], [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283], [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072]];
  const second = `#${m.map((row) => Math.round(Math.min(1, Math.max(0, row[0] * r + row[1] * g + row[2] * b)) * 255).toString(16).padStart(2, '0')).join('')}`; return contrast(on(second), second) < 4.9 ? theme : theme.with({ ...theme.given, second });
}
