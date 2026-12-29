// Where a card goes on a video of you: never over a face, and as good as never over a body. If
// there is no such place while the card is up, the picture is split: you on one side, the card on the other.
import { lookAt } from './faces.js';
import { fitFor } from '../media-plan.js';

export const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const grow = (b, side, up, down) => ({ x: b.x - b.w * side, y: b.y - b.h * up, w: b.w * (1 + 2 * side), h: b.h * (1 + up + down) }); const around = (l) => { const x = Math.min(...l.map((b) => b.x)); const y = Math.min(...l.map((b) => b.y)); return { x, y, w: Math.max(...l.map((b) => b.x + b.w)) - x, h: Math.max(...l.map((b) => b.y + b.h)) - y }; };
const head = (f) => grow(f, 0.4, 0.6, 0.3); const holds = (p, f) => over(p, f) > f.w * f.h * 0.6;
export const captionStrip = ({ W, H }) => (H > W ? { x: 90, y: 1412, w: W - 180, h: 160 } : { x: 80, y: 866, w: W - 160, h: 176 });
// Someone whose face shows is a head and what is under it. The room beside a head is free, though
// it is inside the box that was found around the whole person.
export function bodies(seen) { return seen.flatMap((s) => { const faces = s.faces; return (s.people ?? []).flatMap((p) => { const f = faces.filter((x) => holds(p, x)).sort((a, b) => a.y - b.y)[0]; if (!f) return [p]; const top = f.y + f.h * 1.05; return top < p.y + p.h ? [{ x: p.x, y: top, w: p.w, h: p.y + p.h - top }] : []; }).concat(faces.filter((f) => !(s.people ?? []).some((p) => holds(p, f))).map((f) => ({ x: f.x - f.w * 0.9, y: f.y + f.h * 1.05, w: f.w * 2.8, h: f.h * 2.5 }))); }); }

const READ = ['source', 'chart', 'quote']; // these need room to be read
const sizesFor = (kind, tall) => (tall ? (kind === 'chart' ? [[1000, 640], [1000, 520]] : READ.includes(kind) ? [[1000, 640], [1000, 520], [1000, 430]] : ['image', 'clip'].includes(kind) ? [[1000, 562], [800, 450], [620, 349]] : [[1000, 430], [1000, 300]])
  : READ.includes(kind) ? [[1040, 700], [960, 600], [860, 540], [760, 600]] : ['image', 'clip'].includes(kind) ? [[1040, 585], [860, 484], [704, 396], [576, 324]] : [[900, 420], [700, 380], [560, 315]]);
