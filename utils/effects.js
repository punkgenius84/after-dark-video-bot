// Small sounds for the picture: a soft whoosh when the scene changes, a tick for each line that
// comes in, a hit when a big number lands. All made here or played on the CC0 recordings.
import { bulletTimes } from './timeline.js';
import { dice, loadKit, playSample, R } from './music.js';

// Air moving past: noise through a filter that opens and closes. Loudest at `at`.
function whoosh(at, gain, seed, { long = 0.62, low = 350, high = 2600, way = 1 } = {}) {
  const start = Math.max(0, Math.round((at - long * 0.55) * R)); const total = Math.round(long * R); const d = dice(`whoosh ${seed}`); const buf = [new Float32Array(total), new Float32Array(total)];
  for (let c = 0; c < 2; c += 1) { let l = 0; let b = 0; for (let i = 0; i < total; i += 1) { const x = i / total; const open = Math.sin(Math.PI * x ** 0.85) ** 2; const f = 2 * Math.sin(Math.PI * (low + (high - low) * open) / R); const n = d.next() * 2 - 1; l += f * b; const h = n - l - 0.9 * b; b += f * h; const side = 1 + (c ? way : -way) * (x - 0.5) * 1.1; buf[c][i] = b * open * gain * side; } }
  return { start, end: start + total, bus: 1, mix(o, from, n) { const a = Math.max(0, from - start); const z = Math.min(total, from + n - start); for (let i = a; i < z; i += 1) { const k = start + i - from; o.L[k] += buf[0][i]; o.R[k] += buf[1][i]; o.sendL[k] += buf[0][i] * 0.25; o.sendR[k] += buf[1][i] * 0.25; } } };
}
// A small round tick, a little higher for each line of a list.
function pop(at, gain, step = 0) {
  const start = Math.round(at * R); const total = Math.round(0.13 * R); const f = 520 * 2 ** ([0, 2, 4, 7, 9, 12][step % 6] / 12);
  return { start, end: start + total, bus: 1, mix(o, from, n) { const a = Math.max(0, from - start); const z = Math.min(total, from + n - start); for (let i = a; i < z; i += 1) { const t = i / R; const turn = f * t + f * 0.6 * 0.012 * (1 - Math.exp(-t / 0.012)); const v = (Math.sin(2 * Math.PI * turn) + 0.25 * Math.sin(4 * Math.PI * turn)) * Math.exp(-t / 0.032) * Math.min(1, t / 0.0015) * gain; const k = start + i - from; o.L[k] += v; o.R[k] += v; o.sendL[k] += v * 0.35; o.sendR[k] += v * 0.35; } } };
}

// What happens on screen and when. The times are worked out the same way as in scenes.js.
export function moments(script, timeline) {
  const list = []; const last = script.scenes.length - 1;
  script.scenes.forEach((s, i) => {
    const time = timeline.scenes[i]; if (i > 0) list.push({ kind: i === last ? 'last' : 'scene', at: time.start });
    if (['points', 'steps', 'compare'].includes(s.kind)) bulletTimes(s.items, time.sentences).forEach((at, k) => list.push({ kind: { bad: 'bad', ok: 'ok', risk: 'risk' }[s.kind === 'points' ? s.marks?.[k] : ''] ?? 'line', at, step: k }));
    if (s.kind === 'number') { const said = time.sentences.find((x) => x.text.includes(s.big.replace(/[^\d.,]/g, '').replace(/[.,]$/, '') || s.big)) ?? time.sentences[0]; list.push({ kind: 'number', at: Math.max(time.start + 0.3, said.start - 0.1) }); }
  });
  return list.sort((a, b) => a.at - b.at);
}

// Turns the moments into sounds. Never two on top of each other: the bigger one stays.
export async function effectVoices(list, { seed = '' } = {}) {
  const { one } = await loadKit(); const rank = { number: 3, last: 2, scene: 2, bad: 1, risk: 1, ok: 1, line: 0 }; const kept = [];
  for (const m of list) { const near = kept.at(-1); if (near && m.at - near.at < 0.4) { if (rank[m.kind] > rank[near.kind]) kept[kept.length - 1] = m; continue; } kept.push(m); }
  const out = []; kept.forEach((m, n) => {
    if (m.kind === 'scene' || m.kind === 'last') out.push(whoosh(m.at, 0.2, `${seed} ${n}`, { way: n % 2 ? 1 : -1, high: m.kind === 'last' ? 3400 : 2600 }));
    if (m.kind === 'number') { const s = one.swellshort; const lead = Math.min(m.at, s.peak / R, 1.1); out.push(playSample({ ...s, at: s.at + s.peak - Math.round(lead * R), length: Math.round(lead * R) }, { at: m.at - lead, gain: 0.09, send: 0.2, release: 0.02 }), playSample(one.boom, { at: m.at, gain: 0.5, send: 0.25 }), playSample(one.cym, { at: m.at, gain: 0.08, send: 0.3, hold: 1.2, release: 1 })); }
    if (m.kind === 'bad') out.push(playSample(one.tomlo, { at: m.at, gain: 0.26, send: 0.15, ratio: 0.8, hold: 0.25 }), playSample(one.tomlo2, { at: m.at + 0.11, gain: 0.3, send: 0.15, ratio: 0.67, hold: 0.3 }));
    if (m.kind === 'ok') out.push(playSample(one.glock_C6, { at: m.at, gain: 0.05, send: 0.4, ratio: 0.5, hold: 0.3 }), playSample(one.glock_C6, { at: m.at + 0.09, gain: 0.06, send: 0.4, ratio: 0.749, hold: 0.5 }));
    if (m.kind === 'risk') out.push(playSample(one.wood, { at: m.at, gain: 0.16, send: 0.25, ratio: 0.8 }), playSample(one.wood, { at: m.at + 0.1, gain: 0.13, send: 0.25, ratio: 0.8 }));
    if (m.kind === 'line') out.push(pop(m.at, 0.15, m.step));
  });
  return { voices: out.filter((v) => v.end > v.start).sort((a, b) => a.start - b.start), count: kept.length };
}
