// Lays out one scene. All measuring is done here, for every look, so text can't end up off the
// screen whatever a look does with it. A look only says how the parts are drawn and how they move.
//
// A picture or video behind or beside the words: give the scene a `backdrop` before the painter gets the script.
//   scene.backdrop = { image: '/full/path.jpg' }                      a still, with a slow drift
//   scene.backdrop = { clip: '/full/path.mp4', loop: true, from: 3 }  a video, starting 3 seconds in
//     place: 'behind' (usual) fills the frame, 'beside' takes the half without words (not for a comparison)
//     focus: [0.5, 0.4]  the part of a still that matters most, 0 to 1 from the left and the top
//     own: { start, end, slow, whole, sides }  a piece of a clip, as ClipReader takes it (utils/clips.js)
// The look's own background isn't drawn then. Its cards, marks, captions and progress line are, on
// top. The shade comes by itself: a still is measured, and a clip is shaded as if it could turn white.
// Every kind of scene takes one, except a picture, a clip and a talking face that fill the frame already.
//
// Layouts (`pick`) come from vary.js, and the look's own is used when one doesn't fit. A look that
// wants to lay a scene out itself puts a function in `scenes`; it is used for the layout "own".
import { loadImage } from '@napi-rs/canvas';
import { FONT, SIGNS, clamp, coverImage, dice, disc, drawIcon, drawLines, fit, glyph, on, roundBox, sprite, swing, ease, textWidth, wrap } from './kit.js';
import { bulletTimes } from '../timeline.js';
import { ClipReader } from '../clips.js';
import { keyWords } from './subjects.js';
import { PANE, backPart } from '../footage-look.js';
import { UserError } from '../logger.js';
import { isVisual, visualOnStage } from '../visuals.js';

// What a look can leave out.
export const PLAIN = {
  align: 'left', valign: 'middle', icon: { side: 'right', wide: 430, short: 300 }, title: { max: 138, short: 124, leading: 1.1, caps: false }, head: { max: 78, short: 84, leading: 1.12, caps: false },
  list: 'rows', row: { gap: 22, max: 148, short: 180, badge: 68, size: 52, pad: 28 }, number: { max: 280, short: 240 }, quote: { max: 98, short: 88 }, compare: { gap: 30 }, rule: { space: 34, before: true },
  moves: { icon: 'float', rule: 'grow', title: 'rise', head: 'rise', row: 'left', figure: 'pop', label: 'rise', quote: 'rise', column: 'rise', cell: 'rise', card: 'rise' }, pace: 0.45, leave: 'fade',
};
export const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b ?? {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof a[k] === 'object' ? merge(a[k], v) : v; return out; };

// A picture of yours shown whole has a soft copy of itself behind it, dark enough to stay back.
const softCopy = (picture, W, H) => sprite(Math.round(W / 24) * 2, Math.round(H / 24) * 2, (g, w, h) => { g.filter = 'blur(4px)'; coverImage(g, picture, -12, -12, w + 24, h + 24); g.filter = 'none'; g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, 0, w, h); });

export class Stage {
  constructor({ painter, scene, time, index, theme, set, cover, tight = false, pick = null, from = 0 }) {
    const { W, H, tall, captions, faces, endLine, textless } = painter; const { look } = theme;
    Object.assign(this, { W, H, tall, theme, look, set, tight, pick, layout: 'own', scene, time, index, textless, endLine, painter, parts: [], count: painter.script.scenes.length, rand: dice(index + 11) });
    const m = set.side?.[tall ? 'short' : 'wide'] ?? (tall ? 80 : 130); const top = tall ? set.top?.short ?? 250 : set.top?.wide ?? 130; const bottom = tall ? set.bottom?.short ?? 1400 : captions ? set.bottom?.wide ?? 850 : 950;
    Object.assign(this, { m, top, bottom, face: faces[index], t0: from ? from + 0.16 : time.start + (cover ? 0.02 : 0.1) }); this.full = scene.kind === 'clip' || (scene.kind === 'face' && Boolean(this.face));
    this.box = { x: m, y: top, w: W - 2 * m, h: bottom - top }; this.icon = null; this.beside = null;
    if (scene.backdrop?.place === 'beside' && scene.kind !== 'compare' && !this.face && !this.full) {
      const left = set.icon.side === 'left'; if (tall) { this.beside = { x: 0, y: 0, w: W, h: Math.round(H * 0.4) }; const y = this.beside.h + 50; this.box = { ...this.box, y, h: bottom - y }; } else { const w = Math.round(W * 0.44); this.beside = { x: left ? 0 : W - w, y: 0, w, h: H }; const inner = Math.min(m, 100); this.box = { ...this.box, x: left ? w + inner * 0.8 : inner, w: W - w - inner * 1.8 }; } return;
    }
    // A real clip: in a frame it takes the place of the drawing, behind the words it is the background.
    this.back = this.full ? null : scene.back ?? null; this.pane = this.back?.mode === 'window' && !tall && !this.face; if (this.pane) this.placePane(); else if (this.back && !tall && !this.face && set.align !== 'center' && ['title', 'statement', 'end'].includes(scene.kind)) this.box.w = Math.min(this.box.w, Math.round(W * 0.62));
    if ((pick?.noIcon || this.back) && !this.face) return; if ((this.face || (scene.icon && !tight)) && !this.full && scene.kind !== 'image' && scene.kind !== 'compare') this.placeIcon();
  }

