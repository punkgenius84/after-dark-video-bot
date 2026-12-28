// Draws the video, one frame at a time, on a canvas. What it looks like comes from the look
// (utils/looks); the measuring is in utils/looks/stage.js. A frame depends on its time only,
// so a preview and the finished video are the same picture.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { FONT, clamp, coverImage, dice, drop, ease, mix, roundBox, softSpot, sprite, swing, textWidth } from './looks/kit.js';
import { over, shade, shadeFor } from './looks/backdrop.js';
import { Variety, kindName, toned } from './looks/vary.js';
import { ClipReader } from './clips.js';
import { PLAIN, Stage, merge } from './looks/stage.js';
import { COVERS, LEAVES, MOVES, SOLID, resting } from './looks/moves.js';
import { THEMES } from './looks.js';
import { captionPieces } from './timeline.js';
import { clearAt, drawBack, underCaptions } from './footage-look.js';
import { Captions } from './captions.js';

export const FORMATS = { wide: { W: 1920, H: 1080 }, short: { W: 1080, H: 1920 } };
const LEAVE = 0.28; const STILL = 4.6; // seconds without anything new before something small happens
 const TIGHT = { title: { max: 96, short: 84, min: 30 }, head: { max: 54, short: 58, min: 30 }, list: 'rows', row: { gap: 8, space: 24, badge: 48, air: 4, shift: null } };

function turnOf(scene, time, stage) { if (kindName(scene.kind) !== 'title' || time.end - time.start < 9.5 || stage.face || stage.beside || stage.back) return 0; const mid = (time.start + time.end) / 2; const at = time.sentences.slice(1).map((s) => s.start).filter((t) => t - time.start > 4 && time.end - t > 3.5).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0]; return at ?? 0; }

export class VideoPainter {
  // textless: everything but the words, so a test can measure what is behind them.
  // variant: the video's number from vary.js, or null for a look as it was designed.
  // captionStyle: a function that draws the captions in place of the look, see drawCaption.
  constructor({ script, timeline, theme, format, captions = true, endLine = '', faces = {}, textless = false, variant = null, captionStyle = null }) {
    Object.assign(this, { script, timeline, captions, endLine, faces, textless, variant, captionStyle, theme: theme.look ? theme : { ...THEMES.ink, ...theme } }); this.look = this.theme.look; if (variant !== null) this.theme = toned(this.theme, variant);
    const { W, H } = FORMATS[format]; this.W = W; this.H = H; this.tall = H > W;
    this.canvas = createCanvas(W, H); this.ctx = this.canvas.getContext('2d', { alpha: false });
    // captions: true for the look's own line, or the name of a style in captions.js.
    const style = captions === true ? 'look' : captions || 'off'; this.captions = style !== 'off'; this.wordy = this.captions && style !== 'look' ? new Captions({ W, H, theme: this.theme, style, timeline }) : null;
    this.pieces = style === 'look' ? captionPieces(timeline, this.tall ? 26 : 46) : [];
  }

