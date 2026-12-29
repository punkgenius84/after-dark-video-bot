// The video with what you asked for on it. A card fills the frame in the look of the video, or
// sits in a box beside you. Everything under it goes on, so sound and picture stay together.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { VideoPainter } from '../scenes.js';
import { ClipReader } from '../clips.js';
import { chartScene } from '../charts/scene.js';
import { goesSmall, smallChart } from '../charts/small.js';
import { sourceScene } from '../pages/scene.js';
import { FONT, contrast, coverImage, drawLines, drop, ease, fit, readable, roundBox, softSpot } from '../looks/kit.js';
import { clamp, oneLine } from '../visual-box.js';
import { lookAtFrames } from './faces.js';
import { captionStrip, placeOne } from './place.js';

const IN = 0.24; const OUT = 0.2;
const near = (c, t) => ease((t - c.from) / IN) * ease((c.to - t) / OUT);
// In a split picture you move over first. The card comes when you're there, and is gone before you move back.
const SLIDE = 0.34; const slid = (c, t) => ease((t - c.from) / SLIDE) * ease((c.to - t) / SLIDE); const landed = (c, t) => near({ from: c.from + SLIDE, to: c.to - SLIDE }, t);

export class AskPainter extends VideoPainter {
  // cards: [{ scene, from, to, box }]. No box means the whole frame. shift(t): how far the captions move up.
  constructor({ cards = [], shift = null, ...rest }) { super(rest); this.given = rest; this.cards = cards; this.shiftAt = shift; }
  async prepare() {
    await super.prepare(); await this.keepClear(); const { W, H, tall, timeline } = this; const { script, format, captions, variant } = this.given; const full = this.cards.filter((c) => !c.box); const said = timeline.scenes.flatMap((s) => s.sentences);
    const time = (c) => { const over = said.filter((s) => s.end > c.from && s.start < c.to); return { start: c.from, end: c.to, sentences: over.length ? over.map((s) => ({ ...s, start: Math.max(c.from, s.start), end: Math.min(c.to, s.end) })) : [{ text: '', words: [], start: c.from, end: c.to }] }; };
    if (full.length) { this.sub = new VideoPainter({ script: { ...script, scenes: full.map((c) => c.scene) }, timeline: { seconds: timeline.seconds, scenes: full.map(time) }, theme: this.theme, format, captions, variant: variant === null ? null : variant + 5 }); this.sub.cover = () => {}; this.sub.drawCaption = () => {}; await this.sub.prepare(); this.sub.wordy = null; }
    this.boxes = []; for (const c of this.cards.filter((x) => x.box)) this.boxes.push(await new Card({ ...c, piece: c.piece ?? null, time: time(c), theme: this.theme, fonts: this.look.fonts, frame: { W, H, tall } }).prepare());
    if (this.shiftAt && this.wordy) { const { wordy } = this; const { shiftAt } = this; this.wordy = { draw(ctx, t, theme) { ctx.save(); ctx.translate(0, -shiftAt(t)); wordy.draw(ctx, t, theme); ctx.restore(); } }; }
    return this;
  }
  // Where the picture under a card is a talking face, or a video or picture of yours, the card goes
  // beside whoever is in it. Everywhere else it takes the frame.
  async keepClear() {
    const { W, H } = this; const mine = (s) => { const x = this.script.scenes[s.index]; return Boolean(this.faces[s.index] || x.own || x.face); }; const at = (c) => { const out = []; for (let t = c.from; t <= c.to; t += 0.5) if (mine(this.sceneAt(t))) out.push(Number(t.toFixed(2))); return out; }; const need = this.cards.filter((c) => !c.box && c.ask && c.ask.full !== true && at(c).length); if (!need.length) return;
    this.quiet = true; try { const seen = await lookAtFrames([...new Set(need.flatMap(at))].sort((a, b) => a - b), async (t) => { await super.seek(t); super.draw(t); return this.canvas; }, { w: W, h: H }); const put = { W, H, shown: { x: 0, y: 0, w: W, h: H }, captions: this.captions, strips: this.captions ? [captionStrip({ W, H })] : [] }; this.cards = this.cards.map((c) => (need.includes(c) && seen.some((x) => x.t >= c.from && x.t <= c.to && (x.faces.length || x.people.length)) ? placeOne(c, seen, put) : c)); } finally { this.quiet = false; super.close(); }
  }
  drawCaption(t, theme) { if (this.quiet) return; const up = this.shiftAt?.(t) ?? 0; if (!up) { super.drawCaption(t, theme); return; } this.ctx.save(); this.ctx.translate(0, -up); super.drawCaption(t, theme); this.ctx.restore(); }
  cardAt(t) { return this.cards.find((c) => !c.box && t >= c.from && t < c.to) ?? null; }
  async seek(t) { const on = this.cardAt(t); if (!on || near(on, t) < 1) await super.seek(t); if (on) await this.sub.seek(t); else this.sub?.close(); for (const b of this.boxes) await b.seek(t); }
  async checkClips() { await super.checkClips(); await this.sub?.checkClips(); for (const b of this.boxes) await b.check(); }
  close() { super.close(); this.sub?.close(); for (const b of this.boxes ?? []) b.close(); }
  // No free place: you on one side, the card on the other. It opens and closes softly.
  beside(b, t) {
    const { ctx, W, H, theme } = this; const scene = this.sceneAt(t); const film = (scene.bare && scene.parts.find((p) => p.clip)?.clip.canvas) || this.copy(); const { you } = b; const k = slid(b, t); const m = (x, y) => x + (y - x) * k; const whole = { x: 0, y: 0, w: W, h: H }; const src = { x: m(0, b.piece.x), y: m(0, b.piece.y), w: m(W, b.piece.w), h: m(H, b.piece.h) }; const to = { x: m(whole.x, you.x), y: m(whole.y, you.y), w: m(whole.w, you.w), h: m(whole.h, you.h) };
    ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, W, H); ctx.drawImage(film, src.x, src.y, src.w, src.h, to.x, to.y, to.w, to.h); ctx.restore();
  }
  copy() { this.under ??= createCanvas(this.W, this.H); this.under.getContext('2d').drawImage(this.canvas, 0, 0); return this.under; }
  draw(t) {
    const { ctx, W, H } = this; const on = this.cardAt(t); const k = on ? near(on, t) : 0; const two = this.boxes.find((b) => b.you && b.on(t)); const wordy = this.wordy; if (two) { this.quiet = true; this.wordy = null; } if (k < 1) super.draw(t); if (two) { this.quiet = false; this.wordy = wordy; } if (two) this.beside(two, t); for (const b of this.boxes) b.draw(ctx, t); if (two) { if (this.wordy) { if (!this.textless) this.wordy.draw(ctx, t, this.theme); } else super.drawCaption(t, this.theme); } if (!on) return;
    this.sub.draw(t); ctx.globalAlpha = k; ctx.drawImage(this.sub.canvas, 0, 0, W, H); ctx.globalAlpha = 1; const { theme } = this.sub.sceneAt(t); if (this.wordy) { if (!this.textless) this.wordy.draw(ctx, t, theme); } else super.drawCaption(t, theme);
    if (k === 1) { ctx.save(); this.look.progress(ctx, clamp(t / this.timeline.seconds), { W, H, tall: this.tall, theme, t, marks: this.marks, index: this.sceneAt(t).index, captions: this.captions }); ctx.restore(); }
  }
}