  /* text */
  family(role) { return this.look.fonts?.[role] ?? this.look.fonts?.[{ quote: 'display', figure: 'display', bold: 'text' }[role]] ?? FONT[role] ?? FONT.display; }
  // First in the look's own font. A script that only just fits gets the plain, narrower one.
  fit(text, role, { caps = false, tracking = this.look.tracking?.[role] ?? 0, ...o }) {
    const words = caps ? text.toLocaleUpperCase() : text; try { return this.balance(fit(words, this.family(role), { tracking, ...o }), o.width); } catch { /* try the plain font */ }
    try { return this.balance(fit(text, FONT[role] ?? FONT.display, { ...o, max: Math.min(o.max, o.min), min: role === 'text' && !this.tight ? o.min : Math.max(20, Math.round(o.min * 0.72)), leading: Math.max(1.1, o.leading ?? 1.15) }), o.width); } catch { throw new UserError(`This text doesn't fit on screen, so shorten it: "${text}"`, 'bad_script'); }
  }
  // Lines of about the same length, so no word is left alone on the last one.
  balance(block, width) { if (block.lines.length < 2) return block; let [lo, hi] = [width * 0.5, width]; const text = block.lines.join(' '); for (let i = 0; i < 7; i += 1) { const mid = (lo + hi) / 2; const lines = wrap(text, block.font, mid, block.tracking); if (lines.length <= block.lines.length && lines.every((l) => textWidth(l, block.font, block.tracking) <= mid)) hi = mid; else lo = mid; } const lines = wrap(text, block.font, hi, block.tracking); return lines.length === block.lines.length ? { ...block, lines, width: Math.max(...lines.map((l) => textWidth(l, block.font, block.tracking))) } : block; }
  // Every word on the screen goes through here, so a test can see where it is and what is behind it.
  write(g, block, x, y, color, align = 'left', shadow = null) {
    const o = g.getTransform(); for (const [i, l] of block.lines.entries()) { const w = textWidth(l, block.font, block.tracking); const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; this.part?.texts.push({ x: left + o.e, y: y + o.f + block.leading * (i + 0.5) - block.size * 0.42, w, h: block.size * 0.84, size: block.size, color, words: l }); }
    if (this.textless) return; if (shadow) { g.save(); Object.assign(g, shadow); drawLines(g, block, x, y, color, align); g.restore(); } drawLines(g, block, x, y, color, align);
  }

  /* parts: each is painted once, when its scene comes up, and then moved into place */
  add({ x, y, w, h, at = this.t0, move = 'rise', pad = 30, ...more }, paint) {
    const part = { x, y, w, h, at, move, pad, texts: [], pace: this.set.pace, ...more }; const seed = this.index * 97 + this.parts.length;
    part.make = () => { part.texts = []; const was = this.part; this.part = part; const image = sprite(w + pad * 2, h + pad * 2, (g) => { g.translate(pad, pad); paint(g, dice(seed)); }); this.part = was; return image; }; this.parts.push(part); return part;
  }
  text(block, x, y, { w = this.box.w, at, move = 'rise', color = this.theme.text, align = this.set.align === 'center' ? 'center' : 'left', shadow, pad, stress = false, ...more } = {}) {
    const part = this.add({ x, y, w, h: block.height, at, move, pad: pad ?? Math.ceil(24 + block.size * 0.22), lines: block.lines.length, ...more }, (g) => this.write(g, block, align === 'center' ? w / 2 : align === 'right' ? w : 0, 0, color, align, shadow));
    // The words that matter most, once more in the look's color. They light up later in a long scene.
    if (stress && color === this.theme.text && !this.textless) { const key = this.key ??= weighty(this.scene.heading); if (key.size) part.hot = (g) => block.lines.forEach((l, i) => { const all = textWidth(l, block.font, block.tracking); const x0 = align === 'center' ? w / 2 - all / 2 : align === 'right' ? w - all : 0; let before = ''; for (const word of l.split(' ')) { if (key.has(keyWords(word)[0])) drawLines(g, { ...block, lines: [word] }, x0 + textWidth(before, block.font, block.tracking), i * block.leading, this.theme.hot); before += `${word} `; } }); }
    return part;
  }
  // The same, a word at a time. All of it is there within half a second.
  words(block, x, y, { w = this.box.w, at = this.t0, move = 'slam', color = this.theme.text, align = 'left', span = 0.34, ...more } = {}) {
    const n = block.lines.join(' ').split(' ').length; const each = Math.min(0.09, span / Math.max(1, n)); let i = 0; const space = textWidth(' ', block.font, block.tracking);
    block.lines.forEach((l, row) => { const wide = textWidth(l, block.font, block.tracking); let cx = align === 'center' ? x + (w - wide) / 2 : x; for (const word of l.split(' ')) { const one = { ...block, lines: [word], height: block.leading, width: textWidth(word, block.font, block.tracking) }; this.text(one, cx, y + row * block.leading, { w: one.width, at: at + i * each, move, color: typeof color === 'function' ? color(i, word, row) : color, align: 'left', ...more }); cx += one.width + space; i += 1; } });
  }
  live(draw, { at = this.t0, ...more } = {}) { const part = { at, move: 'live', draw, texts: [], pace: this.set.pace, ...more }; this.parts.push(part); return part; }

