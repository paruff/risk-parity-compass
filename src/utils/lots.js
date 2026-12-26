// Purchase lots in the taxable account, and the gain or loss when some are sold. Pure: callers pass
// the date and prices.
//
// Lots are { [ticker]: [{ bought, shares, cost }] }, oldest first, with cost in dollars for the
// whole lot. Dates are YYYY-MM-DD text.
import { CASH } from './finance';
import { isDay } from './history';
import { amountOf } from './pasteHoldings';
import { TICKER } from './priceSnapshot';

export const SELL_FIRST = ['oldest', 'highest'];

// Brokers round fractions of a share, so a smaller difference than this is not a mismatch.
const TOLERANCE = 0.01;

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);

// A sale is long-term from the day after the anniversary of the purchase. Bought on the last day of
// a month, it is from the first of the next month, which differs only at the end of February.
export function isLongTerm(bought, sold) {
  const [y, m, d] = bought.split('-').map(Number);
  const lastOfMonth = d === new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = lastOfMonth ? Date.UTC(y + 1, m, 1) : Date.UTC(y + 1, m - 1, d + 1);
  return sold >= new Date(first).toISOString().slice(0, 10);
}

export const isLot = v =>
  isObject(v) &&
  isDay(v.bought) &&
  Number.isFinite(v.shares) &&
  v.shares > 0 &&
  Number.isFinite(v.cost) &&
  v.cost >= 0;

const byDate = (a, b) => (a.bought < b.bought ? -1 : a.bought > b.bought ? 1 : 0);

// Saved lots, checked: the readable ones, oldest first, and how many were left out.
export function cleanLots(raw) {
  if (raw === undefined) return { lots: {}, dropped: 0 };
  if (!isObject(raw)) return { lots: {}, dropped: 1 };
  const lots = {};
  let dropped = 0;
  for (const [ticker, list] of Object.entries(raw)) {
    const all = Array.isArray(list) ? list : [list];
    const good = TICKER.test(ticker) && ticker !== CASH ? all.filter(isLot) : [];
    dropped += all.length - good.length;
    if (good.length > 0) {
      lots[ticker] = good
        .map(({ bought, shares, cost }) => ({ bought, shares, cost }))
        .sort(byDate);
    }
  }
  return { lots, dropped };
}

// The shares that lots cover, against the shares held.
export function compareLots(lots = [], shares) {
  const covered = lots.reduce((n, l) => n + l.shares, 0);
  if (lots.length === 0) return { covered, status: 'none' };
  if (Math.abs(covered - shares) < TOLERANCE) return { covered, status: 'match' };
  return { covered, status: covered < shares ? 'fewer' : 'more' };
}

// Highest cost per share first, and the older first when equal.
const perShare = l => Math.round((l.cost / l.shares) * 1e6);
const byCost = (a, b) => perShare(b) - perShare(a) || byDate(a, b);

// The gain on selling `sold` of the `held` shares today. `known` shares have a cost and `missing`
// do not. Status is 'known'; 'partial' when some shares held have no cost, which assumes that those
// with one are sold first; or 'none' or 'more', with no figures, because nothing says what the
// shares sold cost.
export function saleGain(lots = [], { sold, held, price, today, sellFirst }) {
  const { status } = compareLots(lots, held);
  if (status === 'none' || status === 'more') {
    return { status, long: null, short: null, total: null, known: 0, missing: sold };
  }
  let left = sold;
  let long = 0;
  let short = 0;
  for (const lot of [...lots].sort(sellFirst === 'highest' ? byCost : byDate)) {
    const shares = Math.min(left, lot.shares);
    const gain = shares * price - lot.cost * (shares / lot.shares);
    if (isLongTerm(lot.bought, today)) long += gain;
    else short += gain;
    left -= shares;
  }
  return {
    status: status === 'match' ? 'known' : 'partial',
    long,
    short,
    total: long + short,
    known: sold - left,
    missing: left < TOLERANCE ? 0 : left,
  };
}

// The figures of several sales added up, without those that are unknown. `partial` counts sales
// where some of the shares sold have no cost.
export function totalGains(sales) {
  const known = sales.filter(s => s.total !== null);
  const sum = key => (known.length > 0 ? known.reduce((n, s) => n + s[key], 0) : null);
  return {
    long: sum('long'),
    short: sum('short'),
    total: sum('total'),
    unknown: sales.length - known.length,
    partial: known.filter(s => s.missing > 0).length,
  };
}

// A lot as typed: { ticker, bought, shares, cost }, all text. `lot` is null when `errors`, by
// field, says what to correct.
export function readLot(typed, today) {
  const ticker = typed.ticker.trim().toUpperCase();
  const [shares, cost] = [typed.shares, typed.cost].map(amountOf);
  const { bought } = typed;
  const errors = {};
  if (!TICKER.test(ticker) || ticker === CASH) errors.ticker = 'Enter a fund, such as SPY.';
  if (!isDay(bought)) errors.bought = 'Enter the date you bought it.';
  else if (bought > today) errors.bought = 'This date is in the future.';
  else if (bought < '1900') errors.bought = 'Check the year.';
  if (!(shares > 0)) errors.shares = 'Enter a number above 0.';
  if (!(cost >= 0)) errors.cost = 'Enter the cost of the whole lot, $0 or more.';
  const ok = Object.keys(errors).length === 0;
  return { ticker, lot: ok ? { bought, shares, cost } : null, errors };
}

export const withLot = (lots, ticker, lot) => ({
  ...lots,
  [ticker]: [...(lots[ticker] ?? []), lot].sort(byDate),
});

// Removes that very lot, not one that only looks the same.
export function withoutLot(lots, ticker, lot) {
  const { [ticker]: all = [], ...rest } = lots;
  const left = all.filter(l => l !== lot);
  return left.length > 0 ? { ...lots, [ticker]: left } : rest;
}