  async prepare() {
    const { W, H, tall, look, theme, timeline, script } = this; const set = merge(merge(PLAIN, look.set), tall ? look.tall : null); this.set = set; const count = script.scenes.length; const vary = this.variant === null ? null : new Variety({ variant: this.variant, look, set, tall, faces: this.faces }); this.shift = vary?.shift ?? 0;
    const themes = script.scenes.map((_, i) => look.sceneTheme?.(theme, i) ?? theme); const drops = []; for (const [i, scene] of script.scenes.entries()) { drops.push(scene.backdrop && scene.kind !== 'image' && scene.kind !== 'clip' ? await this.backdrop(scene, i, themes[i]) : null); if (drops[i]?.theme) themes[i] = drops[i].theme; }
    this.scenery = look.scenery({ W, H, tall, theme, themes, count, captions: this.captions, seconds: timeline.seconds, scenes: timeline.scenes, icons: script.scenes.map((s) => s.icon), kinds: script.scenes.map((s) => s.kind) });
    this.scenes = [];
    // Everything is measured here, before the first frame, so text that can't fit stops the job at once.
    for (const [index, scene] of script.scenes.entries()) {
      const time = timeline.scenes[index]; const pick = vary?.next(scene, index) ?? null; const cover = pick?.cover ? COVERS[pick.cover] : look.cover;
      const make = async (tight, name = null, from = 0, shown = scene) => { const how = name && { ...pick, name, noIcon: name === 'side' || name === 'full' || (name === 'cards' && scene.items.length > 2) || (name === 'columns' && scene.items.some((x) => x.length > 26)) }; const used = how ? merge(set, vary.settings(name, pick, scene)) : set; const stage = new Stage({ painter: this, scene: shown, time, index, theme: themes[index], set: tight ? merge(set, TIGHT) : used, cover, tight, pick: how, from }); return { stage, bare: await stage.build() }; };
      // A lot of words: first without the drawing and with less air, and only then is it too much.
      let made = null; for (const name of [...(pick?.layouts ?? []).filter((n) => scene.back?.mode !== 'window' || !['cards', 'columns', 'side', 'full'].includes(n)), null]) { try { made = await make(false, name); break; } catch (error) { if (error.code !== 'bad_script') throw error; } } // A clip in a frame leaves the words less room. If they don't fit beside it, it goes behind them.
      const wide = scene.back?.mode === 'window' ? { ...scene, back: { ...scene.back, mode: 'behind' } } : scene; if (!made && wide !== scene) try { made = await make(false, null, 0, wide); } catch (error) { if (error.code !== 'bad_script') throw error; }
      made ??= await make(true, null, 0, wide); const { stage, bare } = made; vary?.took(scene.kind, stage.layout, stage.icon && pick?.side);
      // The same words for a long time: half way they are set another way, at the start of a sentence.
      const turn = vary && !bare && !stage.tight ? turnOf(scene, time, stage) : 0; if (turn) for (const name of vary.next(scene, index).layouts) { try { const { stage: two } = await make(false, name, turn); for (const p of stage.parts) Object.assign(p, { until: turn - 0.1, gone: 0.26 }); stage.parts.push(...two.parts); vary.took(scene.kind, two.layout, null); stage.second = two.layout; break; } catch (error) { if (error.code !== 'bad_script') throw error; } } const drop_ = drops[index]; if (drop_) this.dress(drop_, stage, time);
      this.scenes.push({ ...time, stage, parts: stage.parts, index, bare, theme: themes[index], kind: scene.kind, picture: scene.kind === 'image' || stage.full, seconds: time.end - time.start, layout: `${kindName(scene.kind)}:${stage.layout}`, cover, leave: stage.set.leave, backdrop: drop_ }); this.enliven(this.scenes.at(-1));
    }
    this.marks = this.scenes.map((s) => s.start / timeline.seconds); return this;
  }