  /* the drawing, or a talking face in the same place */
  placeIcon() {
    const { tall, W, m, top, bottom, box, face } = this; const s = this.set.icon; const crowded = tall && !face && ['points', 'steps'].includes(this.scene.kind) && this.scene.items.length > 3; const size = face && this.tight ? 300 : tall ? (face ? 420 : s.short * (crowded ? 0.7 : 1)) : (face ? 520 : s.wide); const center = tall || (s.side === 'top' && !face); const room = (s.room ?? (tall ? 60 : 110)) * (crowded ? 0.6 : 1);
    if (center) { this.icon = { x: tall && s.shortSide === 'left' ? m : tall && s.shortSide === 'right' ? W - m - size : W / 2 - size / 2, y: top, size }; this.box = { ...box, y: top + size + room, h: box.h - size - room }; } else { this.icon = { x: s.side === 'left' ? m : W - m - size, y: top + (bottom - top - size) / 2, size }; this.box = { ...box, w: box.w - size - room, x: s.side === 'left' ? m + size + room : m }; }
    if (tall || s.side !== 'top' || !['points', 'steps', 'number'].includes(this.scene.kind) || face) return;
    // Lists need the height, so there a drawing on top goes to the side.
    const small = Math.min(size, 330); this.icon = { x: W - m - small, y: top + (bottom - top - small) / 2, size: small }; this.box = { ...box, w: box.w - small - 90 }; if (this.pick?.side === 'left') { this.icon.x = m; this.box.x = m + small + 90; }
  }
  placePane() { const { W, m, top, bottom, box } = this; const h = Math.min(PANE.h, bottom - top); const left = this.set.icon.side === 'left'; this.paneAt = { x: left ? m : W - m - PANE.w, y: top + (bottom - top - h) / 2, w: PANE.w, h }; this.box = { ...box, x: left ? m + PANE.w + 80 : m, w: box.w - PANE.w - 80 }; }
  addBack() { if (this.back) this.parts.unshift(backPart(this.pane ? this.back : { ...this.back, mode: 'behind' }, { ...(this.pane ? this.paneAt : { x: 0, y: 0, w: this.W, h: this.H }), start: this.time.start, reach: this.titleAt && !this.tall && !this.face && this.set.align !== 'center' ? this.box.x + this.titleAt.block.width : 0 })); }
  addIcon() {
    if (!this.icon) return; const { x, y, size } = this.icon; const { look, theme, scene, face, time } = this; const at = this.t0 + 0.15;
    if (face) { this.parts.push({ clip: new ClipReader(face.file, size, size), from: face.from, x, y, size, at: time.start, move: 'round', texts: [], pace: 0.45 }); return; }
    look.iconBehind?.(this, x, y, size, at);
    const paint = (t) => (g, rand) => (look.icon ?? plainIcon)(g, scene.icon, size, t, rand, this); const part = this.add({ x, y, w: size, h: size, at, move: this.set.moves.icon, pad: 40, role: 'icon' }, paint(theme));
    if (theme.with) part.other = (g) => paint(theme.with({ back: theme.back, main: theme.second, second: theme.main }))(g, dice(this.index * 97 + 5)); look.iconFront?.(this, x, y, size, at);
  }

  /* marks in front of lines */
  badge(g, cx, cy, size, i, rand, high = size) {
    const { scene, theme, look } = this; const step = scene.kind === 'steps' ? i + 1 : 0; const mark = step ? '' : scene.marks?.[i] ?? ''; const [fill, ink] = SIGNS[mark] ?? [theme.accent, theme.onAccent];
    const say = (text, color, k = 0.56, family = this.family('display')) => { const block = { lines: [text], font: `${size * k}px ${family}`, leading: size, size: size * k, height: size, width: size * k * 0.6, tracking: 0 }; if (!this.textless) drawLines(g, block, cx, cy - size / 2, color, 'center'); };
    (look.badge ?? plainBadge)(g, { cx, cy, size, high, step, mark, fill, ink, theme, say, rand, i, sign: (color = ink, k = 1, weight) => glyph(g, mark, cx, cy, size * k, color, weight) });
  }

  rule(y, at = this.t0) { const { set, look, box } = this; if (!look.rule || this.tight) return 0; const h = set.rule.size ?? 10; const w = set.rule.wide ?? 120; const x = set.align === 'center' ? box.x + (box.w - w) / 2 : box.x; this.add({ x, y, w, h, at, move: set.moves.rule, pad: 12 }, (g, rand) => look.rule(g, w, h, this.theme, rand)); return h + set.rule.space; }

  /* the kinds of scene. A look can bring its own way to lay one out. */
  async build() {
    const { scene, look } = this; const { kind } = scene; if (isVisual(scene)) return visualOnStage(this); if (kind === 'image' || this.full) return this.picture(); const name = ['title', 'statement', 'end', 'face'].includes(kind) ? 'title' : ['points', 'steps'].includes(kind) ? 'list' : kind;
    const under = this.parts.length; const chosen = this.pick?.name ?? 'own'; const other = { title: { split: 'split' }, list: { rows: 'rows', columns: 'columns', cards: 'cards', spot: 'spot' }, number: { side: 'numberSide' } }[name]?.[chosen]; const own = this.tight || chosen !== 'own' ? null : look.scenes?.[name];
    this.layout = chosen; if (other) this[other](); else if (!own || own(this) === false) this[name](); const over = this.parts.splice(under); this.addIcon(); this.parts.push(...over); this.addBack(); return false; // the drawing goes under the words
  }

