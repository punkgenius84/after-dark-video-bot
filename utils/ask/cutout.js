// One thing without what is around it: a clock, a poster, a hammer. Works with a picture that is
// see-through already, and with one on a plain background, like most shop photos. A thing in a busy
// photo can't be cut out cleanly this way, so then this answers null and it gets a small frame.
import { createCanvas, loadImage } from '@napi-rs/canvas';

const MOST = 1100; // the longest side while it is worked on
const PLAIN = 26; // how far a background may differ from itself, out of 442
const far = (d, i, c) => Math.sqrt((d[i] - c[0]) ** 2 + (d[i + 1] - c[1]) ** 2 + (d[i + 2] - c[2]) ** 2);
const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];

// Gives { canvas, w, h }, cut close around the thing, or null.
export async function cutOut(from, { most = MOST } = {}) {
  let im; try { im = await loadImage(from); } catch { return null; } const s = Math.min(1, most / Math.max(im.width, im.height)); const W = Math.max(2, Math.round(im.width * s)); const H = Math.max(2, Math.round(im.height * s)); const canvas = createCanvas(W, H); const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, W, H);
  const image = g.getImageData(0, 0, W, H); const d = image.data; const edge = []; for (let x = 0; x < W; x += 1) edge.push(x, (H - 1) * W + x); for (let y = 1; y < H - 1; y += 1) edge.push(y * W, y * W + W - 1);
  const clear = edge.filter((i) => d[i * 4 + 3] < 24).length / edge.length; const alpha = clear > 0.5 ? null : backdrop(d, W, H, edge); if (clear <= 0.5 && !alpha) return null; if (alpha) for (let i = 0; i < W * H; i += 1) d[i * 4 + 3] = alpha[i];
  const box = keepMain(d, W, H); if (!box) return null; const { x, y, w, h, area, touch } = box;
  // Cut off by the side of the photo, next to nothing, or nearly all of it: not one clean thing.
  if (touch > 0.05 || area < W * H * 0.025 || Math.max(w, h) < 120 * Math.min(1, most / 600) || (alpha && area > W * H * 0.9) || area / (w * h) < 0.12) return null;
  g.clearRect(0, 0, W, H); g.putImageData(image, 0, 0); const out = createCanvas(w + 4, h + 4); out.getContext('2d').drawImage(canvas, x, y, w, h, 2, 2, w, h); return { canvas: out, w: w + 4, h: h + 4 };
}

// A plain background goes, from the sides inwards, with the soft shadow under the thing. What has the
// same color inside the thing, like the face of a white clock, stays.
function backdrop(d, W, H, edge) {
  const c = [0, 1, 2].map((k) => middle(edge.map((i) => d[i * 4 + k]))); if (edge.filter((i) => far(d, i * 4, c) < PLAIN).length / edge.length < 0.9) return null;
  const gray = Math.max(...c) - Math.min(...c) < 22; const N = W * H; const out = new Uint8Array(N); const list = new Int32Array(N); let n = 0; for (const i of edge) if (!out[i] && far(d, i * 4, c) < PLAIN * 1.4) { out[i] = 1; list[n] = i; n += 1; }
  const shadow = (i) => { const r = d[i * 4]; const v = d[i * 4 + 1]; const b = d[i * 4 + 2]; return gray && Math.max(r, v, b) - Math.min(r, v, b) < 16 && c[1] - v < 95; };
  for (let k = 0; k < n; k += 1) { const i = list[k]; const x = i % W; const y = (i / W) | 0; for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < W - 1], [i - W, y > 0], [i + W, y < H - 1]]) { if (!ok || out[j]) continue; const away = far(d, j * 4, c); const step = Math.abs(d[j * 4] - d[i * 4]) + Math.abs(d[j * 4 + 1] - d[i * 4 + 1]) + Math.abs(d[j * 4 + 2] - d[i * 4 + 2]); if (away < PLAIN * 0.8 || (step < 7 && shadow(j))) { out[j] = 1; list[n] = j; n += 1; } } }
  // The last pixels of the thing hold some of the background. That part is taken out of them.
  const a = new Uint8Array(N); for (let i = 0; i < N; i += 1) { if (out[i]) continue; const x = i % W; const y = (i / W) | 0; let near = 0; for (let v = -2; v <= 2; v += 1) for (let u = -2; u <= 2; u += 1) { const p = x + u; const q = y + v; if (p >= 0 && q >= 0 && p < W && q < H && out[q * W + p]) near += 1; }
    if (!near) { a[i] = 255; continue; } let inside = 0; let most = 0; for (let v = -3; v <= 3; v += 1) for (let u = -3; u <= 3; u += 1) { const p = x + u; const q = y + v; if (p < 0 || q < 0 || p >= W || q >= H) continue; const j = q * W + p; if (!out[j]) { const f = far(d, j * 4, c); if (f > most) { most = f; inside = j; } } } const mine = far(d, i * 4, c); const k = most ? Math.min(1, mine / most) : 1; a[i] = Math.round(255 * Math.max(0, Math.min(1, (k - 0.12) / 0.7))); if (k < 0.92) for (let t = 0; t < 3; t += 1) d[i * 4 + t] = d[inside * 4 + t]; }
  return a;
}
// Specks around it go. A pair of shoes or a set of keys stays together.
function keepMain(d, W, H) {
  const N = W * H; const of = new Int32Array(N); const parts = [null]; const list = new Int32Array(N);
  for (let s = 0; s < N; s += 1) { if (of[s] || d[s * 4 + 3] < 40) continue; const id = parts.length; let n = 1; list[0] = s; of[s] = id; const p = { n: 0, x0: W, y0: H, x1: 0, y1: 0 }; for (let k = 0; k < n; k += 1) { const i = list[k]; const x = i % W; const y = (i / W) | 0; p.n += 1; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < W - 1], [i - W, y > 0], [i + W, y < H - 1]]) if (ok && !of[j] && d[j * 4 + 3] >= 40) { of[j] = id; list[n] = j; n += 1; } } parts.push(p); }
  const top = Math.max(0, ...parts.slice(1).map((p) => p.n)); if (!top) return null; const keep = new Set(parts.flatMap((p, i) => (p && p.n > top * 0.03 ? [i] : []))); const kept = [...keep].map((i) => parts[i]); for (let i = 0; i < N; i += 1) if (of[i] ? !keep.has(of[i]) : d[i * 4 + 3] >= 12 && !beside(of, keep, i, W, N)) d[i * 4 + 3] = 0;
  const x = Math.min(...kept.map((p) => p.x0)); const y = Math.min(...kept.map((p) => p.y0)); const x1 = Math.max(...kept.map((p) => p.x1)); const y1 = Math.max(...kept.map((p) => p.y1)); let touch = 0; for (let i = 0; i < W; i += 1) touch += (keep.has(of[i]) ? 1 : 0) + (keep.has(of[(H - 1) * W + i]) ? 1 : 0); for (let i = 0; i < H; i += 1) touch += (keep.has(of[i * W]) ? 1 : 0) + (keep.has(of[i * W + W - 1]) ? 1 : 0);
  return { x, y, w: x1 - x + 1, h: y1 - y + 1, area: kept.reduce((n, p) => n + p.n, 0), touch: touch / (2 * (W + H)) };
}
const beside = (of, keep, i, W, N) => [i - 1, i + 1, i - W, i + W].some((j) => j >= 0 && j < N && keep.has(of[j]));