  /* a picture or a video in place of the look's background */
  async backdrop(scene, index, theme) {
    const b = scene.backdrop; const { W, H } = this; const beside = b.place === 'beside' && scene.kind !== 'compare' && !this.faces[index]; const picture = b.image ? await loadImage(b.image) : null; if (beside) return { ...b, beside, picture }; const { a, ground } = shadeFor(theme, picture); return { ...b, beside, picture, a, theme: over(theme, ground), W, H };
  }
  dress(d, stage, time) {
    const { W, H } = this; const area = stage.beside ?? { x: 0, y: 0, w: W, h: H }; d.area = area; if (d.clip) stage.parts.unshift({ clip: new ClipReader(d.clip, area.w, area.h, { loop: d.loop !== false, ...(d.own ? { own: d.own } : {}) }), from: time.start - (d.from ?? 0), at: time.start - 1, move: 'backdrop', texts: [], pace: 0.45 });
    const all = stage.parts.filter((p) => p.make && p.role !== 'icon'); const side = (a, how) => how(...all.map(a)); if (!d.beside) { const x = side((p) => p.x, Math.min); const y = side((p) => p.y, Math.min); d.areas = all.length ? [{ x, y, w: side((p) => p.x + p.w, Math.max) - x, h: side((p) => p.y + p.h, Math.max) - y }] : []; }
  }
  drawBackdrop(ctx, scene, t) {
    const { backdrop: d } = scene; const { x, y, w, h } = d.area; const { theme } = scene; if (this.textless !== 'bare') { if (d.picture) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); this.pan(ctx, d.picture, scene, t, d.area, d.focus); ctx.restore(); } else ctx.drawImage(scene.parts.find((p) => p.move === 'backdrop').clip.canvas, x, y, w, h); }
    if (d.beside) { ctx.fillStyle = theme.accent; if (this.tall) ctx.fillRect(x, y + h - 8, w, 8); else ctx.fillRect(x ? x : w - 8, y, 8, h); return; } ctx.drawImage(d.shade, 0, 0);
  }

  /* life in a long scene: when nothing new came for a while, something small happens */
  enliven(scene) {
    const { parts, stage, start, end } = scene; scene.beats = []; if (scene.picture) return; const events = [...new Set([...parts.filter((p) => p.move !== 'live' && p.move !== 'round' && p.move !== 'backdrop' && p.move !== 'back').map((p) => Math.max(start, p.at)), ...(stage.focus ?? []).map((f) => f.at)])].sort((a, b) => a - b); let from = start;
    for (const e of [...events, end - 0.6]) { const gap = e - from; if (gap > STILL + 0.8) { const n = Math.ceil(gap / STILL); for (let i = 1; i < n; i += 1) scene.beats.push(from + gap * i / n); } from = Math.max(from, e); }
    const long = end - start > 6; const role = (r) => parts.filter((p) => p.role === r); const icons = role('icon'); const heads = [...role('title'), ...role('head')].filter((p) => p.hot); const figure = role('figure')[0]; const rows = role('row'); const r = dice((this.variant ?? 0) + scene.index * 13 + 3);
    if (long) { for (const p of icons) p.push = 0.05; if (!rows.length) for (const p of role('title')) p.push = 0.022; if (figure) figure.push = 0.03; } for (const p of parts) if (p.push) p.life = [p.at + p.pace, p.until ?? end];
    for (const f of (stage.focus ?? []).slice(rows.length)) (rows[f.row].swells ??= []).push(f.at);
    const can = [heads.length && 'stress', icons[0]?.other && 'turn', (figure || rows.length || role('title').length) && 'swell'].filter(Boolean); let k = Math.floor(r() * 2); let stressed = false; scene.beats.forEach((t) => { const now = (list) => list.findLast((p) => p.at <= t) ?? list[0]; let what = can[k % can.length]; k += 1; if (what === 'stress' && stressed) { what = can[k % can.length]; k += 1; } if (what === 'stress') { stressed = true; for (const p of heads) p.hotAt = t; } else if (what === 'turn') (now(icons).turns ??= []).push(t); else if (what === 'swell') { const on = (stage.focus ?? []).findLast((f) => f.at <= t)?.row; const p = figure ?? (rows.length ? rows[on ?? 0] : now(role('title'))); if (!p.gone) (p.swells ??= []).push(t); } });
  }
  // Light that passes behind the words when a scene begins, and with every beat.
  glow(ctx, scene, t) {
    const { look, W, H } = this; if (look.vary?.glow === false || scene.backdrop || (scene.stage.back && !scene.stage.pane) || scene.picture) return; const from = [scene.start, ...scene.beats].findLast((b) => t >= b); if (from === undefined) return; const k = (t - from) / 1.7; if (k >= 1 || (from === scene.start && !scene.index)) return; const { theme } = scene; this.lamps ??= new Map(); const key = theme.bg + theme.main; if (!this.lamps.has(key)) this.lamps.set(key, softSpot(128, theme.hush(mix(theme.bg, theme.main, 0.22), 6), 0.85)); const way = scene.index % 2 ? -1 : 1; const x = W / 2 + way * (swing(k) - 0.5) * W * 1.5; const s = Math.max(W, H) * 0.62; ctx.globalAlpha = Math.sin(Math.PI * k) ** 1.5 * 0.8; ctx.drawImage(this.lamps.get(key), x - s / 2, H * (0.42 + 0.1 * way) - s / 2, s, s); ctx.globalAlpha = 1;
  }
  // A still never stands still: it drifts, and in a long scene it moves on to another part of itself.
  pan(ctx, picture, scene, t, area = { x: 0, y: 0, w: this.W, h: this.H }, focus = [0.5, 0.5]) {
    const { start, seconds, index } = scene; scene.path ??= (() => { const r = dice((this.variant ?? 0) * 3 + index + 1); const n = Math.max(1, Math.round(seconds / 5)); const tight = (index + (this.variant ?? 0)) % 2; return Array.from({ length: n }, (_, i) => { const close = n === 1 ? tight : (i + tight) % 2; const z = 1.02 + (close ? 0.12 : 0) + r() * 0.03; const go = close ? -0.06 : 0.08; const [a, b] = [focus[0] + (r() - 0.5) * (close ? 0.5 : 0.2), focus[1] + (r() - 0.5) * (close ? 0.4 : 0.1)].map((v) => clamp(v, 0.1, 0.9)); const d = (r() > 0.5 ? 1 : -1) * 0.12; return { z0: z, z1: z + go, x0: clamp(a - d), x1: clamp(a + d), y: b }; }); })();
    const { path } = scene; const each = seconds / path.length; const at = clamp((t - start) / seconds) * path.length; const i = Math.min(path.length - 1, Math.floor(at)); const u = at - i; const view = (p, v) => [p.z0 + (p.z1 - p.z0) * v, p.x0 + (p.x1 - p.x0) * v, p.y]; let now = view(path[i], u); if (i) { const k = swing(u * each / 1.1); if (k < 1) { const old = view(path[i - 1], 1); now = now.map((v, j) => old[j] + (v - old[j]) * k); } } coverImage(ctx, picture, area.x, area.y, area.w, area.h, ...now);
  }

  sceneAt(t) { return this.scenes.find((s) => t < s.end) ?? this.scenes.at(-1); }

  // Gets the next frame of any video in this scene. Call it before draw(). Only the
  // scene on screen keeps a reader open.
  async seek(t) {
    const scene = this.sceneAt(t);
    if (this.playing !== scene) { this.close(); this.playing = scene; }
    for (const p of scene.parts) if (p.clip) await p.clip.frameAt(Math.max(0, t - p.from));
  }
  // Opens the owner's own clips once, so a broken one is found before the long part.
  async checkClips() { for (const s of this.scenes) for (const p of s.parts) if (p.clip?.check) { await p.clip.frameAt(0); p.clip.close(); } }
  close() { for (const p of this.playing?.parts ?? []) p.clip?.close(); this.playing = null; }

  // Parts are painted when their scene comes up and let go after it, so a long video doesn't fill the memory.
  show(scene) { if (this.shown === scene) return; for (const p of this.shown?.parts ?? []) if (p.make) { p.image = null; p.lit = null; p.back = null; } if (this.shown?.backdrop) this.shown.backdrop.shade = null; this.shown = scene; const more = (p, paint) => sprite(p.w + p.pad * 2, p.h + p.pad * 2, (g) => { g.translate(p.pad, p.pad); paint(g); });
    for (const p of scene.parts) if (p.make && !p.image) { p.image = p.make(); if (p.hotAt) p.lit = more(p, p.hot); if (p.turns) p.back = more(p, p.other); } const d = scene.backdrop; if (d && !d.beside) d.shade ??= shade(this.W, this.H, scene.theme, d.a, d.areas); }

  draw(t) {
    const { ctx, W, H, look, set } = this; const scene = this.sceneAt(t); const last = scene === this.scenes.at(-1); this.show(scene); const { theme } = scene;
    const info = { scene, index: scene.index, since: t - scene.start, left: scene.end - t, part: clamp((t - scene.start) / scene.seconds), seconds: this.timeline.seconds, theme, last };
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; if (!scene.backdrop || scene.backdrop.beside) { ctx.save(); this.scenery.draw(ctx, t + this.shift, info); ctx.restore(); this.glow(ctx, scene, t); } if (scene.backdrop) this.drawBackdrop(ctx, scene, t);
    const leave = last ? 0 : ease(1 - (scene.end - t) / LEAVE); const go = LEAVES[scene.leave ?? set.leave]; const aside = 1 - clearAt(scene.stage.back, t);
    for (const p of scene.parts) {
      const raw = clamp((t - p.at) / p.pace); if (t < p.at) continue; const k = ease(raw); if (p.move === 'back') { ctx.globalAlpha = 1; drawBack(ctx, p, t, { W, H, theme, look }); if (scene.stage.back && !scene.stage.pane) underCaptions(ctx, this, theme); continue; } const out = leave && !p.stay ? go(p, leave) : { a: 1, dx: 0, dy: 0 };
      ctx.globalAlpha = (SOLID.has(p.move) ? 1 : Math.min(1, k * 1.25)) * out.a * aside * (p.until ? 1 - ease((t - p.until) / (p.gone ?? 0.45)) : 1); if (ctx.globalAlpha <= 0 || p.move === 'backdrop') continue;
      if (p.whole) { const { picture: pic } = p; if (p.soft) ctx.drawImage(p.soft, 0, 0, W, H); const s = Math.min(W / pic.width, H / pic.height); ctx.drawImage(pic, (W - pic.width * s) / 2, (H - pic.height * s) / 2, pic.width * s, pic.height * s); continue; }
      if (p.move === 'picture') { this.pan(ctx, p.picture, scene, t); continue; }
      if (p.move === 'screen') { ctx.drawImage(p.clip.canvas, 0, 0, W, H); if (p.stay) underCaptions(ctx, this, theme); continue; }
      const moved = out.dx || out.dy || out.s; if (moved) { ctx.save(); ctx.translate(Math.round(out.dx), Math.round(out.dy)); if (out.s) { ctx.translate(W / 2, H / 2); ctx.scale(out.s, out.s); ctx.translate(-W / 2, -H / 2); } }
      if (p.move === 'live') { ctx.save(); p.draw(ctx, t, k, raw, info); ctx.restore(); } else if (p.move === 'round') this.window(p, k, theme, t); else if (raw >= 1 && (p.push || p.swells || p.turns || p.lit)) this.rest(ctx, p, t); else MOVES[p.move](ctx, p, k, raw, t);
      if (moved) ctx.restore();
    }
    ctx.globalAlpha = 1; this.cover(t, scene, info); ctx.globalAlpha = 1; if (this.wordy) { if (!this.textless) this.wordy.draw(ctx, t, theme); } else this.drawCaption(t, theme); if (scene.bare) return;
    ctx.save(); look.progress(ctx, clamp(t / this.timeline.seconds), { W, H, tall: this.tall, theme, t, marks: this.marks, index: scene.index, captions: this.captions }); ctx.restore();
  }

  // A part that has come in and still moves a little.
  rest(ctx, p, t) {
    let s = p.life ? 1 + p.push * clamp((t - p.life[0]) / Math.max(1, p.life[1] - p.life[0])) : 1; for (const b of p.swells ?? []) if (t > b && t < b + 1.1) s *= 1 + 0.03 * Math.sin(Math.PI * (t - b) / 1.1) ** 2; let turn = 1; let image = p.image; let side = 0; for (const b of p.turns ?? []) if (t > b) { const k = swing((t - b) / 0.6); turn = Math.cos(Math.PI * k); if (k >= 0.5) side += 1; } if (side % 2) image = p.back ?? image; const dy = p.move === 'float' ? Math.sin(t * 1.1) * 8 : 0; const how = { s, turn, dy };
    resting(ctx, p, image, how); if (p.lit && t >= p.hotAt) resting(ctx, p, p.lit, { ...how, k: ease((t - p.hotAt) / 0.7) });
  }

  // The talking face, in the shape this look cuts its windows.
  window(p, k, theme, t) {
    const { ctx, look } = this; const r = p.size / 2; const cx = p.x + r; const cy = p.y + r + (1 - k) * 40; const shape = look.window ?? ((g, x, y, q) => { g.arc(x, y, q, 0, Math.PI * 2); });
    ctx.save(); ctx.beginPath(); shape(ctx, cx, cy, r - 6); ctx.clip(); ctx.drawImage(p.clip.canvas, cx - r, cy - r, p.size, p.size); ctx.restore();
    ctx.beginPath(); shape(ctx, cx, cy, r - 6); ctx.strokeStyle = look.windowLine?.(theme) ?? theme.accent; ctx.lineWidth = look.windowWidth ?? 6; ctx.stroke();
  }

  // Something that goes over the picture while one scene becomes the next. Half way, all of it is covered.
  cover(t, scene, info) {
    if (this.scenes.length < 2) return; const near = t - scene.start < scene.end - t ? scene.index : scene.index + 1; const next = this.scenes[near]; const before = this.scenes[near - 1]; const cover = next?.cover; if (!cover || !before) return;
    const [a, b] = [Math.min(cover.before, before.seconds * 0.3), Math.min(cover.after, next.seconds * 0.3)]; const d = t - next.start; if (d < -a || d >= b) return;
    const { ctx, W, H } = this; ctx.save(); cover.draw(ctx, d < 0 ? (d + a) / a * 0.5 : 0.5 + d / b * 0.5, { W, H, tall: this.tall, t, index: next.index, from: before.theme, to: next.theme, theme: info.theme, scenery: this.scenery }); ctx.restore();
  }

  // Captions in the way of this look, or in one that was handed in: captionStyle(ctx, { piece, t, W, H, tall, y,
  // theme, look, scene, index, textless }), where piece is { start, end, words: [{ word, start, end }] } and y the middle
  // of the caption line. It draws one caption, and answers { x, y, w, h, size, color } of its words, so a test can
  // measure them. Leave the letters out when textless is set.
  drawCaption(t, theme) {
    const piece = this.pieces.find((p) => t >= p.start - 0.05 && t < p.end + 0.2); if (!piece) return; const { ctx, W, H, tall, look } = this;
    if (this.captionStyle) { const scene = this.sceneAt(t); ctx.save(); this.spoken = this.captionStyle(ctx, { piece, t, W, H, tall, y: tall ? 1490 : 948, theme, look, scene, index: this.pieces.indexOf(piece), textless: this.textless }) ?? null; ctx.restore(); return; } const C = look.caption ?? {};
    const size = (tall ? 62 : 50) * (C.scale ?? 1); const family = look.fonts?.caption ?? look.fonts?.bold ?? FONT.bold; const said = (w) => (C.caps ? w.toLocaleUpperCase() : w); const font = `${size}px ${family}`; const space = size * (C.space ?? 0.28);
    const widths = piece.words.map((w) => textWidth(said(w.word), font)); let total = widths.reduce((a, b) => a + b, 0) + space * (widths.length - 1); const shrink = Math.min(1, (W - 180) / total); total *= shrink; const px = size * shrink;
    const y = (tall ? 1490 : 948) + (C.dy ?? 0); const pad = C.pad ?? 30; let x = (W - total) / 2; const h = size * (C.tall ?? 1.7);
    ctx.save(); (C.plate ?? plainPlate)(ctx, { x: x - pad, y: y - h / 2, w: total + 2 * pad, h, W, H, tall, theme, t, piece }); const f = `${px}px ${family}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const d = drop(f); this.spoken = { x, y: y - px / 2, w: total, h: px, size: px, color: theme.capText };
    piece.words.forEach((w, i) => {
      const now = t >= w.start && t < w.end; const wide = widths[i] * shrink; let color = now ? theme.capHot : theme.capText;
      if (C.now === 'block' && now && !this.textless) { color = theme.onCapBlock; ctx.fillStyle = theme.capBlock; const e = px * 0.12; ctx.beginPath(); ctx.roundRect(x - e, y - px * 0.62, wide + e * 2, px * 1.24, C.round ?? 0); ctx.fill(); }
      if (C.now === 'marker' && now && !this.textless) { color = theme.onCapBlock; ctx.fillStyle = theme.capBlock; ctx.beginPath(); ctx.moveTo(x - 6, y - px * 0.5); ctx.lineTo(x + wide + 8, y - px * 0.58); ctx.lineTo(x + wide + 5, y + px * 0.54); ctx.lineTo(x - 9, y + px * 0.6); ctx.fill(); }
      if (C.now === 'under') { color = theme.capText; if (now) { ctx.fillStyle = theme.capHot; ctx.fillRect(x, y + px * 0.5, wide * ease((t - w.start) / 0.12), px * 0.1); } }
      if (C.now === 'reveal' && !now && t < w.start) color = theme.capLater;
      if (!this.textless) { ctx.font = f; ctx.fillStyle = color; ctx.fillText(said(w.word), x, y + d); } x += wide + space * shrink;
    });
    ctx.restore();
  }
}
function plainPlate(g, { x, y, w, h, theme }) { roundBox(g, x, y, w, h, 18, theme.capBack, theme.line, 2); }