const BODY = 0.06;
// The biggest free place for the whole time it is up. side: 'left', 'right' or 'top', when you said
// so. It never goes to the other side then. It gets smaller, or answers null and the picture is split.
const SMALL = [[480, 270]];
// The small size you can pick on the list: a corner of the picture, and still big enough to read.
const SMALLER = { read: [[640, 440], [580, 400], [520, 360]], show: [[576, 324], [480, 270], [400, 225]], tallRead: [[620, 460], [540, 400]], tallShow: [[620, 349], [480, 270]] };
const smallFor = (kind, tall) => SMALLER[tall ? (['image', 'clip'].includes(kind) ? 'tallShow' : 'tallRead') : ['image', 'clip'].includes(kind) ? 'show' : 'read'];
export function choose(seen, { W, H, kind, small = false, side = null, strips = [captionStrip({ W, H })] }) {
  const tall = H > W; const faces = seen.flatMap((s) => s.faces.map(head)); const under = bodies(seen); let best = null; const gap = tall ? 40 : 48; const high = tall ? 150 : gap; const low = Math.min(...strips.map((c) => c.y - 24), H - (tall ? 220 : gap)); const below = strips.length ? Math.max(...strips.map((c) => c.y + c.h)) + 24 : high;
  for (const [w, h] of small ? smallFor(kind, tall) : [...sizesFor(kind, tall), ...(side && !tall && ['image', 'clip'].includes(kind) ? SMALL : [])]) for (const x of [gap, (W - w) / 2, W - w - gap]) for (const y of [high, (high + low) / 2 - h / 2, low - h, below]) {
    const b = { x: Math.round(x), y: Math.round(y), w, h }; if (y < gap || y + h > H - (tall ? 200 : 20) || strips.some((c) => over(b, c))) continue; if (faces.some((f) => over(f, b) > 0)) continue; const body = Math.max(0, ...under.map((p) => over(p, b) / (w * h))); if (body > BODY) continue;
    const mid = b.x + w / 2; const wrong = side && !tall && (side === 'left' ? mid >= W * 0.5 : side === 'right' ? mid <= W * 0.5 : b.y > H * 0.3); if (wrong && side !== 'top') continue; const score = (w * h) / (W * H) * 1.6 - body * 3 - (!tall && Math.abs(mid - W / 2) < 60 ? 0.1 : 0) - (wrong ? 0.8 : 0); if (!best || score > best.score) best = { ...b, score };
  }
  return best && { x: best.x, y: best.y, w: best.w, h: best.h };
}
// One thing, about as big as your head, on the free wall beside it and never over your face. ratio:
// its width by its height. Without room there it gets smaller, then goes above, and only then to the
// other side, which is said on the list. where: the side it ended up on, seen from the front.
export function besideHead(seen, { W, H, ratio, side = null, strips = [captionStrip({ W, H })], shown = null }) {
  const faces = seen.flatMap((s) => s.faces); if (!faces.length) return null; const under = bodies(seen); const all = around(faces); const one = [...faces].sort((a, b) => a.h - b.h)[faces.length >> 1]; const clear = around(faces.map((f) => grow(f, 0.32, 0.5, 0.18))); const headH = one.h * 1.45; const tall = H > W; const edge = tall ? 36 : 40; const top = tall ? 140 : edge; const area = Math.min(headH * 0.94, H * (tall ? 0.26 : 0.44)); const best = {};
  for (const size of [1, 0.88, 0.76, 0.64, 0.54, 0.45]) {
    // The same feel of size for a round clock, a tall bottle and a wide sign.
    const s = area * size * Math.min(1.25, Math.max(0.8, 1 / Math.sqrt(Math.min(ratio, 1 / ratio)))); const [w, h] = ratio >= 1 ? [s, s / ratio] : [s * ratio, s]; if (Math.max(w, h) < 110) continue;
    const gap = Math.max(18, one.w * 0.16); const eye = all.y + all.h * 0.42;
    const spots = ['left', 'right'].flatMap((at) => [0, 0.5, 1, 1.6, 2.4].flatMap((out) => [0, -0.25, -0.5, 0.25, -0.8].map((up) => ({ at, x: at === 'left' ? clear.x - gap - w - out * gap * 2 : clear.x + clear.w + gap + out * gap * 2, y: eye - h / 2 + up * h, off: out * 0.04 + Math.abs(up) * 0.16 })))).concat(['left', 'right'].flatMap((at) => [0.1, 0.45].map((k) => ({ at, x: at === 'left' ? all.x + all.w * 0.3 - w - k * w : all.x + all.w * 0.7 + k * w, y: clear.y - gap * 0.6 - h, off: 0.42 + k * 0.1 }))), [-0.5, 0, 0.5].map((k) => ({ at: 'top', x: all.x + all.w / 2 - w / 2 + k * w, y: clear.y - gap - h, off: 0.5 + Math.abs(k) * 0.1 })));
    for (const p of spots) {
      const b = { x: Math.round(p.x), y: Math.round(Math.max(p.at === 'top' ? -1e4 : top, p.y)), w: Math.round(w), h: Math.round(h) }; if (b.x < edge || b.x + b.w > W - edge || b.y < top || b.y + b.h > H - (tall ? 260 : 40) || strips.some((c) => over(b, c)) || over(b, clear) > 0) continue; const body = Math.max(0, ...under.map((q) => over(q, b) / (w * h))); if (body > 0.12) continue;
      // Half on the wall and half on the blurred side looks pasted.
      const rim = shown && { x: shown.x - 26, y: shown.y, w: shown.w + 52, h: shown.h }; const inside = !shown ? 1 : over(b, rim) > 0 && over(b, shown) < b.w * b.h ? 0.5 : over(b, shown) > 0 ? 1 : 0; const torn = inside > 0.02 && inside < 0.98 ? 0.45 : 0; const score = size * 1.3 - p.off - body * 1.5 - torn; if (!best[p.at] || score > best[p.at].score) best[p.at] = { ...b, where: p.at, score };
    }
  }
  const order = side === 'left' ? ['left', 'top', 'right'] : side === 'right' ? ['right', 'top', 'left'] : side === 'top' ? ['top', null] : [null]; const pick = (k) => (k ? best[k] : Object.values(best).sort((a, b) => b.score - a.score)[0]); const got = order.map(pick).find(Boolean); return got ? { x: got.x, y: got.y, w: got.w, h: got.h, where: got.where } : null;
}
// What is said on the list when the side you asked for had no room.
export const sideNote = (asked, where) => (!asked || !where || asked === where || where === 'below' ? null : `There was no room ${asked === 'top' ? 'above you' : `on the ${asked}`}, so it goes ${where === 'top' ? 'above you' : `on the ${where}`}.`);
// You on one side, the card on the other, and the words under both. shown: the part of the picture that is really you, without the blurred sides.
export function split(seen, { W, H, side = null, strip = true, shown = { x: 0, y: 0, w: W, h: H } }) {
  const tall = H > W; const faces = seen.flatMap((s) => s.faces.map(head)); const all = faces.length ? faces : seen.flatMap((s) => s.people ?? []); const need = all.length ? around(all) : { x: shown.x + shown.w / 4, y: shown.y, w: shown.w / 2, h: shown.h }; const low = strip ? captionStrip({ W, H }).y - 26 : H; const you = tall ? { x: 0, y: 0, w: W, h: Math.round(low * 0.55) } : { x: side === 'left' ? W - 900 : 0, y: 0, w: 900, h: low }; const card = tall ? { x: 40, y: you.h + 36, w: W - 80, h: low - you.h - 50 } : { x: side === 'left' ? 48 : 944, y: 48, w: W - 900 - 92, h: low - 72 };
  const ratio = you.w / you.h; let h = Math.min(shown.h, shown.w / ratio); let w = h * ratio; let from; if (need.w <= w && need.h <= h) { const put = (at, size, a, z, want) => Math.max(a, Math.min(z - size, want - size / 2)); from = { x: put(0, w, shown.x, shown.x + shown.w, need.x + need.w / 2), y: put(0, h, shown.y, shown.y + shown.h, need.y + need.h * 0.8), w, h }; if (need.y < from.y) from.y = Math.max(shown.y, need.y); if (need.y + need.h > from.y + h) from.y = Math.min(shown.y + shown.h - h, need.y + need.h - h); return { box: card, you, piece: from }; }
  const s = Math.min(you.w / shown.w, you.h / shown.h); w = shown.w * s; h = shown.h * s; return { box: card, you: { x: you.x + (you.w - w) / 2, y: you.y + (you.h - h) / 2, w, h }, piece: { ...shown } };
}
// The captions move up while they would be over a face. At a sentence only, never in the middle of one.
export function captionMoves(seen, sentences, { W, H }) {
  const strip = captionStrip({ W, H }); const steps = [0]; for (let up = 40; strip.y - up > 60; up += 40) steps.push(up); let last = 0;
  return sentences.map((s) => { const faces = seen.filter((x) => x.t >= s.start - 1.1 && x.t <= s.end + 1.1).flatMap((x) => x.faces.map((f) => grow(f, 0.1, 0.1, 0.08))); const free = (up) => !faces.some((f) => over(f, { ...strip, y: strip.y - up }) > 0); last = free(0) ? 0 : free(last) ? last : steps.find(free) ?? 0; return { from: s.start, to: s.end, up: last }; });
}

