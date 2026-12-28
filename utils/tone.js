// Does a recording sound natural, or boxy and muffled? A copy repeats the tone of its
// sample, so this is worth knowing before anything is made from it. It looks at where
// the energy of the speech sits, averaged over the talking parts.
const SIZE = 1024;
function power(re, im) { // a plain radix-2 FFT, in place
  for (let i = 1, j = 0; i < SIZE; i += 1) { let bit = SIZE >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= SIZE; len <<= 1) for (let i = 0; i < SIZE; i += len) for (let k = 0; k < len / 2; k += 1) { const a = -2 * Math.PI * k / len; const c = Math.cos(a); const s = Math.sin(a); const p = i + k; const q = p + len / 2; const x = re[q] * c - im[q] * s; const y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; }
}
// Decibels of each band against the whole, 100 Hz to 10 kHz.
export function toneOf(samples, rate) {
  const frames = []; const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));
  for (let i = 0; i + SIZE <= samples.length; i += SIZE) { let sum = 0; for (let k = i; k < i + SIZE; k += 1) sum += samples[k] * samples[k]; frames.push([i, sum]); }
  if (frames.length < 20) return null; const loud = [...frames].sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(frames.length * 0.5)); const step = Math.max(1, Math.floor(loud.length / 300)); const total = new Float64Array(SIZE / 2);
  for (let n = 0; n < loud.length; n += step) { const re = Float64Array.from(window, (w, k) => w * samples[loud[n][0] + k]); const im = new Float64Array(SIZE); power(re, im); for (let k = 0; k < SIZE / 2; k += 1) total[k] += re[k] * re[k] + im[k] * im[k]; }
  const band = (from, to) => { let s = 0; for (let k = Math.ceil(from * SIZE / rate); k < Math.min(SIZE / 2, to * SIZE / rate); k += 1) s += total[k]; return s; }; const all = band(100, 10000) || 1; const dB = (from, to) => 10 * Math.log10(band(from, to) / all + 1e-9);
  return { body: dB(250, 600), clear: dB(2000, 3000), air: dB(3000, 6000) };
}