  async picture() {
    const { W, H, scene, time, face, full, m, bottom, tall, theme, set, look } = this; const { own } = scene; const at = own?.bare || own?.cut || this.painter.look.cover ? time.start - 1 : time.start;
    if (full) this.parts.push({ clip: new ClipReader(face?.file ?? scene.clipFile, W, H, own ? { own, loop: own.loop } : { loop: !face }), from: face?.from ?? time.start, at, move: 'screen', stay: own?.cut, texts: [], pace: 0.45 });
    else { const picture = await loadImage(scene.imageFile); this.parts.push({ picture, whole: own?.whole, soft: own?.whole && own.sides !== 'theme' ? softCopy(picture, W, H) : null, at, move: 'picture', start: time.start, end: time.end, texts: [], pace: 0.45 }); }
    if (own?.bare || !scene.heading) return true; // your voice over a video: nothing in front of it but the captions
    const w = W - 2 * m; const caps = set.card?.caps ?? set.head.caps; const block = this.fit(scene.heading, 'display', { width: w - 80, height: full ? 130 : 220, max: full ? (tall ? 56 : 50) : (tall ? 70 : 64), min: 34, caps }); const h = block.height + 56; const center = set.align === 'center';
    const part = this.add({ x: m, y: bottom - block.height - 70, w, h, at: this.t0 + 0.2, move: set.moves.card }, (g, rand) => { const s = (look.card ?? plainCard)(g, w, h, theme, rand) ?? {}; this.write(g, block, center ? w / 2 : 40, 28, s.color ?? theme.onPanel, center ? 'center' : 'left'); });
    if (full || own) part.until = time.start + 4.5; // then it gets out of the way of the picture
    return false;
  }

  title() {
    const { scene, box, tall, set, theme } = this; const s = set.title; const extra = scene.kind === 'end' ? this.endLine : ''; const spare = extra ? 190 : 90;
    const block = this.fit(scene.heading, 'display', { width: box.w, height: box.h - spare, max: tall ? s.short : s.max, min: s.min ?? 56, leading: s.leading, caps: s.caps }); const rule = this.look.rule && !this.tight ? (set.rule.size ?? 10) + set.rule.space : 0; const e = extra ? this.fit(extra, 'text', { width: box.w, height: 110, max: 46, min: 28 }) : null;
    const total = rule + block.height + (e ? e.height + 40 : 0); const free = box.h - total; let y = box.y + (set.valign === 'bottom' ? free : tall && this.icon ? Math.min(20, free) : set.valign === 'top' ? 0 : free / 2);
    if (set.rule.before) y += this.rule(y); const at = this.t0 + (set.rule.before ? 0.05 : 0); this.titleAt = { y, block }; const opt = { at, color: theme.text, shadow: this.look.shadow?.(theme) }; if (set.moves.title.startsWith('words:')) this.words(block, box.x, y, { ...opt, move: set.moves.title.slice(6), align: set.align }); else this.text(block, box.x, y, { ...opt, move: set.moves.title, stress: true, role: 'title' }); y += block.height;
    if (!set.rule.before && rule) { y += set.rule.space; this.rule(y, at + 0.2); y += set.rule.size ?? 10; } if (e) this.text(e, box.x, y + 40, { at: at + 0.4, color: theme.muted, move: set.moves.label });
  }

  // The heading over a list or a comparison. Returns how high it is; put() draws it.
  heading({ height, width = this.box.w } = {}) {
    const { set, tall, scene, theme, box } = this; const s = set.head; const block = this.fit(scene.heading, 'display', { width, height: height ?? (tall ? 260 : 190), max: tall ? s.short : s.max, min: s.min ?? 42, leading: s.leading, caps: s.caps }); const rule = this.look.rule && !this.tight ? (set.rule.size ?? 10) + set.rule.space : 0;
    return { block, height: block.height + rule, put: (y) => { let at = y; if (set.rule.before) at += this.rule(y); this.text(block, box.x, at, { w: width, at: this.t0 + 0.04, move: set.moves.head, color: theme.text, shadow: this.look.shadow?.(theme), stress: true, role: 'head' }); if (!set.rule.before) this.rule(at + block.height + set.rule.space, this.t0 + 0.2); } };
  }
  // One size for the whole list, so the lines look like a set.
  even(list, role, o) { const size = Math.min(...list.map((x) => this.fit(x, role, o).size)); return list.map((x) => this.fit(x, role, { ...o, max: Math.max(size, Math.min(o.min, size)), min: Math.min(o.min, size) })); }

