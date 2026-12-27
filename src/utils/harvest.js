// Lots at a loss in the taxable account, the purchases that could disallow a loss (a wash sale), and
// the federal tax a loss could save. Pure: callers pass the date and prices.
//
// Lots are { [ticker]: [{ bought, shares, cost }] }, as in lots.js. A sold part is
// { ticker, lot, shares }, where `lot` is the very object in `lots`.
import { compareLots, isLongTerm, sharesSold } from './lots';
import sameIndex from './same-index.json';

const WINDOW = 30; // days before and after the sale
const TAXABLE = 'Taxable';

// Federal rates, unchanged from 2025 to 2026. `null` is a rate that isn't set.
export const INCOME_RATES = [0, 0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
export const LONG_TERM_RATES = [0, 0.15, 0.2];
export const NO_RATES = { income: null, longTerm: null, separately: false };

// Saved rates, checked: a rate that isn't one of the choices is not set. Null when nothing is set.
export function cleanTaxRates(raw) {
  const rates = {
    income: INCOME_RATES.includes(raw?.income) ? raw.income : null,
    longTerm: LONG_TERM_RATES.includes(raw?.longTerm) ? raw.longTerm : null,
    separately: raw?.separately === true,
  };
  const any = rates.income !== null || rates.longTerm !== null || rates.separately;
  return any ? rates : null;
}

// Dollars of other income that losses can offset in a year.
export const incomeLimit = separately => (separately ? 1500 : 3000);

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// The index or metal price that both funds follow, if there is one.
export const sharedIndex = (a, b) =>
  sameIndex.groups.find(g => g.funds.includes(a) && g.funds.includes(b))?.index ?? null;

// 'same', 'similar' when both follow the same index, or null.
export function sameFund(a, b) {
  if (a === b) return 'same';
  return sharedIndex(a, b) ? 'similar' : null;
}

// What could replace the shares sold: what is left of taxable lots bought in the window, and every
// suggested purchase, taken as made today. Earliest first. The order within a day is unknown, so
// IRA purchases come first: a loss they disallow is gone for good.
function replacements(sold, { lots, trades, today }) {
  const from = addDays(today, -WINDOW);
  const soldOf = lot => sold.reduce((n, s) => (s.lot === lot ? n + s.shares : n), 0);
  const recent = Object.entries(lots).flatMap(([ticker, list]) =>
    list
      .filter(lot => lot.bought >= from && lot.bought <= today)
      .map(lot => ({
        lot,
        left: lot.shares - soldOf(lot),
        day: lot.bought,
        until: addDays(lot.bought, WINDOW + 1),
        purchase: { ticker, shares: lot.shares, account: TAXABLE, bought: lot.bought },
      }))
  );
  const suggested = trades
    .filter(t => t.action === 'BUY')
    .map(({ ticker, shares, account }) => ({
      lot: null,
      left: shares,
      day: today,
      until: addDays(today, WINDOW + 1),
      purchase: { ticker, shares, account, bought: null },
    }));
  const taxable = r => Number(r.purchase.account === TAXABLE);
  return [...recent, ...suggested].sort(
    (a, b) => a.day.localeCompare(b.day) || taxable(a) - taxable(b)
  );
}

// The loss on the parts sold today, and how much of it a wash sale could disallow: `gone` for good
// after an IRA purchase, or `postponed` into the cost of shares bought in the taxable account.
// `matches` says which purchase affects which lot. `until` is the first day to buy again or, for a
// purchase already made, the first day to sell.
export function washSale(sold, { lots, trades, prices, today }) {
  const perShare = ({ ticker, lot }) => lot.cost / lot.shares - prices[ticker];
  const losses = sold
    .filter(s => s.shares > 0 && perShare(s) > 0)
    .sort((a, b) => a.lot.bought.localeCompare(b.lot.bought));
  const pool = replacements(sold, { lots, trades, today });
  const out = { loss: 0, gone: 0, postponed: 0, matches: [] };

  for (const part of losses) {
    const { ticker, lot } = part;
    const each = perShare(part);
    out.loss += part.shares * each;
    let open = part.shares;
    for (const r of pool) {
      const fund = sameFund(ticker, r.purchase.ticker);
      // What is left of the lot being sold is not a replacement for it.
      if (!fund || r.lot === lot || !(r.left > 0) || !(open > 0)) continue;
      // One share bought replaces this many of those sold. With no price for a similar fund that
      // can't be known, so it could replace them all.
      const ratio = fund === 'same' ? 1 : (prices[r.purchase.ticker] ?? Infinity) / prices[ticker];
      const shares = Math.min(open, r.left * ratio);
      open -= shares;
      r.left -= shares / ratio;
      const effect = r.purchase.account === TAXABLE ? 'postponed' : 'gone';
      const loss = shares * each;
      out[effect] += loss;
      out.matches.push({
        ticker,
        lot,
        shares,
        loss,
        effect,
        fund,
        purchase: r.purchase,
        until: r.until,
      });
    }
  }
  return out;
}

// The check on every suggested taxable sale, made together. `sales` is from taxableSales in lots.js;
// one with no figure is left out.
export function salesAtRisk(sales, { sellFirst, ...context }) {
  const sold = sales
    .filter(s => s.gain.total !== null)
    .flatMap(({ ticker, shares }) =>
      sharesSold(context.lots[ticker], { sold: shares, sellFirst }).map(p => ({ ticker, ...p }))
    );
  return washSale(sold, context);
}

// Every lot at a loss, largest first, each checked as if only that lot were sold today; `total`
// checks a sale of them all, and `checked` counts every lot looked at. `held` is the taxable shares and `prices` the prices of the analysis.
// `leftOut` lists funds whose losses can't be worked out, and `undated` shares of these or similar
// funds that no lot covers, which may have been bought in the last 30 days.
export function lossCandidates({ lots, held, prices, trades, today }) {
  const context = { lots, trades, prices, today };
  const leftOut = [];
  const sold = [];
  for (const [ticker, list] of Object.entries(lots)) {
    const { covered, status } = compareLots(list, held[ticker] ?? 0);
    if (status === 'more') {
      leftOut.push({ ticker, reason: 'more', excess: covered - (held[ticker] ?? 0) });
    } else if (!(prices[ticker] > 0)) {
      leftOut.push({ ticker, reason: 'price', excess: 0 });
    } else {
      sold.push(...list.map(lot => ({ ticker, lot, shares: lot.shares })));
    }
  }
  const atLoss = ({ ticker, lot }) =>
    Math.round((lot.cost - lot.shares * prices[ticker]) * 1e6) >= 1e4; // one cent or more
  const listed = sold.filter(atLoss);
  const rows = listed
    .map(part => ({
      ticker: part.ticker,
      lot: part.lot,
      long: isLongTerm(part.lot.bought, today),
      ...washSale([part], context),
    }))
    .sort((a, b) => b.loss - a.loss);
  const undated = Object.entries(held)
    .filter(([ticker]) => rows.some(r => sameFund(r.ticker, ticker)))
    .map(([ticker, shares]) => ({ ticker, shares, ...compareLots(lots[ticker], shares) }))
    .filter(f => f.shares > 0 && (f.status === 'fewer' || f.status === 'none'))
    .map(({ ticker, shares, covered }) => ({ ticker, shares: shares - covered }));
  return { rows, total: washSale(listed, context), checked: sold.length, leftOut, undated };
}

// The federal tax saved by a loss, set against long-term gains or against income: one or the other,
// not both. Rates are fractions, or null when not set. `carried` is what is over the income limit.
export function taxSaved(counts, { income, longTerm, separately }) {
  const limit = incomeLimit(separately);
  const known = income !== null;
  return {
    gains: longTerm === null ? null : counts * longTerm,
    income: known ? Math.min(counts, limit) * income : null,
    carried: known ? Math.max(0, counts - limit) : null,
  };
}
