// Where you and the video you react to stand in the picture, and which moment of that video shows
// when. The page draws its preview with these sums and utils/react.js makes the video with the same
// ones, so what you place is what you get. Plain sums only: nothing in here touches the page.
globalThis.reactLayout = (() => {
  const FRAMES = { wide: { W: 1920, H: 1080 }, short: { W: 1080, H: 1920 } }; const MODES = ['over', 'beside', 'me', 'off']; const SHAPES = ['camera', 'square', 'circle']; const SIZE = { least: 0.14, most: 0.75, usual: 0.28 }; const EDGE = 0.02;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)); const even = (v) => Math.round(v / 2) * 2; const box = (x, y, w, h) => ({ x: even(x), y: even(y), w: Math.max(2, even(w)), h: Math.max(2, even(h)) });
  // As big as it can be with all of it showing, in the middle of a space.
  const whole = (from, s) => { const k = Math.min(s.w / from.w, s.h / from.h); const w = from.w * k; const h = from.h * k; return box(s.x + (s.w - w) / 2, s.y + (s.h - h) / 2, w, h); };
  // The small picture of you: size is the part of the frame it takes, so an upright phone video isn't suddenly huge.
  function mine(me, spot, { W, H }) {
    const a = spot.shape === 'camera' ? me.w / me.h : 1; const area = clamp(spot.size, SIZE.least, SIZE.most) ** 2 * W * H; let w = Math.sqrt(area * a); let h = w / a; const k = Math.min(1, W * (1 - 2 * EDGE) / w, H * (1 - 2 * EDGE) / h); w *= k; h *= k; const [mx, my] = [W * EDGE, W * EDGE]; const b = box(mx + clamp(spot.x) * (W - 2 * mx - w), Math.max(0, my + clamp(spot.y) * (H - 2 * my - h)), w, h);
    return { ...b, r: spot.shape === 'circle' ? Math.floor(Math.min(b.w, b.h) / 2) : Math.round(Math.min(b.w, b.h) * 0.07) };
  }
  // Next to each other: nothing of the video is covered.
  function beside(main, side, { W, H }) {
    const a = main.w / main.h;
    if (H > W) { const h = Math.min(H * 0.6, W / a); const mh = H - h; const up = side === 'above'; return { main: whole(main, { x: 0, y: up ? mh : 0, w: W, h }), me: { ...box(0, up ? 0 : h, W, mh), r: 0 } }; }
    const g = W * 0.015; const room = W - 3 * g; const tall = H - 2 * g; const mw = Math.max(W * 0.26, room - tall * a); const w = room - mw; const h = w / a; const mh = Math.min(tall, Math.max(h, mw * 1.1)); const left = side === 'left';
    return { main: box(left ? 2 * g + mw : g, (H - h) / 2, w, h), me: { ...box(left ? g : 2 * g + w, (H - mh) / 2, mw, mh), r: Math.round(W * 0.012) } };
  }
  // Everything for one moment: where the video is, where you are, and if something has to fill the rest.
  function place(format, main, me, spot) {
    const F = FRAMES[format]; const all = { x: 0, y: 0, w: F.W, h: F.H }; const full = (b) => b.w >= F.W - 2 && b.h >= F.H - 2; let out;
    if (spot.mode === 'me') { const k = (me.w / me.h) / (F.W / F.H); out = { main: null, me: { ...(Math.min(k, 1 / k) < 0.55 ? whole(me, all) : box(0, 0, F.W, F.H)), r: 0 } }; } else if (spot.mode === 'beside') out = beside(main, spot.side, F); else out = { main: whole(main, all), me: spot.mode === 'off' ? null : mine(me, spot, F) };
    return { ...out, ...F, fill: !full(out.main ?? out.me) };
  }
  // The other way around: from where you dragged it to, back to x and y.
  function dragged(format, me, spot, left, top) { const { W, H } = FRAMES[format]; const b = mine(me, spot, { W, H }); const m = W * EDGE; const part = (v, room) => (room <= 0 ? 0.5 : clamp((v - m) / room)); return { x: part(left, W - 2 * m - b.w), y: part(top, H - 2 * m - b.h) }; }

  const num = (v, or) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : or);
  const FIRST = { at: 0, mode: 'over', x: 1, y: 1, size: SIZE.usual, shape: 'camera', side: '' };
  // Only what we know, in order, and one of them at the very start.
  function cleanSpots(raw, format) {
    const out = []; const sides = format === 'short' ? ['below', 'above'] : ['right', 'left'];
    for (const s of Array.isArray(raw) ? raw : []) { if (!s || typeof s !== 'object') continue; const spot = { at: Math.max(0, num(s.at, 0)), mode: MODES.includes(s.mode) ? s.mode : 'over', x: clamp(num(s.x, 1)), y: clamp(num(s.y, 1)), size: clamp(num(s.size, SIZE.usual), SIZE.least, SIZE.most), shape: SHAPES.includes(s.shape) ? s.shape : 'camera', side: sides.includes(s.side) ? s.side : sides[0] }; const same = out.findIndex((o) => Math.abs(o.at - spot.at) < 0.1); if (same < 0) out.push(spot); else out[same] = spot; }
    out.sort((a, b) => a.at - b.at); if (!out.length) out.push({ ...FIRST, side: sides[0] }); out[0].at = 0; return out;
  }
  const spotAt = (spots, t) => { let i = 0; while (i + 1 < spots.length && spots[i + 1].at <= t + 1e-6) i += 1; return i; };
  // plays: every time the video was started, stopped or moved while you recorded, as { t, at, on }.
  // t is the time in your recording and at the time in the video.
  function cleanPlays(raw, seconds) { const out = []; for (const p of Array.isArray(raw) ? raw : []) { const t = num(p?.t, NaN); const at = num(p?.at, NaN); if (!(t >= 0) || !(at >= 0)) continue; out.push({ t, at: Math.min(at, seconds), on: p.on === true }); } out.sort((a, b) => a.t - b.t); return out.length ? out : [{ t: 0, at: 0, on: true }]; }
  // What the video shows at a moment of your recording. Before its first start it waits on that picture, and after its end on the last one.
  function whereAt(plays, t, seconds) { let p = null; for (const x of plays) { if (x.t > t + 1e-6) break; p = x; } if (!p) return { at: Math.min(plays[0].at, seconds), on: false }; const at = p.on ? p.at + t - p.t : p.at; return at >= seconds ? { at: seconds, on: false } : { at, on: p.on }; }
  // The whole reaction in pieces in which nothing changes its place or stops. Times are whole frames of 1/30 second.
  function pieces({ spots, plays, seconds, length }) {
    const f = (t) => Math.round(t * 30); const end = f(length); const marks = new Set([0, end]); for (const s of spots) marks.add(f(s.at)); for (const p of plays) { marks.add(f(p.t)); if (p.on) marks.add(f(p.t + seconds - p.at)); }
    const list = [...marks].filter((m) => m >= 0 && m <= end).sort((a, b) => a - b); const out = []; for (let i = 0; i + 1 < list.length; i += 1) { const [a, z] = [list[i], list[i + 1]]; const spot = spotAt(spots, (a + 0.5) / 30); const w = whereAt(plays, (a + 0.5) / 30, seconds); const at = w.on ? Math.max(0, w.at - 0.5 / 30) : w.at; const last = out.at(-1); if (last && last.spot === spot && last.on === w.on && Math.abs((w.on ? last.at + (a - last.from) / 30 : last.at) - at) < 0.05) last.to = z; else out.push({ from: a, to: z, spot, at, on: w.on }); }
    return out;
  }
  return { FRAMES, MODES, SHAPES, SIZE, FIRST, place, dragged, cleanSpots, cleanPlays, spotAt, whereAt, pieces };
})();
