// Daily prices from before March 2024. Bitcoin and Ethereum: the last trade of each day in the
// biggest open trading pool on Ethereum, read from the chain itself. That record is public and
// can't be edited. Every other coin, and older days: a price file of your own.
// Not used on purpose: Chainlink's terms (version 6.0, August 18, 2026) bar getting its data with
// a program that isn't theirs, and the big price sites limit their free data to personal use.
import fs from 'node:fs';
import path from 'node:path';
import { paths, writeJsonFile } from '../config.js';
import { UserError } from '../logger.js';
import { COINS, dropBadDays } from '../charts/prices.js';
import { DAY, csvRows, longDate } from '../charts/numbers.js';

export const OLD_SOURCE = { name: 'Uniswap trades on Ethereum', url: 'https://docs.uniswap.org/contracts/v3/reference/core/interfaces/pool/IUniswapV3PoolEvents' };
const NODES = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://1rpc.io/eth', 'https://eth.llamarpc.com'];
const SWAP = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
// price: from the pool's own number to dollars. USDC has 6 decimals, wrapped Bitcoin 8 and ether 18.
const POOLS = { btc: { pool: '0x99ac8ca7087fa4a2a1fb6357269965a2014abc35', what: 'WBTC for USDC', price: (r) => r * 100 }, eth: { pool: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640', what: 'ether for USDC', price: (r) => 1e12 / r } };
const FIRST = Date.UTC(2021, 5, 1); const Q96 = 2 ** 96; const hex = (n) => `0x${n.toString(16)}`; const stamp = (at) => new Date(at).toISOString().slice(0, 10);

class Chain {
  constructor({ fetchImpl = fetch, nodes = NODES } = {}) { this.fetchImpl = fetchImpl; this.nodes = nodes; this.at = 0; this.why = null; this.times = new Map(); }
  // Several questions in one go. A node that can't answer is left for the next one.
  async ask(calls) {
    for (; this.at < this.nodes.length; this.at += 1) for (let go = 0; go < 2; go += 1) try {
      const r = await this.fetchImpl(this.nodes[this.at], { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))), signal: AbortSignal.timeout(25000) }); if (r.status === 429 && !go) { await r.body?.cancel(); await new Promise((y) => { setTimeout(y, 2500); }); continue; } if (!r.ok) throw new Error(`it answered ${r.status}`);
      const chunks = []; let size = 0; for await (const c of r.body) { size += c.length; if (size > 12e6) throw new Error('the answer is far too big'); chunks.push(c); } const data = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!Array.isArray(data) || data.length !== calls.length) throw new Error(data?.error?.message ?? 'its answer can\'t be used'); const out = []; for (const d of data) { if (d.error) throw new Error(d.error.message); out[d.id] = d.result; } return out;
    } catch (error) { this.why = `${new URL(this.nodes[this.at]).hostname}: ${error.cause?.code ?? error.message}`; break; }
    throw new UserError(`The old prices couldn't be read from the Ethereum network just now (${String(this.why).slice(0, 160)}). Add a price file of your own, or try again later.`, 'no_prices');
  }
  async blocks(numbers) { const need = numbers.filter((n) => !this.times.has(n)); for (let i = 0; i < need.length; i += 20) { const part = need.slice(i, i + 20); (await this.ask(part.map((n) => ['eth_getBlockByNumber', [hex(n), false]]))).forEach((b, k) => { if (!b?.timestamp) throw new UserError('The Ethereum network gave no time for a block. Try again later.', 'no_prices'); this.times.set(part[k], Number(b.timestamp)); }); } return numbers.map((n) => this.times.get(n)); }
  // The last block before each moment (in seconds), found from both sides at once for all of them.
  async before(moments) {
    const last = Number((await this.ask([['eth_blockNumber', []]]))[0]); const [end] = await this.blocks([last]); const spans = moments.map((t) => ({ t, lo: 12370000, tLo: 1620160000, hi: last, tHi: end }));
    for (let go = 0; go < 28; go += 1) { const open = spans.filter((s) => s.hi - s.lo > 1); if (!open.length) break; const guess = open.map((s) => { if (go % 4 === 3) return Math.floor((s.lo + s.hi) / 2); const g = Math.round(s.lo + (s.t - s.tLo) / (s.tHi - s.tLo) * (s.hi - s.lo)); return Math.min(s.hi - 1, Math.max(s.lo + 1, g + (go % 2 ? 2 : -2))); }); const times = await this.blocks([...new Set(guess)]).then(() => guess.map((n) => this.times.get(n))); open.forEach((s, i) => { if (times[i] < s.t) { s.lo = guess[i]; s.tLo = times[i]; } else { s.hi = guess[i]; s.tHi = times[i]; } }); } return spans.map((s) => s.lo);
  }
  async lastSwap(pool, blocks) {
    const out = new Array(blocks.length).fill(null);
    for (const wide of [120, 900]) { const todo = blocks.map((b, i) => ({ b, i })).filter(({ i }) => out[i] === null); for (let k = 0; k < todo.length; k += 8) { const part = todo.slice(k, k + 8); (await this.ask(part.map(({ b }) => ['eth_getLogs', [{ address: pool, topics: [SWAP], fromBlock: hex(b - wide), toBlock: hex(b) }]]))).forEach((logs, n) => { const log = logs.filter((l) => String(l.address).toLowerCase() === pool && l.topics?.[0] === SWAP && !l.removed && /^0x[0-9a-f]{320}$/i.test(l.data)).sort((a, c) => Number(a.blockNumber) - Number(c.blockNumber) || Number(a.logIndex) - Number(c.logIndex)).at(-1); if (log) out[part[n].i] = BigInt(`0x${log.data.slice(2 + 128, 2 + 192)}`); }); } } return out;
  }
}
const ratio = (sqrt) => { const s = Number(sqrt) / Q96; return s * s; };