  list() { this.layout = this.set.list === 'grid' ? 'cards' : 'rows'; return this.set.list === 'grid' ? this.grid() : this.rows(); }
  rows() {
    const { scene, box, tall, set, look, theme, time } = this; const R = set.row; const n = scene.items.length; const head = this.heading(); const space = R.space ?? 44; const room = box.h - head.height - space; const gap = Math.min(R.gap, room / n * 0.2); const rowH = Math.min(tall ? R.short : R.max, (room - gap * (n - 1)) / n);
    const badge = Math.min(R.badge, rowH - (R.air ? 8 : 24)); const shifts = scene.items.map((_, i) => R.shift?.(i, n, this) ?? 0); const w = box.w - Math.max(...shifts); const left = R.pad + badge + (R.space2 ?? 28); const blocks = this.even(scene.items, 'text', { width: w - left - (R.right ?? 34), height: rowH - (R.air ?? 18), max: tall ? R.size + 2 : R.size, min: 24, leading: 1.18, caps: R.caps }); const times = bulletTimes(scene.items, time.sentences);
    const total = head.height + space + n * rowH + (n - 1) * gap; let y = box.y + (R.top ? 0 : Math.max(0, (box.h - total) / 2)); head.put(y); y += head.height + space; this.rowsAt = { y, rowH, gap, n, badge, w, left, times, shifts };
    look.listBehind?.(this, this.rowsAt); scene.items.forEach((_, i) => this.add({ x: box.x + shifts[i], y: y + i * (rowH + gap), w, h: rowH, at: times[i], move: set.moves.row, row: i, role: 'row' }, (g, rand) => {
      const s = look.row?.(g, w, rowH, i, { theme, stage: this, rand, step: scene.kind === 'steps', mark: scene.marks?.[i] ?? '' }) ?? {}; this.badge(g, R.pad + badge / 2, rowH / 2, badge, i, rand, rowH); this.write(g, blocks[i], left, rowH / 2 - blocks[i].height / 2, s.color ?? (look.row ? theme.onPanel : theme.text));
    })); this.follow(times, scene.items.map((_, i) => ({ x: box.x + shifts[i], y: y + i * (rowH + gap), w, h: rowH })), 'side');
  }
  // While the voice is on a line, a small bar stands beside it. It goes back when that line comes up again.
  follow(times, spots, how) {
    const { scene, time, theme, look } = this; const said = time.sentences.map((s) => new Set(keyWords(s.text))); const mine = scene.items.map(keyWords); const list = times.map((at, row) => ({ at, row }));
    said.forEach((words, j) => { const { start } = time.sentences[j]; let best = -1; let most = 0; mine.forEach((w, i) => { const n = w.filter((x) => words.has(x)).length / Math.sqrt(w.length || 1); if (times[i] < start - 0.4 && n > most) { most = n; best = i; } }); if (best >= 0 && !times.some((t) => Math.abs(t - start) < 1)) list.push({ at: start, row: best }); });
    list.sort((a, b) => a.at - b.at); this.focus = list.filter((f, i) => !i || f.row !== list[i - 1].row); this.spots = spots; if (spots.length < 2 || look.vary?.focus === false) return; const { focus } = this;
    this.live((g, t) => { let i = focus.length - 1; while (i > 0 && t < focus[i].at) i -= 1; const b = spots[focus[i].row]; const a = spots[focus[Math.max(0, i - 1)].row]; const k = i ? swing((t - focus[i].at) / 0.4) : 1; const mid = (u, v) => u + (v - u) * k; const grow = ease((t - focus[0].at) / 0.4); g.fillStyle = theme.accent; g.beginPath(); if (how === 'side') { const h = mid(a.h, b.h) * 0.64 * grow; g.roundRect(mid(a.x, b.x) - 26, mid(a.y + a.h / 2, b.y + b.h / 2) - h / 2, 9, h, 4.5); } else { const w = mid(a.w, b.w) * 0.9 * grow; g.roundRect(mid(a.x + a.w / 2, b.x + b.w / 2) - w / 2, mid(a.y + a.h, b.y + b.h) + 9, w, 8, 4); } g.fill(); }, { at: times[0] });
  }
  columns() { this.set = merge(this.set, { gridCols: 2, row: { tallest: 184, gapX: 40, gap: Math.max(26, this.set.row.gap) } }); this.grid(30); }
  cards() { this.set = merge(this.set, { gridCols: this.tall ? 2 : 0, row: { gap: Math.max(26, this.set.row.gap), gapX: Math.max(30, this.set.row.gapX ?? 0), tallest: 420, least: this.tall ? 230 : 300, size: Math.round(this.set.row.size * 1.2), badge: Math.max(92, this.set.row.badge) } }); this.grid(32); }
  // One line at a time, large. The small marks under it say how far the list is.
  spot() {
    const { scene, box, tall, set, look, theme, time } = this; const R = set.row; const n = scene.items.length; const times = bulletTimes(scene.items, time.sentences); for (let i = 1; i < n; i += 1) if (times[i] - times[i - 1] < 1.3) throw new UserError('Too quick for one at a time.', 'bad_script');
    const head = this.heading(); const mark = Math.min(tall ? 66 : 58, (box.w - 20 * (n - 1)) / n); const free = box.h - head.height - 46 - mark - 36; const h = Math.min(tall ? 460 : 330, free); if (h < 170) throw new UserError('No room for one at a time.', 'bad_script'); const beside = !tall && box.w > 900; const badge = beside ? clamp(h * 0.42, 84, 140) : clamp(h * 0.3, 76, 120); const pad = 48; const left = beside ? pad + badge + 44 : pad; const over = beside ? 24 : pad * 0.8 + badge + 24;
    const blocks = scene.items.map((x) => this.fit(x, 'text', { width: box.w - left - pad, height: h - over - 28, max: Math.round((tall ? 78 : 76) * (R.size > 56 ? 1.18 : 1)), min: 36, leading: 1.16, caps: R.caps })); const total = head.height + 46 + h + 36 + mark; const y0 = box.y + Math.max(0, (box.h - total) / 2); head.put(y0); const y = y0 + head.height + 46; const kin = set.moves.row;
    scene.items.forEach((_, i) => { const part = this.add({ x: box.x, y, w: box.w, h, at: times[i], move: i % 2 && kin === 'left' ? 'right' : kin, row: i, role: 'row' }, (g, rand) => { const s = (look.tile ?? look.row)?.(g, box.w, h, i, { theme, stage: this, rand, step: scene.kind === 'steps', mark: scene.marks?.[i] ?? '', tile: true }) ?? {}; this.badge(g, beside ? pad + badge / 2 : pad + badge / 2, beside ? h / 2 : pad * 0.8 + badge / 2, badge, i, rand, h); this.write(g, blocks[i], left, beside ? h / 2 - blocks[i].height / 2 : over + (h - over - 28 - blocks[i].height) / 2, s.color ?? (look.row ? theme.onPanel : theme.text)); }); if (i < n - 1) Object.assign(part, { until: times[i + 1] - 0.14, gone: 0.15 }); });
    const step = mark + 20; const x0 = set.align === 'center' ? box.x + (box.w - step * n + 20) / 2 : box.x; const dot = theme.line; this.live((g, t) => { g.fillStyle = dot; g.beginPath(); for (let i = 0; i < n; i += 1) if (t < times[i] + 0.3) { const cx = x0 + i * step + mark / 2; const cy = y + h + 36 + mark / 2; g.moveTo(cx + 9, cy); g.arc(cx, cy, 9, 0, 6.3); } g.fill(); });
    scene.items.forEach((_, i) => this.add({ x: x0 + i * step, y: y + h + 36, w: mark, h: mark, at: times[i] + 0.12, move: 'pop' }, (g, rand) => this.badge(g, mark / 2, mark / 2, mark * 0.86, i, rand)));
  }
  // The heading in two halves that come from both sides.
  split() {
    const { scene, box, set, theme, tall } = this; const s = set.title; const words = scene.heading.split(/\s+/); let cut = 1; let best = 1e9; for (let i = 1; i < words.length; i += 1) { const [a, b] = [words.slice(0, i).join(' ').length, words.slice(i).join(' ').length]; const score = Math.abs(a - b) - (/[,:;?!.]$/.test(words[i - 1]) ? 14 : 0) - (/^(and|but|or|before|until|when|why|how|that|without|with|than|in|on|for)$/i.test(words[i]) ? 6 : 0) + (/^(a|the|an|to|of|your|my)$/i.test(words[i - 1]) ? 8 : 0); if (score < best) { best = score; cut = i; } }
    const extra = scene.kind === 'end' && this.endLine ? this.fit(this.endLine, 'text', { width: box.w, height: 110, max: 46, min: 28 }) : null; const room = box.h - (extra ? extra.height + 40 : 0) - 50; const o = { width: box.w * (tall ? 1 : 0.94), height: room / 2, max: Math.round((tall ? s.short : s.max) * 1.06), min: 52, leading: s.leading, caps: s.caps }; const both = [words.slice(0, cut), words.slice(cut)].map((w) => w.join(' ')); const size = Math.min(...both.map((x) => this.fit(x, 'display', o).size)); const [a, b] = both.map((x) => this.fit(x, 'display', { ...o, max: Math.max(size, 52) }));
    const gap = Math.max(18, size * 0.24); const total = a.height + gap + b.height + (extra ? extra.height + 40 : 0); let y = box.y + (tall && this.icon ? Math.min(20, box.h - total) : (box.h - total) / 2); const shadow = this.look.shadow?.(theme); this.text(a, box.x, y, { move: 'left', align: 'left', shadow, role: 'title' }); y += a.height + gap; this.add({ x: box.x, y: y - gap / 2 - 4, w: Math.min(box.w, Math.max(a.width, b.width)), h: 8, at: this.t0 + 0.2, move: 'grow', pad: 4 }, (g) => roundBox(g, 0, 0, Math.min(box.w, Math.max(a.width, b.width)), 7, 3.5, theme.accent)); this.text(b, box.x, y, { at: this.t0 + 0.28, move: 'right', align: 'left', color: theme.hot, shadow, role: 'title' }); y += b.height; if (extra) this.text(extra, box.x, y + 40, { at: this.t0 + 0.6, align: 'left', color: theme.muted, move: set.moves.label });
  }
  // The same list as cards beside each other.
  grid(min = 24) {
    const { scene, box, tall, set, look, theme, time } = this; const R = set.row; const n = scene.items.length; const cols = set.gridCols ? set.gridCols : tall ? (n > 4 ? 2 : 1) : box.w > 1300 ? (n <= 4 ? n : 3) : (n <= 1 ? 1 : 2); if (tall && cols === 1) return this.rows(); const lines = Math.ceil(n / cols); const head = this.heading(); const gap = R.gapX ?? 30; const room = box.h - head.height - 44; const w = (box.w - gap * (cols - 1)) / cols; const high = Math.min(R.tallest ?? 420, (room - gap * (lines - 1)) / lines);
    const badge = clamp(high * 0.3, 40, R.badge); const pad = R.padX ?? 26; const beside = high < 200; const left = beside ? pad + badge + 18 : pad; const over = beside ? 12 : pad + badge + 14; const blocks = this.even(scene.items, 'text', { width: w - left - pad, height: high - over - (beside ? 12 : pad), max: R.size, min, leading: 1.16, caps: R.caps }); const times = bulletTimes(scene.items, time.sentences);
    const h = Math.min(high, Math.max(over + Math.max(...blocks.map((b) => b.height)) + (beside ? 12 : pad + 16), 120, beside ? 0 : R.least ?? 0)); const total = head.height + 44 + lines * h + (lines - 1) * gap; let y = box.y + Math.max(0, (box.h - total) / 2); head.put(y); y += head.height + 44; const spots = [];
    scene.items.forEach((_, i) => { const col = i % cols; const row = Math.floor(i / cols); const lonely = row === lines - 1 ? (n - row * cols) : cols; const shift = lonely < cols ? (cols - lonely) * (w + gap) / 2 * (set.align === 'center' ? 1 : 0) : 0; spots.push({ x: box.x + shift + col * (w + gap), y: y + row * (h + gap), w, h }); this.add({ ...spots[i], at: times[i], move: set.moves.row, row: i, role: 'row' }, (g, rand) => { const s = (look.tile ?? look.row)?.(g, w, h, i, { theme, stage: this, rand, step: scene.kind === 'steps', mark: scene.marks?.[i] ?? '', tile: true }) ?? {}; this.badge(g, pad + badge / 2, beside ? h / 2 : pad + badge / 2, badge, i, rand); this.write(g, blocks[i], left, beside ? h / 2 - blocks[i].height / 2 : over + (h - over - pad - blocks[i].height) * (R.sink ?? 0), s.color ?? theme.onPanel); }); }); this.follow(times, spots, 'under');
  }

