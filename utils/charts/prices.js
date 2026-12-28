// Daily crypto prices for the charts, from exchange-api. It is free, needs no key, and its
// data is CC0, which allows a video that earns money. The big price sites (CoinGecko, Binance,
// Kraken, Gemini, CoinPaprika, DefiLlama) limit their free data to personal use or bar publishing it.
// What it doesn't have: the hour of each price, and the name of the market it comes from.
// The chart says "one price a day" for that reason. A day it misses stays a gap.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../config.js';
import { UserError } from '../logger.js';
import { DAY } from './numbers.js';

export const PRICE_SOURCE = { name: 'exchange-api', url: 'https://github.com/fawazahmed0/exchange-api', licence: 'CC0' };
const FIRST = Date.UTC(2024, 2, 6); // nothing older exists there
export const COINS = { btc: 'Bitcoin', eth: 'Ethereum', xrp: 'XRP', sol: 'Solana', ada: 'Cardano', doge: 'Dogecoin', xlm: 'Stellar', ltc: 'Litecoin', link: 'Chainlink', avax: 'Avalanche', hbar: 'Hedera', dot: 'Polkadot', bnb: 'BNB', trx: 'TRON', xmr: 'Monero' };
export function coinCode(text) { const t = String(text).trim().toLowerCase(); if (Object.hasOwn(COINS, t)) return t; if (t === 'ripple') return 'xrp'; return Object.keys(COINS).find((k) => COINS[k].toLowerCase() === t) ?? null; }

const stamp = (at) => new Date(at).toISOString().slice(0, 10);
const places = (date, coin) => [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${coin}.min.json`, `https://${date}.currency-api.pages.dev/v1/currencies/${coin}.min.json`];

// The price of one day, or null when the day isn't there. A file for another day doesn't count.
async function dayPrice(date, coin, fetchImpl) {
  let trouble = null;
  for (const url of places(date, coin)) try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(15000), redirect: 'error' }); if (response.status === 404) { await response.body?.cancel(); continue; } if (!response.ok) throw new Error(`it answered ${response.status}`);
    const chunks = []; let size = 0; for await (const c of response.body) { size += c.length; if (size > 500_000) throw new Error('the answer is far too big'); chunks.push(c); }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8')); const v = data?.[coin]?.usd; if (data?.date !== date || typeof v !== 'number' || !(v > 0 && v < 1e9)) continue; return v;
  } catch (error) { trouble = error; }
  if (trouble) throw trouble; return null;
}

const shelf = (coin) => path.join(paths.data, 'prices', `${coin}.json`);
function kept(coin) { try { const d = JSON.parse(fs.readFileSync(shelf(coin), 'utf8')); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch { return {}; } }
function keep(coin, all) { try { fs.mkdirSync(path.dirname(shelf(coin)), { recursive: true }); const next = `${shelf(coin)}.${process.pid}`; fs.writeFileSync(next, JSON.stringify(all)); fs.renameSync(next, shelf(coin)); } catch { /* it asks again next time */ } }

// One bad day stands out: far from both neighbours, which agree with each other.
export function dropBadDays(points) {
  const bad = points.filter((p, i) => { const [a, b] = [points[i - 1], points[i + 1]]; return a && b && Math.abs(a.value / b.value - 1) < 0.15 && Math.abs(p.value / ((a.value + b.value) / 2) - 1) > 0.4; });
  return { points: points.filter((p) => !bad.includes(p)), bad };
}

// [{ at, value }], oldest first. Days that aren't there are left out, never filled in.
export async function dailyPrices(coin, days, { fetchImpl = fetch, now = Date.now() } = {}) {
  const today = Math.floor(now / DAY) * DAY; const from = today - days * DAY; if (from < FIRST) throw new UserError(`The free price list starts on March 6, 2024, so ${days} days is too far back. Pick fewer.`, 'bad_chart');
  const have = kept(coin); const want = []; for (let at = from; at <= today; at += DAY) if (!(typeof have[stamp(at)] === 'number' && have[stamp(at)] > 0)) want.push(stamp(at));
  let next = 0; let failed = 0; let why = null;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < want.length && failed < 8) { const date = want[next]; next += 1; try { const v = await dayPrice(date, coin, fetchImpl); if (v) have[date] = v; } catch (error) { failed += 1; why = error; } } }));
  if (want.length) keep(coin, have);
  const all = []; for (let at = from; at <= today; at += DAY) if (have[stamp(at)] > 0) all.push({ at, value: have[stamp(at)] });
  const { points, bad } = dropBadDays(all); const late = points.length ? (today - points.at(-1).at) / DAY : Infinity;
  if (points.length < Math.max(5, (days + 1) * 0.9 - 2) || late > 3) throw new UserError(`Couldn't get enough ${COINS[coin]} prices for that chart (${points.length} of ${days + 1} days${why ? `, ${why.cause?.code ?? why.message}` : ''}). Check your internet and try again, or take the chart out.`, 'no_prices');
  return { points, bad: bad.map((p) => stamp(p.at)) };
}