// One thing in a box, over a video of you.
export class Card {
  constructor({ scene, from, to, box, you = null, piece = null, time, theme, fonts, frame }) { Object.assign(this, { scene, from, to, box, you, piece, time, fonts, frame }); this.theme = panelColors(theme); this.pic = ['image', 'clip'].includes(scene.kind); this.thing = you ? null : scene.thing ?? null; }
  async prepare() {
    const { scene, box, theme: T, fonts, time } = this; const pad = Math.round(Math.min(box.w, box.h) * 0.07); const inner = { x: box.x + pad, y: box.y + pad, w: box.w - 2 * pad, h: box.h - 2 * pad }; this.parts = []; const display = fonts?.display ?? FONT.display; const text = fonts?.text ?? FONT.text;
    if (scene.kind === 'image') { this.picture = await loadImage(scene.imageFile); if (this.thing) this.solid = thingArt(this.picture, box, this.thing); return this; } if (scene.kind === 'clip') { this.reader = new ClipReader(scene.clipFile, box.w, box.h, { loop: true, own: scene.own ?? null }); return this; }
    const words = (value, family, o) => fit(value, family, { min: 18, leading: 1.14, ...o });
    if (scene.kind === 'number' || (scene.kind === 'chart' && scene.chart.type === 'number')) { const big = words(scene.big, fonts?.figure ?? display, { width: inner.w, height: inner.h * (scene.label ? 0.62 : 0.9), max: 190, maxLines: 2 }); const under = scene.label ? words(scene.label, text, { width: inner.w, height: inner.h * 0.3, max: 44 }) : null; const h = big.height + (under ? under.height + 16 : 0); const y = inner.y + (inner.h - h) / 2; this.parts.push((g, t) => { const s = 0.92 + 0.08 * ease((t - this.from) / 0.5); g.save(); g.translate(inner.x + inner.w / 2, y + big.height / 2); g.scale(s, s); drawLines(g, big, 0, -big.height / 2, T.accent, 'center'); g.restore(); if (under) drawLines(g, under, inner.x + inner.w / 2, y + big.height + 16, T.text, 'center'); }); return this; }
    const isPage = scene.kind === 'source' && scene.page.shot; const isChart = scene.kind === 'chart';
    if (goesSmall(scene, box)) { const part = smallChart({ scene, time, theme: T, box: inner, fonts }); this.parts.push((g, t) => part.draw(g, t)); return this; }
    if (isPage || isChart) {
      let { y } = inner; let { h } = inner; if (scene.heading) { const size = Math.min(40, Math.round(box.w / 17)); const f = `${size}px ${FONT.bold}`; const line = oneLine(scene.heading, f, inner.w); this.parts.push((g) => { g.font = f; g.fillStyle = T.text; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(line, inner.x, inner.y + size * 0.6 + drop(f)); }); y += size * 1.5; h -= size * 1.5; }
      const space = { x: inner.x, y, w: inner.w, h }; const part = isPage ? await sourceScene({ scene, time, theme: T, box: space, tall: box.w < 700 }) : chartScene({ scene, time, theme: T, box: space, tall: false, fonts, tight: true }); this.parts.push((g, t) => part.draw(g, t)); return this;
    }
    const quote = scene.kind === 'quote' || scene.kind === 'source'; const said = scene.kind === 'source' ? `“${scene.page.words}”` : scene.heading; const label = scene.kind === 'source' ? [...new Set([scene.page.name, scene.page.host])].filter(Boolean).join(', ') : scene.label; const under = label ? words(label, text, { width: inner.w, height: inner.h * 0.24, max: 34 }) : null; const main = words(said, quote ? FONT.bold : display, { width: inner.w, height: inner.h - (under ? under.height + 18 : 0), max: 84 }); const y = inner.y + (inner.h - main.height - (under ? under.height + 18 : 0)) / 2;
    this.parts.push((g) => { drawLines(g, main, inner.x + inner.w / 2, y, T.text, 'center'); if (under) drawLines(g, under, inner.x + inner.w / 2, y + main.height + 18, T.muted, 'center'); }); return this;
  }
  // It grows out of the wall a touch too far, settles, and then holds still.
  pop(g, t) {
    const { box, solid } = this; const a = clamp((t - this.from) / 0.42); const z = clamp((this.to - t) / 0.26); const back = 1 + 2.2 * (a - 1) ** 3 + 1.2 * (a - 1) ** 2; const s = (0.7 + 0.3 * back) * (0.9 + 0.1 * ease(z)); const x = box.x + box.w / 2; const y = box.y + box.h / 2; g.save(); g.globalAlpha = Math.min(1, a * 2.4) * ease(z); g.translate(x, y); g.scale(s, s); g.drawImage(solid.canvas, -box.w / 2 - solid.pad, -box.h / 2 - solid.pad); g.restore();
  }
  on(t) { return t >= this.from && t < this.to; }
  async seek(t) { if (!this.reader) return; if (this.on(t)) await this.reader.frameAt(t - this.from); else if (this.reader.child) this.reader.close(); }
  async check() { if (this.reader) { await this.reader.frameAt(0); this.reader.close(); } }
  close() { this.reader?.close(); }
  draw(g, t) {
    if (!this.on(t)) return; if (this.thing) { this.pop(g, t); return; } const { box, theme: T } = this; const k = this.you ? landed(this, t) : near(this, t); if (k <= 0) return; const r = 22; const { x, y, w, h } = box; g.save(); g.globalAlpha = k; const lift = (1 - ease((t - this.from - (this.you ? SLIDE : 0)) / IN)) * 26; g.translate(0, lift);
    this.shade ??= softSpot(64, '#000000', 0.5); g.drawImage(this.shade, x - w * 0.1, y - h * 0.08, w * 1.2, h * 1.24);
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); if (this.picture && this.scene.thing === 'cut') { const p = Math.min(w, h) * 0.07; const s = Math.min((w - 2 * p) / this.picture.width, (h - 2 * p) / this.picture.height); g.fillStyle = T.bg; g.fillRect(x, y, w, h); g.drawImage(this.picture, x + (w - this.picture.width * s) / 2, y + (h - this.picture.height * s) / 2, this.picture.width * s, this.picture.height * s); } else if (this.picture) coverImage(g, this.picture, x, y, w, h, 1.02 + 0.06 * clamp((t - this.from) / (this.to - this.from)), 0.5, 0.5); else if (this.reader) g.drawImage(this.reader.canvas, x, y, w, h); else { g.fillStyle = T.bg; g.fillRect(x, y, w, h); } g.restore();
    for (const p of this.parts ?? []) { g.save(); p(g, t); g.restore(); g.globalAlpha = k; } roundBox(g, x, y, w, h, r, null, T.edge, 4); g.restore();
  }
}
// The thing with its shadow on the wall behind it, drawn once. A photo gets a thin white border, like a print.
function thingArt(picture, box, kind) {
  const pad = Math.round(Math.max(box.w, box.h) * 0.22); const make = () => createCanvas(box.w + 2 * pad, box.h + 2 * pad); const shape = make(); const s = shape.getContext('2d'); s.imageSmoothingQuality = 'high';
  if (kind === 'cut') s.drawImage(picture, pad, pad, box.w, box.h); else { const b = Math.max(6, Math.round(Math.min(box.w, box.h) * 0.035)); s.fillStyle = '#f7f5f0'; s.beginPath(); s.roundRect(pad, pad, box.w, box.h, 6); s.fill(); coverImage(s, picture, pad + b, pad + b, box.w - 2 * b, box.h - 2 * b, 1, 0.5, 0.5); }
  const canvas = make(); const g = canvas.getContext('2d'); const big = Math.max(box.w, box.h); g.save(); g.shadowColor = 'rgba(0, 0, 0, .42)'; g.shadowBlur = big * 0.09; g.shadowOffsetX = big * 0.018; g.shadowOffsetY = big * 0.045; g.drawImage(shape, 0, 0); g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = big * 0.022; g.shadowOffsetX = big * 0.004; g.shadowOffsetY = big * 0.01; g.drawImage(shape, 0, 0); g.restore(); g.drawImage(shape, 0, 0); return { canvas, pad };
}
function panelColors(theme) { const bg = theme.panel?.startsWith('#') ? theme.panel : theme.bg; const text = contrast(theme.onPanel ?? theme.text, bg) >= 6 ? theme.onPanel ?? theme.text : contrast('#ffffff', bg) > contrast('#0b0f14', bg) ? '#ffffff' : '#0b0f14'; return { ...theme, bg, panel: theme.bg, line: theme.line, text, onPanel: text, muted: readable(theme.muted ?? text, bg, text), accent: readable(theme.accent, bg, text, 3), edge: theme.accent }; }