  compare() {
    const { scene, box, tall, set, look, theme, time } = this; const S = set.compare; const head = this.heading(); const gap = S.gap; const cw = (box.w - gap) / 2; const n = scene.items.length; const space = 44; const top = S.head ?? 76; const between = S.between ?? 22; const room = box.h - head.height - space - top - 11; const rowH = Math.min(tall ? 260 : 150, (room - between * n) / n); if (rowH < 50) throw new UserError('This comparison has too many lines for the screen, so use fewer.', 'bad_script');
    const total = head.height + space + top + (rowH + between) * n; let y = box.y + Math.max(0, (box.h - total) / 2); head.put(y); y += head.height + space; const names = this.even(scene.columns, 'bold', { width: cw - 40, height: top - 8, max: S.name ?? 46, min: 24, caps: S.caps ?? false }); const cells = scene.items.map((x) => x.split('|').map((c) => c.trim())); const blocks = this.even(cells.flat(), 'text', { width: cw - 60, height: rowH - 16, max: S.size ?? 44, min: 24, leading: 1.18, caps: set.row.caps }); const times = bulletTimes(scene.items, time.sentences);
    this.compareAt = { y, cw, gap, top, rowH, between, n, height: top + (rowH + between) * n - between }; look.compareBehind?.(this, this.compareAt);
    for (const c of [0, 1]) this.add({ x: box.x + c * (cw + gap), y, w: cw, h: top, at: this.t0 + 0.15 + c * 0.12, move: set.moves.column, col: c }, (g, rand) => { const s = (look.column ?? plainColumn)(g, cw, top, c, { theme, rand, stage: this }) ?? {}; this.write(g, names[c], cw / 2, top / 2 - names[c].height / 2, s.color ?? (c ? theme.onAccent : theme.onPanel), 'center'); });
    cells.forEach((pair, i) => pair.forEach((_, c) => { const b = blocks[i * 2 + c]; this.add({ x: box.x + c * (cw + gap), y: y + top + between / 2 + i * (rowH + between), w: cw, h: rowH, at: times[i] + c * 0.2, move: set.moves.cell, col: c, row: i }, (g, rand) => { const s = (look.cell ?? plainCell)(g, cw, rowH, c, { theme, rand, row: i, last: i === n - 1, stage: this }) ?? {}; this.write(g, b, cw / 2, rowH / 2 - b.height / 2, s.color ?? theme.onPanel, 'center'); }); }));
  }