const shelf = (coin, kind) => path.join(paths.data, 'prices', kind, `${coin}.json`); const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const ownPrices = () => Object.keys(COINS).flatMap((coin) => { const d = read(shelf(coin, 'own')); if (!d) return []; const days = Object.keys(d.days).sort(); return [{ coin, name: COINS[coin], from: d.from, first: days[0], last: days.at(-1), many: days.length }]; });
export function forgetOwn(coin) { if (!Object.hasOwn(COINS, coin)) throw new UserError('Pick a coin from the list.'); fs.rmSync(shelf(coin, 'own'), { force: true }); }

// A CSV from anywhere: it needs a column with dates and one with prices. from: whose numbers they are.
export function addOwn({ coin, text, from }) {
  if (!Object.hasOwn(COINS, coin)) throw new UserError('Pick a coin from the list.'); const who = String(from ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); if (who.length < 2) throw new UserError('Say where these prices are from. It goes under the chart.'); if (text.length > 5e6) throw new UserError('That file is over 5 MB. Cut it down to one price a day.');
  const rows = csvRows(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim())); if (rows.length < 3) throw new UserError('That file has no list of prices in it. Save it as CSV with a date and a price on each line.'); const head = rows[0].map((c) => c.trim().toLowerCase());
  const pick = (...names) => { for (const n of names) { const i = head.findIndex((h) => (typeof n === 'string' ? h === n : n.test(h))); if (i >= 0) return i; } return -1; }; const d = pick('timeclose', 'date', 'day', 'time', 'timestamp', 'timeopen', 'snapped_at', /date|time/); const p = pick('close', 'price', 'close/last', 'closing price (usd)', /^close/, /price|usd|last/); if (d < 0 || p < 0 || d === p) throw new UserError('I need a first line that names the columns, with one called "Date" and one called "Price" or "Close".');
  const days = {}; let bad = 0; for (const r of rows.slice(1)) { const at = dayOf(r[d]); const v = Number(String(r[p] ?? '').replace(/[$,\s]/g, '')); if (at === null || !(v > 0 && v < 1e9)) { bad += 1; continue; } days[stamp(at)] ??= v; } const list = Object.keys(days); if (list.length < 5) throw new UserError('I couldn\'t read the dates or the prices in that file. Dates like 2023-12-15 or 12/15/2023 work.'); if (bad > list.length * 0.2) throw new UserError(`${bad} lines of that file have no date or price I can read, so I didn't use it. Check that it is the right file.`);
  writeJsonFile(shelf(coin, 'own'), { from: who, added: Date.now(), days }); return ownPrices().find((o) => o.coin === coin);
}
export function dayOf(text) {
  const t = String(text ?? '').trim().replace(/^"|"$/g, ''); let m; const make = (y, mo, d) => { const at = Date.UTC(y, mo, d); const b = new Date(at); return y > 2008 && y < 2100 && b.getUTCMonth() === mo && b.getUTCDate() === d ? at : null; }; if ((m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t))) return make(+m[1], m[2] - 1, +m[3]); if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(t))) return make(+m[3], m[1] - 1, +m[2]);
  if (/^\d{10}(?:\d{3})?$/.test(t)) return Math.floor((t.length === 13 ? Number(t) : Number(t) * 1000) / DAY) * DAY; if ((m = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(t)) || (m = /^(\d{1,2}) ([a-z]{3,9})\.? (\d{4})$/i.exec(t))) { const [mo, d] = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]]; const k = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(mo.slice(0, 3).toLowerCase()); return k >= 0 && k % 3 === 0 ? make(+m[3], k / 3, +d) : null; } return null;
}

export async function oldPrices(coin, from, to, how = {}) {
  const want = []; for (let at = from; at <= to; at += DAY) want.push(at); const enough = (days) => want.filter((at) => days[stamp(at)] > 0).length >= Math.max(5, want.length * 0.85); const list = (days) => dropBadDays(want.filter((at) => days[stamp(at)] > 0).map((at) => ({ at, value: days[stamp(at)] }))).points;
  // Your own file comes first: you chose it.
  const own = read(shelf(coin, 'own')); if (own && enough(own.days)) return { points: list(own.days), source: own.from, name: own.from, page: null }; const P = POOLS[coin];
  if (!P || from < FIRST) throw new UserError(`My free price list starts on March 6, 2024${P ? `, and the Ethereum record of ${COINS[coin]} on ${longDate(FIRST)}` : `, and I have no older ${COINS[coin]} prices`}. Add a price file for ${COINS[coin]} once, and this chart works.`, 'need_file');
  const have = read(shelf(coin, 'chain')) ?? {}; const missing = want.filter((at) => !(have[stamp(at)] > 0)); if (missing.length) { const chain = new Chain(how); const blocks = await chain.before(missing.map((at) => (at + DAY) / 1000)); const swaps = await chain.lastSwap(P.pool, blocks); swaps.forEach((s, i) => { if (s === null) return; const v = Number(P.price(ratio(s)).toFixed(2)); if (v > 0 && v < 1e7) have[stamp(missing[i])] = v; }); writeJsonFile(shelf(coin, 'chain'), have); }
  return { points: list(have), source: `${OLD_SOURCE.name} (${P.what}), the last one of each day in UTC`, name: OLD_SOURCE.name, page: OLD_SOURCE.url };
}
// Proves on this PC that the old prices can be read: node cli.js old-prices
export async function tryOld(how = {}) { const day = Date.UTC(2023, 11, 15); const out = []; for (const coin of Object.keys(POOLS)) { const { points } = await oldPrices(coin, day - 4 * DAY, day, how); out.push({ coin, name: COINS[coin], points }); } return out; }
