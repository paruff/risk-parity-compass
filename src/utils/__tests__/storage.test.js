import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  STORAGE_KEY,
  loadState,
  saveState,
  loadScenarios,
  saveScenarios,
  exportPlan,
  importPlan,
  storageBytes,
  backupDue,
  getCachedQuote,
  cacheQuote,
} from '../storage';
import { totalOf } from '../history';

// Node's own localStorage global shadows jsdom's; use an in-memory stand-in.
beforeEach(() => {
  const m = new Map();
  vi.stubGlobal('localStorage', {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    clear: () => m.clear(),
  });
  Object.defineProperty(localStorage, 'length', { get: () => m.size });
  localStorage.key = i => [...m.keys()][i];
});

describe('storage v2', () => {
  it('returns null when nothing is stored', () => {
    expect(loadState()).toBeNull();
  });

  it('saves with schemaVersion 2 under the v2 key', () => {
    saveState({ tickers: ['SPY'] });
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(raw).toEqual({ schemaVersion: 2, tickers: ['SPY'] });
  });

  it.each(['shannonsdemon_v1', 'shannonsdemon_v2'])(
    'migrates legacy %s and keeps it as a backup',
    legacyKey => {
      localStorage.setItem(legacyKey, JSON.stringify({ tickers: ['TLT'] }));
      expect(loadState()).toEqual({ schemaVersion: 2, tickers: ['TLT'] });
      expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
      expect(localStorage.getItem(legacyKey)).not.toBeNull();
    }
  );

  it('prefers the current key over legacy keys', () => {
    localStorage.setItem('shannonsdemon_v2', JSON.stringify({ tickers: ['OLD'] }));
    saveState({ tickers: ['NEW'] });
    expect(loadState().tickers).toEqual(['NEW']);
  });

  it('falls back to null on corrupt data', () => {
    localStorage.setItem(STORAGE_KEY, '{nope');
    localStorage.setItem('shannonsdemon_v1', '{nope');
    expect(loadState()).toBeNull();
  });

  it('migrates v1 scenarios', () => {
    localStorage.setItem('shannonsdemon_scenarios_v1', JSON.stringify([{ name: 'a' }]));
    expect(loadScenarios()).toEqual([{ name: 'a' }]);
    saveScenarios([{ name: 'b' }]);
    expect(loadScenarios()).toEqual([{ name: 'b' }]);
  });
});

