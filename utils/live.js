// What the run tells the dashboard while it works: log lines, results and the shape
// of the voice. Only real events go through here. Silent when nobody listens.
const listening = process.argv.includes('--json');
export const tell = (message) => { if (listening) process.stdout.write(`@@${JSON.stringify(message)}\n`); };
export const note = (text) => tell({ log: String(text).slice(0, 220) });

// The loudest point of every eighth of a second, from 0 to 100.
export function peaks(samples, rate, perSecond = 8) {
  const step = Math.round(rate / perSecond); const out = [];
  for (let i = 0; i < samples.length; i += step) { let top = 0; const end = Math.min(samples.length, i + step); for (let k = i; k < end; k += 4) top = Math.max(top, Math.abs(samples[k])); out.push(Math.round(top / 327.68)); }
  return out;
}
