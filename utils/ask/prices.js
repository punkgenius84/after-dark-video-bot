// The numbers of a price chart for any stretch of time. From March 2024 they come from the free
// price list the charts already use. Older days come from old-prices.js. Nothing is filled in.
import { COINS, PRICE_SOURCE, dailyPrices } from '../charts/prices.js';
import { DAY, change, longDate, price } from '../charts/numbers.js';
import { UserError } from '../logger.js';
import { OLD_SOURCE, oldPrices } from './old-prices.js';

const LIST_STARTS = Date.UTC(2024, 2, 6);
// { day } is that day with the weeks around it. Answers { from, to, mark }, whole days in UTC.
export function stretch(when, now = Date.now()) {
  const today = Math.floor(now / DAY) * DAY; if (when.day !== undefined) { const to = Math.min(today, when.day + 21 * DAY); return { from: Math.min(when.day - 45 * DAY, to - 60 * DAY), to, mark: when.day }; }
  let { from, to } = when; if (when.days) { to = today; from = today - Math.max(7, when.days) * DAY; } to = Math.min(to, today); if (to - from < 7 * DAY) from = to - 7 * DAY; if (to - from > 1830 * DAY) throw new UserError('That chart is longer than 5 years. Ask for a shorter stretch.', 'bad_chart'); return { from, to, mark: null };
}
async function pricesOf(coin, from, to, how) {
  if (from >= LIST_STARTS) { const { points } = await dailyPrices(coin, Math.round((to - from) / DAY), { ...how, now: to }); return { points: points.filter((p) => p.at >= from), source: `${PRICE_SOURCE.name} (${PRICE_SOURCE.licence}), one price a day`, page: PRICE_SOURCE.url, name: PRICE_SOURCE.name }; }
  // One source for the whole line, so a step in it is the market and not a change of source.
  const old = await oldPrices(coin, from, to, how); return { points: old.points, source: old.source ?? OLD_SOURCE.name, page: old.page ?? OLD_SOURCE.url, name: old.name ?? OLD_SOURCE.name };
}
export async function priceChart({ coins, when }, { now = Date.now(), ...how } = {}) {
  const { from, to, mark } = stretch(when, now); const got = []; for (const coin of coins) { const p = await pricesOf(coin, from, to, { ...how }); const need = Math.max(5, ((to - from) / DAY + 1) * 0.85 - 2); if (p.points.length < need) throw new UserError(`I only found ${p.points.length} days of ${COINS[coin]} prices for that chart, and it needs ${Math.ceil(need)}. Ask for other dates.`, 'no_prices'); got.push({ coin, ...p }); }
  const growth = got.length > 1; const base = growth ? got[0].points.find((p) => got.every((g) => g.points.some((q) => q.at === p.at)))?.at : from; if (base === undefined) throw new UserError('Those coins have no day in common to compare.', 'no_prices');
  const series = got.map((g) => { const start = g.points.find((p) => p.at === base)?.value; return { name: COINS[g.coin], short: g.coin.toUpperCase(), kind: growth ? 'percent' : 'money', points: g.points.filter((p) => p.at >= base).map((p) => ({ at: p.at, label: longDate(p.at), value: growth ? change(start, p.value) : p.value, text: '' })) }; });
  const marked = mark !== null && !growth ? got[0].points.find((p) => p.at === mark) : null; if (mark !== null && !growth && !marked) throw new UserError(`There is no ${COINS[coins[0]]} price for ${longDate(mark)} in ${got[0].name}. Ask for the day before or after.`, 'no_prices');
  const names = got.map((g) => COINS[g.coin]).join(' and '); const [a, z] = [Math.min(...got.map((g) => g.points[0].at)), Math.max(...got.map((g) => g.points.at(-1).at))];
  const data = { series, unit: { kind: 'money', sign: '$', price: true }, dated: 'day', growth, about: growth ? `Change in price since ${longDate(base)}` : `${names} price in US dollars, ${longDate(a)} to ${longDate(z)}`, credit: `Data: ${[...new Set(got.map((g) => g.source))].join(', ')}`, ...(marked ? { mark: { at: mark, value: marked.value } } : {}) };
  return { heading: mark !== null ? `${names} on ${longDate(mark)}` : `${names}, ${span(a, z)}`, facts: { name: `Daily prices, ${got[0].name}`, url: got[0].page, text: chartFacts(data) }, says: marked ? price(marked.value) : null, data };
}
// What a chart says, in sentences, so a figure you say out loud can be checked against it.
export function chartFacts(data) {
  const day = data.mark ? `${data.series[0].name} on ${longDate(data.mark.at)}: ${price(data.mark.value)}.` : ''; const lines = data.series.map((s) => {
    const p = s.points.filter((q) => Number.isFinite(q.value)); if (!p.length) return ''; const [a, z] = [p[0], p.at(-1)]; const by = (v) => `${v < 0 ? 'Down' : 'Up'} ${Math.abs(v).toFixed(1)}%`; if (s.kind === 'percent') return `${s.name}, ${longDate(a.at)} to ${longDate(z.at)}: ${by(z.value).toLowerCase()}.`; const top = p.reduce((m, q) => (q.value > m.value ? q : m)); const low = p.reduce((m, q) => (q.value < m.value ? q : m));
    return `${s.name}, ${longDate(a.at)} to ${longDate(z.at)}: ${price(a.value)} on ${longDate(a.at)}. ${price(z.value)} on ${longDate(z.at)}. ${by(change(a.value, z.value))}. Highest daily price ${price(top.value)} on ${longDate(top.at)}. Lowest daily price ${price(low.value)} on ${longDate(low.at)}.`; }); return [day, ...lines].filter(Boolean).join('\n');
}
function span(a, z) { const o = { timeZone: 'UTC', month: 'short', year: 'numeric' }; const [x, y] = [a, z].map((t) => new Date(t).toLocaleDateString('en-US', o)); return x === y ? x : `${x} to ${y}`; }
