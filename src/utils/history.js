// The portfolio's value on the dates the app was used. Pure: callers pass the date and prices.
//
// A history is { values, paused, skipped }. Each value is { date, held, cash, typed }, one per date
// and in date order, with held as { [ticker]: [shares, price] } across all accounts. A ticker with
// 0 shares was sold since the value before; its price is needed to split that change. `skipped` is
// a date whose value was deleted, so that it is not saved again.
import { heldTickers, holdingsValue } from './finance';
import { TICKER } from './priceSnapshot';

export const NO_HISTORY = { values: [], paused: false, skipped: null };

// What the portfolio is worth on `date`, or null when that is not fit to save: a holding has no
// price, the example balances are in use, or it is worth nothing. `balances` is from
// accountBalances and `previous` is the value saved before this one.
export function valueOn(date, { currentHoldings, balances, prices, previous }) {
  const sources = Object.values(balances);
  const tickers = heldTickers(currentHoldings);
  if (!date || sources.some(b => b.source === 'example')) return null;
  if (tickers.some(t => !prices[t])) return null;

  const accounts = Object.values(currentHoldings);
  const sharesOf = t => accounts.reduce((n, a) => n + Math.max(0, a[t] ?? 0), 0);
  const held = Object.fromEntries(tickers.map(t => [t, [sharesOf(t), prices[t]]]));
  for (const [t, [shares]] of Object.entries(previous?.held ?? {})) {
    if (shares > 0 && !held[t] && prices[t]) held[t] = [0, prices[t]];
  }
  const cash = accounts.reduce((n, a) => n + holdingsValue(a).cash, 0);
  const typed = sources.reduce((n, b) => n + (b.source === 'typed' ? b.balance : 0), 0);
  const value = { date, held, cash, typed };
  return totalOf(value) > 0 ? value : null;
}

// The latest day a price in use was collected: of what is held, or else of the whole list.
export function priceDate(held, listed, quotes) {
  const latest = tickers =>
    tickers
      .map(t => quotes[t]?.asOf)
      .filter(Boolean)
      .sort()
      .at(-1);
  return latest(held) ?? latest(listed) ?? null;
}

// The ends of a chart of `totals`: round amounts just outside the lowest and highest.
export function scaleOf(totals) {
  const [min, max] = [Math.min(...totals), Math.max(...totals)];
  const step = 10 ** Math.floor(Math.log10(max - min || max / 10));
  return {
    low: Math.max(0, (Math.ceil(min / step) - 1) * step),
    high: (Math.floor(max / step) + 1) * step,
  };
}

export function totalOf({ held, cash, typed }) {
  return Object.values(held).reduce((n, [shares, price]) => n + shares * price, cash + typed);
}

// Adds a value, in place of any for the same date. Returns the same history when nothing changes.
export function addValue(history, value) {
  const { values, paused, skipped } = history;
  if (!value || paused || (skipped && value.date <= skipped)) return history;
  const last = values.at(-1);
  if (last && value.date < last.date) return history;
  if (JSON.stringify(last) === JSON.stringify(value)) return history;
  const before = last?.date === value.date ? values.slice(0, -1) : values;
  return { ...history, values: [...before, value], skipped: null };
}

// Both take the current price date, which would otherwise be saved again at once.
export function removeValue(history, date, today) {
  return {
    ...history,
    values: history.values.filter(v => v.date !== date),
    skipped: date === today ? today : history.skipped,
  };
}
export function clearValues(history, today) {
  const saved = history.values.some(v => v.date === today);
  return { ...history, values: [], skipped: saved ? today : history.skipped };
}

// Each value's total and its change from the one before, split in two: what the shares held then
// gained or lost in price, and the rest, which came from changes to the holdings.
export function steps(values) {
  return values.map((value, i) => {
    const total = totalOf(value);
    const { date } = value;
    if (i === 0) return { date, total, change: null, fromPrices: null, fromHoldings: null };
    const previous = values[i - 1];
    const change = total - totalOf(previous);
    const fromPrices = Object.entries(previous.held).reduce((n, [t, [shares, was]]) => {
      const now = value.held[t]?.[1];
      return now === undefined ? n : n + shares * (now - was);
    }, 0);
    return { date, total, change, fromPrices, fromHoldings: change - fromPrices };
  });
}

// The same figures from the first value to the last, or null with fewer than two.
export function sinceFirst(values) {
  if (values.length < 2) return null;
  const [first, ...rest] = steps(values);
  const sum = key => rest.reduce((n, s) => n + s[key], 0);
  return {
    date: first.date,
    change: sum('change'),
    fromPrices: sum('fromPrices'),
    fromHoldings: sum('fromHoldings'),
  };
}

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const isAmount = v => Number.isFinite(v) && v >= 0;
// Checked both ways, because some engines read February 31 as a day in March.
export const isDay = v => {
  const day = typeof v === 'string' ? new Date(`${v}T00:00:00Z`) : new Date(NaN);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === v;
};
const isPosition = ([ticker, p]) =>
  TICKER.test(ticker) && Array.isArray(p) && isAmount(p[0]) && isAmount(p[1]) && p[1] > 0;
const isValue = v =>
  isObject(v) &&
  isDay(v.date) &&
  isObject(v.held) &&
  Object.entries(v.held).every(isPosition) &&
  isAmount(v.cash) &&
  isAmount(v.typed);

// A saved history, checked. A value with any part that can't be read is dropped whole, because
// what is left of it would give a wrong total.
export function cleanHistory(raw) {
  if (raw === undefined) return { history: NO_HISTORY, damaged: false };
  if (!isObject(raw) || !Array.isArray(raw.values)) return { history: NO_HISTORY, damaged: true };
  const byDate = new Map(raw.values.filter(isValue).map(v => [v.date, v]));
  const values = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  return {
    history: {
      values,
      paused: raw.paused === true,
      skipped: isDay(raw.skipped) ? raw.skipped : null,
    },
    damaged: values.length < raw.values.length,
  };
}