  quote() {
    const { scene, box, tall, set, look, theme } = this; const S = set.quote; const side = S.side ?? 56; const width = box.w - side - (S.right ?? 0); const block = this.fit(scene.heading, 'quote', { width, height: box.h - 160 - (S.above ?? 0), max: tall ? S.short : S.max, min: 34, leading: S.leading ?? 1.25, caps: S.caps }); const label = scene.label ? this.fit(scene.label, 'text', { width, height: 74, max: S.label ?? 44, min: 26 }) : null;
    const total = (S.above ?? 0) + block.height + (label ? 40 + label.height : 0); const y = box.y + (box.h - total) / 2 + (S.above ?? 0); this.quoteAt = { x: box.x, y, w: box.w, block, label, side, width, height: total - (S.above ?? 0) }; const s = (look.quote ?? plainQuote)(this, this.quoteAt) ?? {};
    this.text(block, box.x + side, y, { w: width, at: this.t0 + 0.08, move: set.moves.quote, color: s.color ?? theme.text, stress: true, role: 'title' }); if (label) this.text(label, box.x + side, y + block.height + 40, { w: width, at: this.t0 + 0.45, move: set.moves.label, color: s.label ?? theme.hot });
  }

  // The figure on one half, what it is on the other, and a bar between them.
  numberSide() {
    const { scene, box, set, look, theme, time } = this; const S = set.number; const half = Math.round(box.w * 0.52); const flip = this.pick?.side === 'left'; const words = box.w - half - 60; const big = this.fit(scene.big, 'figure', { width: half - (S.side ?? 0) * 2 - 20, height: 420, max: Math.round(S.max * 1.15), min: 90, leading: S.leading ?? 1.05, maxLines: 1, caps: S.caps }); const head = this.fit(scene.heading, 'display', { width: words, height: 300, max: 68, min: 36, caps: set.head.caps }); const label = scene.label ? this.fit(scene.label, 'text', { width: words, height: 200, max: 52, min: 28 }) : null;
    const right = head.height + (label ? 30 + label.height : 0); const mid = box.y + box.h / 2; const x1 = flip ? box.x + words + 60 : box.x; const x2 = flip ? box.x : box.x + half + 60; const bar = Math.max(right, big.height) + 40; const at = this.spokenAt(); this.add({ x: flip ? x1 - 34 : x2 - 34, y: mid - bar / 2, w: 10, h: bar, move: 'unroll', pad: 6 }, (g) => roundBox(g, 0, 0, 9, bar, 4.5, theme.accent)); this.text(head, x2, mid - right / 2, { w: words, align: 'left', move: set.moves.head, stress: true, role: 'head' });
    this.figureAt = { x: x1, y: mid - big.height / 2, w: half, block: big, at }; this.box = { ...box, x: x1, w: half }; const own = look.figure?.(this, this.figureAt) ?? {}; this.box = box; if (!own.done) this.text(big, x1, this.figureAt.y, { w: half, at, move: set.moves.figure, color: own.color ?? theme.hot, shadow: own.shadow ?? look.shadow?.(theme), role: 'figure' }); if (label) this.text(label, x2, mid - right / 2 + head.height + 30, { w: words, align: 'left', at: at + 0.35, move: set.moves.label });
  }
  spokenAt() { const { scene, time } = this; const said = time.sentences.find((s) => s.text.includes(scene.big.replace(/[^\d.,]/g, '').replace(/[.,]$/, '') || scene.big)) ?? time.sentences[0]; return Math.max(this.t0 + 0.2, said.start - 0.1); }
  // Runs up to the figure and stops on it, as it stands in the script.
  countUp(block, x, y, w, at, color, shadow) {
    const m = /^(\D*)([\d.,]*\d)(.*)$/.exec(this.scene.big); const digits = m[2]; const point = /[.,]\d{1,2}$/.exec(digits)?.[0]; const places = point && !/^\d{1,3}([.,]\d{3})+$/.test(digits) ? point.length - 1 : 0; const whole = Number((places ? digits.slice(0, -places - 1) : digits).replace(/\D/g, '')); const goal = whole + (places ? Number(`0.${point.slice(1)}`) : 0); const comma = /\d([.,])\d{3}/.exec(digits)?.[1] ?? ''; const from = !comma && !places && whole > 1500 && whole < 2200 ? whole - 40 : 0; const said = (v) => { const [a, b] = v.toFixed(places).split('.'); return `${m[1]}${comma ? a.replace(/\B(?=(\d{3})+$)/g, comma) : a}${b ? `${point[0]}${b}` : ''}${m[3]}`; }; const center = this.set.align === 'center'; const long = 0.95;
    this.live((g, t) => { if (t >= at + long || this.textless) return; const one = { ...block, lines: [said(from + (goal - from) * ease((t - at) / long))] }; if (shadow) Object.assign(g, shadow); drawLines(g, one, center ? x + w / 2 : x, y, color, center ? 'center' : 'left'); }, { at, pace: 0.2 }); this.text(block, x, y, { at: at + long, move: 'none', color, shadow, role: 'figure' });
  }