describe('export / import', () => {
  it('accepts plan files exported under the old app id', () => {
    const json = JSON.stringify({
      app: 'shannonsdemon',
      schemaVersion: 2,
      state: { tickers: ['SPY'] },
    });
    expect(importPlan(json).state.tickers).toEqual(['SPY']);
  });

  it('exports under the current app id', () => {
    expect(JSON.parse(exportPlan({})).app).toBe('risk-parity-compass');
  });

  it('round-trips state and scenarios', () => {
    const json = exportPlan({ tickers: ['SPY'] }, [{ name: 'a', tickers: ['TLT'] }]);
    expect(importPlan(json)).toEqual({
      state: { schemaVersion: 2, tickers: ['SPY'] },
      scenarios: [{ name: 'a', tickers: ['TLT'] }],
      history: null,
      lots: null,
      lotsDropped: 0,
    });
  });

  const SPY = [{ bought: '2019-03-15', shares: 40, cost: 11_200 }];

  it('round-trips tax rates, and leaves them out when none is set or can be read', () => {
    const taxRates = { income: 0.22, longTerm: 0, separately: true };
    const state = { tickers: ['SPY'], taxRates };
    expect(importPlan(exportPlan(state)).state.taxRates).toEqual(taxRates);
    const unset = { income: null, longTerm: null, separately: false };
    for (const raw of [unset, { income: 0.5 }, 'x', undefined]) {
      const out = importPlan(exportPlan({ ...state, taxRates: raw })).state;
      expect(out).toEqual({ schemaVersion: 2, tickers: ['SPY'] });
    }
  });

  it('round-trips purchase lots, and the order to sell them in', () => {
    const out = importPlan(exportPlan({ lots: { SPY }, sellFirst: 'highest', lotsToCheck: true }));
    expect(out).toMatchObject({ lots: { SPY }, lotsDropped: 0 });
    expect(out.state).toEqual({ schemaVersion: 2, sellFirst: 'highest', lotsToCheck: true });
  });

  it.each([
    ['none', {}, null, 0],
    ['an empty list of lots', { lots: {} }, null, 0],
    ['one damaged lot', { lots: { SPY: [...SPY, { shares: 'x' }] } }, { SPY }, 1],
    ['only damaged lots', { lots: { SPY: [5] } }, null, 1],
    ['lots that are text', { lots: 'x' }, null, 1],
    ['an unknown order', { lots: { SPY }, sellFirst: 5 }, { SPY }, 0],
  ])('imports the plan when the file has: %s', (_, saved, lots, lotsDropped) => {
    const out = importPlan(exportPlan({ tickers: ['SPY'], ...saved }));
    expect(out).toMatchObject({ lots, lotsDropped });
    expect(out.state).toEqual({ schemaVersion: 2, tickers: ['SPY'] });
  });

  // 100 x 600 + 200 x 95 + 100 x 90 + 1,000 = $89,000, and $95,700 (docs/changes/73).
  const values = [
    {
      date: '2026-11-26',
      held: { SPY: [100, 600], TLT: [200, 95], VNQ: [100, 90] },
      cash: 1000,
      typed: 0,
    },
    {
      date: '2026-12-06',
      held: { SPY: [100, 620], TLT: [200, 93], VNQ: [100, 91] },
      cash: 6000,
      typed: 0,
    },
  ];

  it("exports the saved values, without this browser's pause or deleted date", () => {
    const json = exportPlan({}, [], { values, paused: true, skipped: '2026-12-26' });
    expect(JSON.parse(json).history).toEqual({ values });
  });

  it('imports the saved values, ready to go on saving', () => {
    const { history } = importPlan(exportPlan({}, [], { values, paused: true, skipped: null }));
    expect(history).toEqual({ values, paused: false, skipped: null });
    expect(history.values.map(totalOf)).toEqual([89_000, 95_700]);
  });

  it('ignores a pause or a deleted date written into a file', () => {
    const json = JSON.stringify({
      ...JSON.parse(exportPlan({})),
      history: { values, paused: true, skipped: '2026-12-26' },
    });
    expect(importPlan(json).history).toEqual({ values, paused: false, skipped: null });
  });

  it.each([
    ['none', undefined, null],
    ['null', null, null],
    ['text', 'x', null],
    ['no values', { values: [] }, null],
    ['only unreadable values', { values: [{ date: 'x' }, 5] }, null],
    ['one unreadable value', { values: [values[0], { ...values[1], cash: 'x' }] }, [values[0]]],
  ])("imports the plan when the file's history is: %s", (_, history, kept) => {
    const file = { ...JSON.parse(exportPlan({ tickers: ['SPY'] })), history };
    const out = importPlan(JSON.stringify(file));
    expect(out.state.tickers).toEqual(['SPY']);
    expect(out.history?.values ?? null).toEqual(kept);
  });

  it.each([
    ['not json', 'nope'],
    ['wrong app', JSON.stringify({ app: 'x', schemaVersion: 2, state: {} })],
    ['future version', JSON.stringify({ app: 'shannonsdemon', schemaVersion: 99, state: {} })],
    ['missing state', JSON.stringify({ app: 'shannonsdemon', schemaVersion: 2 })],
    [
      'bad tickers',
      JSON.stringify({ app: 'shannonsdemon', schemaVersion: 2, state: { tickers: 'SPY' } }),
    ],
  ])('rejects %s', (_n, json) => {
    expect(() => importPlan(json)).toThrow();
  });
});

