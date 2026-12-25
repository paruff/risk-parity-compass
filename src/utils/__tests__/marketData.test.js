import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import {
  TAX_INEFFICIENCY,
  alignCloses,
  correlationMatrix,
  mulberry32,
  taxLocationWaterfall,
} from '../finance';
import { PORTFOLIO_TEMPLATES } from '../portfolios';

const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const rand = mulberry32(7);
const closes = Array.from({ length: 60 }, () => 100 + 10 * rand());
const quote = (ticker, from, to, extra) => ({
  ticker,
  closes: closes.slice(from, to),
  dates: closes.map((_, i) => day(i)).slice(from, to),
  ...extra,
});

describe('alignCloses', () => {
  it('pairs prices by date when files were collected on different days', () => {
    // One series saved twice, 15 days apart: perfectly correlated, but not by position.
    const quotes = [quote('OLD', 0, 45), quote('NEW', 15, 60)];
    const aligned = alignCloses(quotes);
    expect(aligned.OLD).toEqual(closes.slice(15, 45));
    expect(aligned.NEW).toEqual(aligned.OLD);
    expect(correlationMatrix(aligned).OLD.NEW).toBeCloseTo(1, 10);
    expect(
      correlationMatrix({ OLD: quotes[0].closes, NEW: quotes[1].closes }).OLD.NEW
    ).toBeLessThan(0.5);
  });
  it('uses positions for undated prices only when all were collected the same day', () => {
    const undated = (t, from, asOf) => quote(t, from, 60, { dates: undefined, asOf });
    const same = alignCloses([undated('A', 0, '2026-10-28'), undated('B', 10, '2026-10-28')]);
    expect(same.A).toEqual(closes.slice(10));
    expect(() =>
      alignCloses([undated('A', 0, '2026-10-28'), quote('B', 0, 60, { asOf: '2026-12-24' })])
    ).toThrow('A');
  });
  it('stops when the tickers share too few days', () => {
    expect(() => alignCloses([quote('A', 0, 30), quote('B', 25, 60)])).toThrow(/share only 5 days/);
  });
});

describe('tax placement scores', () => {
  it('covers every template and bundled ticker', () => {
    const bundled = readdirSync('public/prices')
      .map(f => f.replace('.json', ''))
      .filter(t => t !== 'index');
    const used = PORTFOLIO_TEMPLATES.flatMap(t => Object.keys(t.allocations));
    expect([...bundled, ...used].filter(t => !(t in TAX_INEFFICIENCY))).toEqual([]);
  });
  it('puts Golden Butterfly bonds in the Roth before its stock funds', () => {
    const { allocations } = PORTFOLIO_TEMPLATES.find(t => t.id === 'golden-butterfly');
    // 20% each of $100,000: the $40,000 Roth holds exactly the two Treasury funds.
    const r = taxLocationWaterfall(allocations, {}, { Taxable: 60000, 'Roth IRA': 40000 }, 100000);
    expect(r['Roth IRA']).toEqual({ VGLT: 20000, SHY: 20000 });
  });
});

describe('bundled price files', () => {
  it('date every daily close, in order', () => {
    for (const f of readdirSync('public/prices').filter(f => f !== 'index.json')) {
      const { daily, dailyDates } = JSON.parse(readFileSync(`public/prices/${f}`, 'utf8'));
      expect(dailyDates, f).toHaveLength(daily.length);
      expect([...new Set(dailyDates)].sort(), f).toEqual(dailyDates);
    }
  });
});
