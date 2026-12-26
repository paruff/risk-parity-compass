// Reads holdings pasted from a spreadsheet (tabs) or CSV: account, ticker, shares.
import { ACCOUNT_TYPES } from './finance';
import { TICKER } from './priceSnapshot';

// 1000, 1,000, $1,000.50 or .5. Anything else, such as 1.000,50, is refused rather than guessed.
const NUMBER = /^\$?(\d{1,3}(,\d{3})+(\.\d*)?|\d+\.?\d*|\.\d+)$/;

// The number in a cell, or NaN.
export const amountOf = text => {
  const amount = text.trim();
  return NUMBER.test(amount) ? parseFloat(amount.replace(/[$,]/g, '')) : NaN;
};

// The cells of one pasted row, split at tabs if it has any, or else at commas.
export function cellsOf(line) {
  const cells = line.includes('\t')
    ? line.split('\t').map(c => c.trim().replace(/^"(.*)"$/, '$1'))
    : [...line.matchAll(/(?:^|,)\s*(?:"([^"]*)"|([^,]*))/g)].map(m => m[1] ?? m[2]);
  return cells.map(c => c.trim());
}

// An unquoted "1,000" in a CSV row arrives as "1" and "000", so a number after the last cell
// expected makes the row unclear.
export const isSplitNumber = (line, next) => !line.includes('\t') && /^\d+(\.\d+)?$/.test(next);

// Returns { rows: [{ account, ticker, shares }], skipped: [{ line, reason }] }
export function parseHoldings(text) {
  const rows = [];
  const skipped = [];
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  lines.forEach((line, i) => {
    const [name = '', symbol = '', amount = '', next = ''] = cellsOf(line);
    if (i === 0 && /^(shares|quantity|amount)$/i.test(amount)) return; // header
    const account = ACCOUNT_TYPES.find(a => a.toLowerCase() === name.toLowerCase());
    const ticker = symbol.toUpperCase();
    const splitNumber = isSplitNumber(line, next);
    let reason = null;
    if (!account) reason = 'unknown account';
    else if (!TICKER.test(ticker)) reason = 'not a ticker';
    else if (!NUMBER.test(amount) || splitNumber) reason = 'not a number';
    if (reason) skipped.push({ line: line.trim().replace(/\t/g, ' '), reason });
    else rows.push({ account, ticker, shares: amountOf(amount) });
  });
  return { rows, skipped };
}
