// Captions in the picture, word by word, in time with the voice. Every style stays inside one
// strip near the bottom that the scenes leave free, so it never covers other words.
import { FONT, contrast, drop, isColor, on, roundBox, textWidth } from './looks/kit.js';
import { guessWords, wordTimes } from './word-times.js';
import { RATE } from './tts.js';
import { UserError } from './logger.js';

export const CAPTIONS = {
  pop: { name: 'Pop', about: 'Each word jumps in as it is said' },
  marker: { name: 'Marker', about: 'A color block slides from word to word' },
  big: { name: 'Big words', about: 'One to three huge words at a time' },
  sing: { name: 'Sing along', about: 'The words fill with color as they are said' },
  look: { name: 'Match the look', about: 'One line, in the style of the look you picked' },
  clean: { name: 'Clean', about: 'Small and quiet, with no box' },
  off: { name: 'None', about: 'Nothing in the picture. The caption file for YouTube is still made' },
};
export function checkCaptions(style) { if (!Object.hasOwn(CAPTIONS, style)) throw new UserError(`The captions must be one of: ${Object.keys(CAPTIONS).join(', ')}`); return style; }

// The strip that belongs to the captions. Anything else on screen has to end above it, and the
// bar at the very bottom stays below it. In a Short it is above YouTube's own title and buttons.
export const captionArea = (W, H) => (H > W ? { x: 90, y: 1412, w: W - 180, h: 160 } : { x: 80, y: 866, w: W - 160, h: 176 });

// Puts a time on every word, from the sound. A silent stand-in (the previews) gets a guess.
export function addWordTimes(timeline, { language = 'en' } = {}) {
  const lines = timeline.scenes.flatMap((s) => s.sentences); if (!String(language).startsWith('en')) return timeline;
  const heard = lines.map((s) => ({ s, text: s.text, samples: timeline.audio.subarray(Math.round(s.start * RATE), Math.round(s.end * RATE)) })).filter((l) => l.samples.some((v) => v > 300 || v < -300)); if (!heard.length) return timeline;
  wordTimes(heard).forEach((words, i) => { const { s } = heard[i]; s.words = words.map((w) => ({ word: w.word, start: s.start + w.start, end: Math.min(s.end, s.start + w.end) }));
    // Exactly as long as its line. The Shorts cutter reads the line's times back from the caption file.
    s.words[0].start = s.start; s.words.at(-1).end = s.end; }); return timeline;
}

