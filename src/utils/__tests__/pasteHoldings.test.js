import { describe, it, expect } from 'vitest';
import { parseHoldings } from '../pasteHoldings';

const row = (account, ticker, shares) => ({ account, ticker, shares });

describe('parseHoldings', () => {
  it('reads thousands separators, dollar signs and quotes', () => {
    const text = [
      'Taxable\tSPY\t1,000',
      'Taxable\tCASH\t$12,345.67',
      'Roth IRA,TLT,"2,500"',
      'Roth IRA,GLD,10.5',
    ].join('\r\n');
    expect(parseHoldings(text)).toEqual({
      rows: [
        row('Taxable', 'SPY', 1000),
        row('Taxable', 'CASH', 12345.67),
        row('Roth IRA', 'TLT', 2500),
        row('Roth IRA', 'GLD', 10.5),
      ],
      skipped: [],
    });
  });
  it('accepts any ticker, and account names in any case', () => {
    expect(parseHoldings('taxable,vti,200\nTRADITIONAL IRA / 401K,BRK.B,3').rows).toEqual([
      row('Taxable', 'VTI', 200),
      row('Traditional IRA / 401k', 'BRK.B', 3),
    ]);
  });
  it('names the rows it cannot read instead of guessing', () => {
    const bad = {
      'Brokerage,SPY,5': 'unknown account',
      'Taxable,S&P 500,5': 'not a ticker',
      'Taxable,SPY,ten': 'not a number',
      'Taxable,SPY,1,000': 'not a number', // unquoted, so 1 and 1,000 look alike
      'Taxable,SPY,1.000,50': 'not a number',
      'Taxable,SPY,-5': 'not a number',
      'Taxable,SPY': 'not a number',
    };
    const { rows, skipped } = parseHoldings(Object.keys(bad).join('\n'));
    expect(rows).toEqual([]);
    expect(skipped).toEqual(Object.entries(bad).map(([line, reason]) => ({ line, reason })));
  });
  it('ignores a header, blank lines and extra columns', () => {
    const text = 'Account,Ticker,Shares\n\nTaxable,SPY,100,S&P fund\n';
    expect(parseHoldings(text)).toEqual({ rows: [row('Taxable', 'SPY', 100)], skipped: [] });
  });
});