// One card, with everybody who was seen while it is up.
export function placeOne(c, seen, { W, H, shown, captions, strips }) {
  let now = seen.filter((x) => x.t >= c.from - 0.55 && x.t <= c.to + 0.55); if (!now.some((x) => x.faces.length || x.people?.length)) now = seen.filter((x) => Math.abs(x.t - c.from) < 12); // you turned away, or it was too dark for a moment
  const o = { W, H, kind: c.scene.kind, side: c.ask.side ?? null }; const half = () => ({ ...c, where: H > W ? 'below' : o.side === 'left' ? 'left' : 'right', ...split(now, { ...o, strip: captions, shown }) }); if (c.ask.size === 'half') return half(); if (c.scene.thing && c.ask.got?.w) { const at = besideHead(now, { W, H, side: o.side, ratio: c.ask.got.w / c.ask.got.h, strips, shown }); if (at) { const { where, ...spot } = at; return { ...c, box: spot, where }; } } const box = choose(now, { ...o, strips, small: c.ask.size === 'small' }) ?? (c.ask.size === 'small' ? choose(now, { ...o, side: null, strips, small: true }) : null); return box ? { ...c, box, where: Math.abs(box.x + box.w / 2 - W / 2) < 60 ? 'top' : box.x + box.w / 2 < W / 2 ? 'left' : 'right' } : half();
}
// around: a preview of one card, so only that moment is looked at.
// cards: [{ ask, from, to, scene }]. Looks at the video while each card is up, and gives each its place.
export async function placeCards(cards, { file, w, h, format, seconds, sentences = [], captions = true, around: only = false, onProgress = () => {} }) {
  const [W, H] = format === 'short' ? [1080, 1920] : [1920, 1080]; const whole = fitFor({ w, h }, format) === 'whole'; const s = whole ? Math.min(W / w, H / h) : Math.max(W / w, H / h); const [dx, dy] = [(W - w * s) / 2, (H - h * s) / 2]; const map = (b) => ({ x: b.x * s + dx, y: b.y * s + dy, w: b.w * s, h: b.h * s, p: b.p }); const shown = { x: Math.max(0, dx), y: Math.max(0, dy), w: Math.min(W, w * s), h: Math.min(H, h * s) };
  const beside = cards.filter((c) => c.ask.full !== true); const spans = [...beside.map((c) => ({ from: Math.max(0, c.from - 0.5), to: Math.min(seconds, c.to + 0.5), fps: 4, people: true })), ...(only ? [] : [{ from: 0, to: seconds, fps: 1, people: false }])]; const seen = (await lookAt(file, spans, { w, h, onProgress })).map((x) => ({ t: x.t, faces: x.faces.map(map), people: x.people?.map(map) ?? null }));
  const moves = captions ? captionMoves(seen, sentences, { W, H }) : []; const strip = captionStrip({ W, H }); const upAt = (t) => (moves.findLast((m) => t >= m.from - 0.05) ?? moves[0])?.up ?? 0;
  const placed = cards.map((c) => (c.ask.full === true ? c : placeOne(c, seen, { W, H, shown, captions, strips: captions ? [...new Set([upAt(c.from), ...moves.filter((m) => m.from < c.to && m.to > c.from).map((m) => m.up)])].map((up) => ({ ...strip, y: strip.y - up })) : [] })));
  // Next to you, or with the whole frame taken, the captions are in their own place.
  const plain = placed.filter((c) => c.you || !c.box); return { cards: placed, whole, seen, shift: moves.some((m) => m.up) ? (t) => (plain.some((c) => t >= c.from && t < c.to) ? 0 : upAt(t)) : null };
}
