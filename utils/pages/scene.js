// Draws a [source] scene: the page as it really looks, then in on the line, then a marker
// over it. The picture itself is never changed. The marker, the shade around it and the
// name and date above are drawn over or beside it.
import { loadImage } from '@napi-rs/canvas';
import { FONT, drop, textWidth } from '../draw.js';
import { bulletTimes } from '../timeline.js';
import { longDate } from '../charts/numbers.js';
import { clamp, ease, faded, glide, isDark, mix, oneLine, seeThrough } from '../visual-box.js';

const MARKER = '#ffdf3d';

// box: where the page goes, under the heading that the look draws.
export async function sourceScene({ scene, time, theme, box: room, tall }) {
  const { page } = scene; const { shot } = page; const F = FONT; const t0 = time.start + 0.1; const line = await loadImage(shot.lineFile); const top = shot.topFile ? await loadImage(shot.topFile) : null; const s = shot.scale;
  // The name and the dates over the page.
  const size = tall ? 36 : 32; const nameFont = `${size}px ${F.bold}`; const dates = [shot.written ? `Page dated ${longDate(shot.written)}` : '', `Seen ${longDate(shot.seen)}`].filter(Boolean).join('  ·  '); let small = size - 4; while (small > 20 && textWidth(dates, `${small}px ${F.text}`) > room.w) small -= 1; const dateFont = `${small}px ${F.text}`;
  const y1 = room.y; const dateWidth = textWidth(dates, dateFont); const both = [...new Set([page.name, page.host])].join(', '); const label = textWidth(both, nameFont) <= room.w - (tall ? 0 : dateWidth + 40) ? both : page.host; const put = (ctx, text, x, y, font, color) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px'; ctx.fillText(text, x, y + drop(font)); };
  const under = y1 + (tall ? 2 * size * 1.35 : size * 1.5) + 12; const f = { x: room.x, y: under, w: room.w, h: room.y + room.h - under };
  // How far in. The marked rows have to fit, be readable on a phone, and not be blown up past what the picture holds.
  const a = shot.marks; const mark = { x: Math.min(...a.map((l) => l.x)), y: Math.min(...a.map((l) => l.y)) }; mark.w = Math.max(...a.map((l) => l.x + l.w)) - mark.x; mark.h = Math.max(...a.map((l) => l.y + l.h)) - mark.y;
  const view = (im, zoom, cx, cy) => { const w = im.width / s; const h = im.height / s; const vw = f.w / zoom; const vh = f.h / zoom; return { zoom, x: vw >= w ? (w - vw) / 2 : clamp(cx - vw / 2, 0, w - vw), y: vh >= h ? (h - vh) / 2 : clamp(cy - vh / 2, 0, h - vh) }; };
  const far = Math.max(f.w / (line.width / s), Math.min(f.h / (line.height / s), 1.3)); const near = Math.max(far, Math.min(f.w / (mark.w + 90), f.h / (mark.h + 60), s * 1.15)); const [mx, my] = [mark.x + mark.w / 2, mark.y + mark.h / 2];
  const wide = view(line, far, mx, my); const close = view(line, near, mx, my); const topZoom = top ? f.w / (top.width / s) : 1; const topDown = top ? Math.max(0, top.height / s - f.h / topZoom) : 0;
  // The marker goes on when the line is spoken, or as soon as it is in view.
  const long = time.end - time.start; const spoken = bulletTimes([page.words], time.sentences)[0] ?? time.start; const useTop = Boolean(top) && long > 5.5; const last = Math.max(t0 + 1.6, time.end - 2.2);
  const slide = useTop ? clamp(spoken - 1.9, t0 + 1.5, Math.max(t0 + 1.5, last - 1.9)) : t0; const inAt = slide + (useTop ? 0.75 : 0.9); const markAt = Math.max(inAt + 0.75, Math.min(spoken + 0.1, last)); const rowTime = Math.min(0.55, 1.5 / a.length);
  const paint = (ctx, im, v, dy) => { const dw = im.width / s * v.zoom; const dh = im.height / s * v.zoom; const px = f.x - v.x * v.zoom; const py = f.y - v.y * v.zoom + dy; ctx.drawImage(im, px, py, dw, dh); };
  const light = shot.light > 0.45;
  return { draw(ctx, t) {
    const k = ease((t - t0 - 0.15) / 0.5); if (k <= 0) return; const lift = (1 - k) * 60;
    faded(ctx, k, () => {
      if (tall) { put(ctx, oneLine(label, nameFont, room.w), room.x, y1 + size * 0.6, nameFont, theme.text); put(ctx, oneLine(dates, dateFont, room.w), room.x, y1 + size * 1.95, dateFont, theme.muted); }
      else { put(ctx, oneLine(label, nameFont, room.w - dateWidth - 40), room.x, y1 + size * 0.7, nameFont, theme.text); put(ctx, dates, room.x + room.w - dateWidth, y1 + size * 0.7, dateFont, theme.muted); }
      ctx.save(); ctx.beginPath(); ctx.roundRect(f.x, f.y + lift, f.w, f.h, 18); ctx.clip(); ctx.fillStyle = light ? '#ffffff' : '#101010'; ctx.fillRect(f.x, f.y + lift, f.w, f.h);
      const go = useTop ? glide((t - slide) / 0.75) : 1; const zoom = glide((t - inAt) / 0.85); const creep = 1 + 0.025 * clamp((t - inAt) / 9); // it never stands quite still
      // The top of the page, moving down to its title.
      if (go < 1) paint(ctx, top, { zoom: topZoom, x: 0, y: topDown * glide((t - t0 - 0.6) / Math.max(0.9, slide - t0 - 0.9)) }, lift - go * (f.h + 26)); if (go > 0) {
        const v = { zoom: mix(wide.zoom, close.zoom, zoom) * creep }; const cx = mix(wide.x + f.w / wide.zoom / 2, close.x + f.w / close.zoom / 2, zoom); const cy = mix(wide.y + f.h / wide.zoom / 2, close.y + f.h / close.zoom / 2, zoom); Object.assign(v, view(line, v.zoom, cx, cy)); const dy = lift + (1 - go) * (f.h + 26); if (go < 1) { ctx.fillStyle = theme.bg; ctx.fillRect(f.x, f.y + dy - 26, f.w, 26); ctx.fillStyle = light ? '#ffffff' : '#101010'; ctx.fillRect(f.x, f.y + dy, f.w, f.h); }
        paint(ctx, line, v, dy); const on = (l) => [f.x + (l.x - v.x) * v.zoom, f.y + (l.y - v.y) * v.zoom + dy, l.w * v.zoom, l.h * v.zoom];
        const shade = ease((t - markAt) / 0.6) * 0.3; if (shade > 0) { const [x, y, w, h] = on(mark); const p = 16; ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.roundRect(x - p, y - p, w + 2 * p, h + 2 * p, 14); ctx.fillStyle = `rgba(0,0,0,${shade})`; ctx.fill('evenodd'); }
        a.forEach((l, i) => { const q = glide((t - markAt - i * rowTime) / rowTime); if (q <= 0) return; const [x, y, w, h] = on(l); const px = h * 0.16; const py = h * 0.12; ctx.save(); ctx.globalCompositeOperation = light ? 'multiply' : 'source-over'; ctx.fillStyle = light ? MARKER : seeThrough(MARKER, 0.32); ctx.beginPath(); ctx.roundRect(x - px, y - py, (w + 2 * px) * q, h + 2 * py, h * 0.16); ctx.fill(); ctx.restore(); });
      }
      ctx.restore(); ctx.beginPath(); ctx.roundRect(f.x, f.y + lift, f.w, f.h, 18); ctx.strokeStyle = isDark(theme.bg) ? theme.line : '#00000026'; ctx.lineWidth = 3; ctx.stroke();
    });
  } };
}
