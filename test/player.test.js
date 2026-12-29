import './helpers.js'; import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { paths } from '../utils/config.js';
const code = fs.readFileSync(path.join(paths.root, 'dashboard', 'player.js'), 'utf8'); const nap = () => new Promise((r) => { setTimeout(r, 5); });
// Just enough of a page for this one file.
class El { constructor(o = {}) { this.kids = []; this.style = {}; this.on = {}; this.watchers = []; this.className_ = o.className ?? ''; this.text_ = o.text ?? ''; const el = this; this.classList = { contains: (n) => el.className_.split(' ').includes(n), toggle(n, yes) { const l = new Set(el.className_.split(' ').filter(Boolean)); if (yes) l.add(n); else l.delete(n); el.className_ = [...l].join(' '); } }; }
  get className() { return this.className_; } set className(v) { this.className_ = v; this.changed(); } get textContent() { return this.text_; } set textContent(v) { this.text_ = v; this.changed(); }
  changed() { for (const f of this.watchers) queueMicrotask(f); } append(k) { this.kids.push(k); } appendChild(k) { this.kids.push(k); return k; }
  addEventListener(n, f) { (this.on[n] ??= new Set()).add(f); } removeEventListener(n, f) { this.on[n]?.delete(f); } fire(n, e = { target: this }) { for (const f of [...(this.on[n] ?? [])]) f(e); } }
function page({ shown = true, sound = 200 } = {}) {
  const closed = []; const frames = []; const doc = new El(); const tally = new El({ className: 'tally' }); const job = new El({ text: 'Ready' }); doc.createElement = () => new El(); doc.getElementById = (id) => ({ tally, job })[id];
  const w = { document: doc, MutationObserver: class { constructor(f) { this.f = f; } observe(el) { el.watchers.push(this.f); } }, getComputedStyle: () => ({ display: shown ? 'flex' : 'none' }), matchMedia: () => ({ matches: false }), requestAnimationFrame: (f) => frames.push(f),
    AudioContext: class { createAnalyser() { return { frequencyBinCount: 256, getByteFrequencyData: (d) => d.fill(sound) }; } createMediaStreamSource() { return { connect() {} }; } close() { closed.push(1); } } };
  vm.createContext(w); vm.runInContext('let live = { wave: [] }; function setWave(x) { live = { wave: x }; }', w); vm.runInContext(code, w);
  const v = new El(); return { w, tally, job, v, say: (n) => { v.fire(n); doc.fire(n, { target: v }); }, bars: () => tally.kids[0].kids.map((b) => [Number.parseInt(b.style.height, 10), b.className]), closed, frames };
}
test('the display shows how far the video is, in the shape of its own voice', async () => {
  const { w, tally, job, bars } = page(); assert.equal(bars().length, 26); assert.ok(bars().every(([h, c]) => h === 10 && !c), 'flat when nothing is made');
  job.textContent = 'Drawing the video 50%'; tally.className = 'tally busy'; await nap(); assert.equal(bars().filter(([, c]) => !c).length, 13); assert.ok(bars().every(([h]) => h === 62));
  w.setWave([0.1, 0.2, 0.4, 0.2]); job.textContent = 'Drawing the video 100%'; await nap(); assert.equal(new Set(bars().map(([h]) => h)).size, 3); assert.equal(Math.max(...bars().map(([h]) => h)), 100); assert.ok(bars().every(([, c]) => !c));
  tally.className = 'tally'; job.textContent = 'Ready'; await nap(); assert.ok(bars().every(([h]) => h === 10));
});
test('the display moves with what plays, and goes flat when it stops', () => {
  const { v, say, bars, closed, frames } = page(); v.captureStream = () => ({ getAudioTracks: () => [{}] });
  say('playing'); assert.ok(bars().every(([h]) => h === 85)); say('playing'); assert.equal(frames.length, 1, 'one loop'); say('pause'); assert.ok(bars().every(([h]) => h === 10)); assert.equal(closed.length, 1); frames.pop()(); assert.equal(frames.length, 0, 'the loop ends'); say('playing'); assert.equal(frames.length, 1); say('emptied'); assert.equal(closed.length, 2);
});
test('no sound, a browser that can\'t, or a skin without the display: nothing happens', () => {
  for (const [o, stream] of [[{ shown: false }, () => ({ getAudioTracks: () => [{}] })], [{}, () => ({ getAudioTracks: () => [] })], [{}, undefined], [{}, () => { throw new Error('no'); }]]) { const { v, say, bars, frames } = page(o); v.captureStream = stream; say('playing'); assert.equal(frames.length, 0); assert.ok(bars().every(([h]) => h === 10)); }
});
