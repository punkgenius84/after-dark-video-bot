import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../dashboard/react-layout.js';

const L = globalThis.reactLayout; const film = { w: 1920, h: 1080 }; const phone = { w: 1080, h: 1920 }; const cam = { w: 1280, h: 720 };
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y; const inside = (b, p) => b.x >= 0 && b.y >= 0 && b.x + b.w <= p.W && b.y + b.h <= p.H;

test('whatever you place stays in the picture, in every shape and size', () => {
  for (const format of ['wide', 'short']) for (const main of [film, phone, { w: 640, h: 480 }, { w: 2560, h: 1080 }]) for (const me of [cam, phone, { w: 640, h: 480 }]) for (const mode of L.MODES) for (const shape of L.SHAPES) for (const size of [0, 0.14, 0.28, 0.5, 2]) for (const [x, y] of [[0, 0], [1, 1], [0.5, 0.2], [-3, 9]]) for (const side of ['left', 'right', 'above', 'below']) {
    const [spot] = L.cleanSpots([{ at: 0, mode, x, y, size, shape, side }], format); const p = L.place(format, main, me, spot); const say = JSON.stringify({ format, main, me, spot, p });
    for (const b of [p.main, p.me].filter(Boolean)) { assert.ok(inside(b, p), say); for (const v of [b.x, b.y, b.w, b.h]) assert.equal(v % 2, 0, say); }
    assert.equal(p.main === null, mode === 'me'); assert.equal(p.me === null, mode === 'off'); if (p.main) assert.ok(Math.abs(p.main.w / p.main.h - main.w / main.h) < 0.03, `the video is pulled out of shape: ${say}`);
    if (mode === 'beside') assert.ok(apart(p.main, p.me), `next to it covers nothing: ${say}`);
  }
});
test('a corner is a corner, also after you change the size', () => { for (const size of [0.2, 0.5]) { const b = L.place('wide', film, cam, { ...L.FIRST, size, x: 1, y: 1 }).me; assert.ok(Math.abs(1920 - b.x - b.w - 38) <= 2 && Math.abs(1080 - b.y - b.h - 38) <= 2); } });
test('dragging it somewhere puts it there', () => { for (const format of ['wide', 'short']) for (const [x, y] of [[0, 0], [0.3, 0.8], [1, 0.5]]) { const spot = { ...L.FIRST, x, y }; const b = L.place(format, film, cam, spot).me; const back = L.dragged(format, cam, spot, b.x, b.y); assert.ok(Math.abs(back.x - x) < 0.01 && Math.abs(back.y - y) < 0.01, JSON.stringify([x, y, back])); } });
test('pausing the video to talk pauses it in the reaction, and it goes on where it was', () => {
  const plays = L.cleanPlays([{ t: 2, at: 0, on: true }, { t: 5, at: 3, on: false }, { t: 9, at: 3, on: true }], 10); const w = (t) => L.whereAt(plays, t, 10);
  assert.deepEqual(w(1), { at: 0, on: false }); assert.deepEqual(w(4), { at: 2, on: true }); assert.deepEqual(w(7), { at: 3, on: false }); assert.deepEqual(w(10), { at: 4, on: true }); assert.deepEqual(w(30), { at: 10, on: false });
  const p = L.pieces({ spots: L.cleanSpots([], 'wide'), plays, seconds: 10, length: 20 }); assert.deepEqual(p.map((x) => [x.from, x.to, x.on]), [[0, 60, false], [60, 150, true], [150, 270, false], [270, 480, true], [480, 600, false]]); assert.equal(p.reduce((n, x) => n + x.to - x.from, 0), 600);
});
test('moving partway through cuts there and nowhere else', () => { const p = L.pieces({ spots: L.cleanSpots([{ at: 4, mode: 'off' }, { at: 0 }], 'wide'), plays: L.cleanPlays([], 60), seconds: 60, length: 10 }); assert.deepEqual(p.map((x) => [x.from, x.to, x.spot]), [[0, 120, 0], [120, 300, 1]]); assert.ok(Math.abs(p[1].at - 4) < 0.02); });
test('nothing odd gets through from the page', () => {
  const [s, ...more] = L.cleanSpots([null, 'x', { at: -5, mode: 'evil', x: 'a', y: Infinity, size: 99, shape: '../x', side: 'above' }], 'wide'); assert.equal(more.length, 0); assert.deepEqual(s, { at: 0, mode: 'over', x: 1, y: 1, size: L.SIZE.most, shape: 'camera', side: 'right' });
  assert.deepEqual(L.cleanPlays([{ t: 'x', at: 1 }, { t: 1, at: -2 }, null], 5), [{ t: 0, at: 0, on: true }]); assert.equal(L.cleanSpots([{ at: 3, mode: 'me' }, { at: 3.04, mode: 'off' }], 'wide').length, 1);
});