  number() {
    const { scene, box, tall, set, look, theme } = this; const S = set.number; const head = this.fit(scene.heading, 'display', { width: box.w, height: 170, max: tall ? 72 : 62, min: 36, caps: set.head.caps }); const wide = box.w - (S.side ?? 0) * 2; const big = this.fit(scene.big, 'figure', { width: wide, height: 360, max: tall ? S.short : S.max, min: 80, leading: S.leading ?? 1.05, maxLines: 1, caps: S.caps }); const label = scene.label ? this.fit(scene.label, 'text', { width: box.w, height: 150, max: tall ? 56 : 52, min: 28 }) : null;
    const pad = S.pad ?? 30; const total = head.height + pad + big.height + (label ? pad + label.height : 0); const y = box.y + Math.max(0, (box.h - total) / 2); this.text(head, box.x, y, { move: set.moves.head, color: theme.muted });
    // The figure lands when it is spoken.
    const at = this.spokenAt(); this.figureAt = { x: box.x, y: y + head.height + pad, w: box.w, block: big, at }; const own = look.figure?.(this, this.figureAt) ?? {};
    const count = this.pick?.name === 'count' && !own.done; if (this.pick?.name === 'count' && own.done) throw new UserError('This look has its own way with a figure.', 'bad_script'); if (count) this.countUp(big, box.x, this.figureAt.y, box.w, at, own.color ?? theme.hot, own.shadow ?? look.shadow?.(theme)); else if (!own.done) this.text(big, box.x, this.figureAt.y, { at, move: set.moves.figure, color: own.color ?? theme.hot, shadow: own.shadow ?? look.shadow?.(theme), role: 'figure' }); if (label) this.text(label, box.x, y + head.height + pad + big.height + pad, { at: at + (count ? 0.7 : 0.4), move: set.moves.label, color: theme.text });
  }
}

// The one or two words of a heading that carry the most.
function weighty(text) { const list = [...new Set(keyWords(text))].sort((a, b) => b.length - a.length); return new Set(list.slice(0, list.length > 3 ? 2 : 1)); }

/* what is drawn when a look doesn't say */
function plainIcon(g, name, size, theme) { disc(g, size / 2, size / 2, size / 2 - 4, theme.panel, theme.line, 3); drawIcon(g, name, size / 2, size / 2, size * 0.52, theme.hotPanel, 1.3); }
function plainBadge(g, { cx, cy, size, step, mark, fill, ink, say, sign }) { disc(g, cx, cy, size / (step || mark ? 2 : 5), fill); if (step) say(String(step), on(fill)); else sign(ink); }
function plainCard(g, w, h, theme) { roundBox(g, 0, 0, w, h, 22, theme.panel, theme.line, 3); }
function plainColumn(g, w, h, c, { theme }) { roundBox(g, 0, 0, w, h, 16, c ? theme.accent : theme.panel, c ? null : theme.line, 3); }
function plainCell(g, w, h, c, { theme }) { roundBox(g, 0, 0, w, h, 16, theme.panel, c ? theme.accent : theme.line, 3); }
function plainQuote(b, { x, y, block }) { b.add({ x, y, w: 14, h: block.height, move: 'rise' }, (g) => roundBox(g, 0, 0, 12, block.height, 6, b.theme.accent)); }