describe('backup reminder', () => {
  it('reports size and flags overdue backups', () => {
    saveState({ a: 'x'.repeat(100) });
    expect(storageBytes()).toBeGreaterThan(100);
    expect(backupDue(null, 0)).toBe(false);
    expect(backupDue(Date.now() - 31 * 864e5, Date.now())).toBe(true);
    expect(backupDue(Date.now() - 864e5, Date.now())).toBe(false);
  });
});

describe('price cache', () => {
  it('returns the last good quote with its timestamp', () => {
    expect(getCachedQuote('SPY', '1y')).toBeNull();
    cacheQuote({ ticker: 'SPY', closes: [1, 2], latestPrice: 2 }, '1y', 123);
    expect(getCachedQuote('SPY', '1y')).toEqual({
      ticker: 'SPY',
      closes: [1, 2],
      latestPrice: 2,
      at: 123,
    });
    expect(getCachedQuote('SPY', '3mo')).toBeNull();
  });
});

describe('learning progress in plan files', () => {
  const wrap = state => JSON.stringify({ app: 'shannonsdemon', schemaVersion: 2, state });

  it('round-trips learning state through export/import', () => {
    const learning = { rubricChoice: 3, modules: { cost: { attempts: 1, nextDue: 5 } } };
    const out = importPlan(exportPlan({ tickers: ['SPY'], learning }));
    expect(out.state.learning).toEqual(learning);
  });

  it('rejects malformed learning state', () => {
    expect(() => importPlan(wrap({ learning: 'x' }))).toThrow(/learning/i);
    expect(() => importPlan(wrap({ learning: [] }))).toThrow(/learning/i);
    expect(() => importPlan(wrap({ learning: { modules: 5 } }))).toThrow(/learning/i);
  });

  it('accepts plans saved before M6 (no learning key)', () => {
    expect(importPlan(wrap({ tickers: ['SPY'] })).state.learning).toBeUndefined();
  });
});

describe('damaged plan files', () => {
  const plan = (state, scenarios) =>
    JSON.stringify({ app: 'risk-parity-compass', schemaVersion: 2, state, scenarios });
  const good = {
    tickers: ['SPY'],
    lookback: '1y',
    threshold: 0.05,
    accounts: { Taxable: 50000 },
    currentHoldings: { Taxable: { SPY: 100 }, 'Roth IRA': {} },
    retirement: { monthlySpend: 4000, guardrail: 'none', expectedReturn: null },
    prefs: { fontScale: 1.15, highContrast: true },
    selectedTemplateId: null,
    extraTemplateIds: ['golden-ratio'],
    comparisonMode: false,
    examplesToCheck: [],
  };
  it('accepts a complete plan unchanged', () => {
    expect(importPlan(plan(good, [{ name: 'a', ...good }])).state).toMatchObject(good);
  });
  it.each([
    ['accounts', { Taxable: '50000' }],
    ['accounts', { Taxable: null }],
    ['accounts', []],
    ['currentHoldings', { Taxable: null }],
    ['currentHoldings', { Taxable: { SPY: '100' } }],
    ['currentHoldings', 'none'],
    ['retirement', { monthlySpend: '4000' }],
    ['retirement', { guardrail: 5 }],
    ['threshold', '0.05'],
    ['threshold', 7],
    ['lookback', '10y'],
    ['prefs', { fontScale: 'big' }],
    ['extraTemplateIds', 'golden-ratio'],
    ['selectedTemplateId', 7],
    ['comparisonMode', 'yes'],
    ['examplesToCheck', 'Taxable'],
    ['examplesToCheck', ['Checking']],
  ])('rejects %s of %j, naming the field', (key, value) => {
    expect(() => importPlan(plan({ ...good, [key]: value }))).toThrow(`Plan ${key}`);
  });
  it.each([
    [[null]],
    [[{ name: 'no tickers' }]],
    [[{ tickers: ['SPY'], accounts: { Taxable: '1' } }]],
    [[{ tickers: ['SPY'], name: {} }]],
    [[{ tickers: ['SPY'], currentHoldings: { Taxable: null } }]],
  ])('rejects scenarios %j', scenarios => {
    expect(() => importPlan(plan(good, scenarios))).toThrow('Plan scenarios');
  });
});