const LOOK = { // sizes for a wide picture and a tall one
  pop: { size: [86, 86], font: 'display', gap: 0.26, most: 7, bare: true }, marker: { size: [62, 70], font: 'bold', gap: 0.42, most: 8 }, big: { size: [130, 128], font: 'display', gap: 0.24, most: 3, long: 16, bare: true },
  sing: { size: [60, 68], font: 'bold', gap: 0.3, most: 9 }, clean: { size: [44, 54], font: 'bold', gap: 0.27, most: 12 },
};
const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const jump = (x) => { const k = Math.min(1, Math.max(0, x)); return k >= 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; }; // a little past its size, then back
const strong = (w) => /\d/.test(w) || /^[^a-z]*[A-Z]{3,}[^a-z]*$/.test(w) || /^(?:never|always|stop|free|now|scam|fake|money|warning|secret|nobody|everything|nothing)\b/i.test(w.replace(/^["'(“‘]+/, ''));

// Every look brings its own letters and its own colors for captions.
const family = (look, theme) => theme?.look?.fonts?.[look.font] ?? FONT[look.font];
// The word being said has to stand out. Some looks have no loud color for it (black, white and
// gray only), so then it borrows the look's other color, or its background.
const vivid = (c) => { const p = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.max(...p) - Math.min(...p) > 60; };
const known = new WeakMap(); // asked for every frame
export const colors = (t) => {
  if (known.has(t)) return known.get(t);
  const back = t.capBack ?? t.bg; const text = t.capText ?? t.text; const first = t.capHot ?? t.accent;
  const hot = [first, t.accent, t.bg, t.second].find((c) => isColor(c) && vivid(c) && contrast(c, back) >= 4.5) ?? first;
  const block = t.capBlock ?? t.accent; const seen = contrast(block, back) >= 1.8;
  const c = { back, text, hot, later: t.capLater ?? t.muted, block: seen ? block : hot, onBlock: seen ? t.onCapBlock ?? t.onAccent : on(hot), line: t.line }; known.set(t, c); return c;
};

// Splits each sentence into pieces that fit the strip, at a comma where it can.
export function pieces(timeline, style, W, H, theme) {
  const look = LOOK[style]; const tall = H > W; const size = look.size[tall ? 1 : 0]; const font = `${size}px ${family(look, theme)}`; const area = captionArea(W, H); const room = area.w - (look.bare ? 20 : 60); const out = [];
  for (const scene of timeline.scenes) for (const s of scene.sentences) {
    const words = (s.words ?? guessWords(s.text.split(/\s+/).filter(Boolean), s.start, s.end)).map((w) => { const show = look.bare ? w.word.replace(/^["“(]+|["”),.;:…]+$/g, '') || w.word : w.word; const text = style === 'big' ? show.toUpperCase() : show; return { ...w, text, wide: textWidth(text, font), strong: strong(w.word) }; }).filter((w) => /[\p{L}\p{N}$%&]/u.test(w.text));
    let now = []; let wide = 0; const close = () => { if (now.length) out.push({ words: now, start: now[0].start, end: now.at(-1).end, wide, size }); now = []; wide = 0; };
    words.forEach((w, i) => {
      const more = (now.length ? size * look.gap : 0) + w.wide; if (now.length && (wide + more > room || now.length >= look.most || (look.long && now.map((x) => x.text).join(' ').length + w.text.length > look.long))) close();
      now.push(w); wide += (now.length > 1 ? size * look.gap : 0) + w.wide; const left = words.length - i - 1; const stop = /[,;:.!?—]["')\]”’]*$/.test(w.word);
      if (left && stop && (now.length >= 3 || style === 'big') && (left > 1 || style === 'big')) close();
    }); close();
  }
  // Not one lonely word on a line, where the line before can spare one.
  for (let i = 1; i < out.length && style !== 'big'; i += 1) { const [a, b] = [out[i - 1], out[i]]; if (b.words.length === 1 && a.words.length > 3 && b.start - a.end < 0.25 && !/[.!?]["')\]”’]*$/.test(a.words.at(-1).word)) { const w = a.words.pop(); b.words.unshift(w); const g = size * look.gap; a.wide -= w.wide + g; b.wide += w.wide + g; a.end = a.words.at(-1).end; b.start = w.start; } }
  // It stays up through a short breath, so nothing flickers.
  out.forEach((p, i) => { const next = out[i + 1]?.start ?? Infinity; p.until = next - p.end < 0.7 ? next : p.end + 0.35; }); return out;
}

export class Captions {
  constructor({ W, H, theme, style = 'pop', timeline }) { Object.assign(this, { W, H, theme, style, tall: H > W, look: LOOK[checkCaptions(style)], area: captionArea(W, H) }); this.pieces = ['off', 'look'].includes(style) ? [] : pieces(timeline, style, W, H, theme); this.at = 0; }

  draw(ctx, t, theme = this.theme) {
    const { pieces: list, area, look, style } = this; const c = colors(theme); if (!list.length) return; const now = t + 0.04; // a hair early feels right on time
    let i = list[this.at]?.start <= now ? this.at : 0; while (i + 1 < list.length && list[i + 1].start <= now) i += 1; this.at = i; const p = list[i]; if (now < p.start || t >= p.until) return;
    const shrink = Math.min(1, (area.w - (look.bare ? 20 : 60)) / p.wide); const size = p.size * shrink; const gap = size * look.gap; const y = area.y + area.h / 2; let x = this.W / 2 - p.wide * shrink / 2; const spots = p.words.map((w) => { const s = { x, w: w.wide * shrink }; x += s.w + gap; return s; }); const left = spots[0].x; const wide = p.wide * shrink;
    let on = 0; p.words.forEach((w, k) => { if (w.start <= now) on = k; }); const since = now - p.words[on].start;
    ctx.save(); ctx.beginPath(); ctx.rect(0, area.y, this.W, area.h); ctx.clip(); const f = `${size}px ${family(look, theme)}`; const d = drop(f); ctx.font = f; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const outlined = (text, cx, scale, color, alpha = 1) => { ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, y); ctx.scale(scale, scale); ctx.textAlign = 'center'; ctx.strokeStyle = c.back; ctx.lineWidth = size * 0.2; ctx.strokeText(text, 0, d); ctx.fillStyle = color; ctx.fillText(text, 0, d); ctx.restore(); };
    const plate = (pad, tall, r) => { const b = { x: left - pad, y: y - size * tall / 2, w: wide + pad * 2, h: size * tall }; const own = theme.look?.caption?.plate; ctx.save(); if (own) own(ctx, { ...b, W: this.W, H: this.H, tall: this.tall, theme, t, piece: p }); else roundBox(ctx, b.x, b.y, b.w, b.h, r, c.back, c.line, 2); ctx.restore(); ctx.font = f; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; };
    if (style === 'pop') p.words.forEach((w, k) => { const age = now - w.start; if (age < 0) return; const lit = k === on; outlined(w.text, spots[k].x + spots[k].w / 2, 0.55 + 0.45 * jump(age / 0.2) + (lit ? 0.06 * (1 - ease((age - 0.1) / 0.3)) : 0), lit || w.strong ? c.hot : c.text, ease(age / 0.08)); });
    else if (style === 'big') { const age = now - p.start; const scale = 0.72 + 0.28 * jump(age / 0.2); p.words.forEach((w, k) => { const seen = now >= w.start; outlined(w.text, this.W / 2 + (spots[k].x + spots[k].w / 2 - this.W / 2) * scale, scale, k === on || (w.strong && seen) ? c.hot : c.text, seen ? 1 : 0.45); }); }
    else if (style === 'marker') {
      plate(34, 1.75, 20); const from = on ? spots[on - 1] : spots[0]; const to = spots[on]; const k = ease(since / 0.13); const bx = from.x + (to.x - from.x) * k; const bw = from.w + (to.w - from.w) * k; const pad = Math.min(16, gap * 0.45); roundBox(ctx, bx - pad, y - size * 0.62, bw + pad * 2, size * 1.24, 14, c.block);
      p.words.forEach((w, n) => { ctx.fillStyle = n === on && k > 0.5 ? c.onBlock : c.text; ctx.fillText(w.text, spots[n].x, y + d); });
    } else if (style === 'sing') {
      plate(34, 1.75, 20); p.words.forEach((w, n) => { const { x: wx, w: ww } = spots[n]; ctx.fillStyle = c.later; ctx.fillText(w.text, wx, y + d); const part = Math.min(1, Math.max(0, (now - w.start) / Math.max(0.05, w.end - w.start))); if (part > 0) { ctx.save(); ctx.beginPath(); ctx.rect(wx - 3, y - size, (ww + 6) * part, size * 2); ctx.clip(); ctx.fillStyle = n === on ? c.hot : c.text; ctx.fillText(w.text, wx, y + d); ctx.restore(); } });
    }
    else p.words.forEach((w, n) => outlined(w.text, spots[n].x + spots[n].w / 2, 1, c.text, 0.25 + 0.75 * ease((now - w.start + 0.05) / 0.15)));
    ctx.restore();
  }
}
