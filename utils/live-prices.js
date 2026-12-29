// The real daily prices of the coins a subject is about, as a page the writer can take figures
// from. The AI never fills a price in by itself, so without this a video on a coin has none.
// It is an extra: when the prices can't be had, the video is written without them.
import { COINS, PRICE_SOURCE, coinCode, dailyPrices } from './charts/prices.js';
import { change, longDate, price } from './charts/numbers.js';
import { findFigures } from '../agents/fact-check-agent.js';
import { Logger } from './logger.js';

const log = new Logger('prices'); const PLAIN = new Set(['btc', 'eth', 'xrp', 'doge', 'xlm', 'ltc', 'hbar', 'xmr']); // these letters mean nothing else
export function coinsIn(text) {
  const out = []; for (const w of String(text).match(/[\p{L}]+/gu) ?? []) { const code = coinCode(w); if (!code || out.includes(code)) continue; const byName = w.toLowerCase() !== code; if (byName ? /^\p{Lu}/u.test(w) || ['bitcoin', 'ethereum', 'dogecoin', 'litecoin', 'solana', 'cardano', 'ripple', 'monero'].includes(w.toLowerCase()) : PLAIN.has(code) || w === w.toUpperCase()) out.push(code); } return out.slice(0, 2);
}
const DAYS = 30; const by = (v) => `${v < 0 ? 'down' : 'up'} ${Math.abs(v).toFixed(1)}%`;
export async function livePrices(text, { fetchImpl = fetch, now = Date.now() } = {}) {
  const codes = coinsIn(text); const lines = []; const targets = codes.length === 1 ? [...new Map(findFigures(text).filter((f) => f.money).map((f) => [f.value, f])).values()].slice(0, 3) : [];
  for (const code of codes) try {
    const { points } = await dailyPrices(code, DAYS, { fetchImpl, now }); const last = points.at(-1); const first = points[0]; const week = points.findLast((p) => p.at <= last.at - 7 * 86400000); const hi = points.reduce((m, p) => (p.value > m.value ? p : m)); const lo = points.reduce((m, p) => (p.value < m.value ? p : m)); const name = COINS[code];
    lines.push(`${name}${name.toLowerCase() === code ? '' : ` (${code.toUpperCase()})`}: ${price(last.value)} on ${longDate(last.at)}, the newest daily price.`); if (week) lines.push(`${name} is ${by(change(week.value, last.value))} in 7 days, from ${price(week.value)} on ${longDate(week.at)}.`); lines.push(`${name} is ${by(change(first.value, last.value))} since ${longDate(first.at)}, when it was ${price(first.value)}.`, `Highest daily price of ${name} in that time: ${price(hi.value)} on ${longDate(hi.at)}. Lowest: ${price(lo.value)} on ${longDate(lo.at)}.`);
    for (const f of targets) { const x = f.value / last.value; if (x >= 1.05) lines.push(`${f.text.startsWith('$') ? f.text : price(f.value)} is about ${x >= 10 ? Math.round(x).toLocaleString('en-US') : x.toFixed(1)} times the newest daily price of ${name}.`); }
  } catch (error) { log.info(`No daily ${COINS[code]} prices this time: ${error.message}`); }
  return lines.length ? { name: `${PRICE_SOURCE.name}, one price a day`, url: PRICE_SOURCE.url, kind: 'prices', text: lines.join('\n') } : null;
}
