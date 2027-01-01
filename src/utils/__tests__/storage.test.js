import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../App';
import {
  STORAGE_KEY,
  loadState,
  saveState,
  loadScenarios,
  saveScenarios,
  exportPlan,
  importPlan,
  loadSaved,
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
      targetDropped: false,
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

describe('the chosen target', () => {
  const TARGET = {
    weights: { VTI: 0.6, CASH: 0.4, SHY: null },
    source: 'template',
    templateId: 'golden-butterfly',
    setOn: '2026-12-31',
    lookback: '1y',
    asked: true,
  };
  const file = (state, scenarios = '[]') =>
    `{"app":"risk-parity-compass","schemaVersion":2,"state":${state},"scenarios":${scenarios}}`;
  // Each as text, so that "__proto__" is a real key, as it is in a file.
  const DAMAGED = [
    ['a weight over 1', '{"weights":{"VTI":1.5},"source":"own"}'],
    ['a text weight', '{"weights":{"VTI":"0.5"},"source":"own"}'],
    ['a negative weight', '{"weights":{"VTI":-0.1},"source":"own"}'],
    ['a __proto__ key', '{"weights":{"__proto__":0.5},"source":"own"}'],
    ['a key that is no ticker', '{"weights":{"vti":0.5},"source":"own"}'],
    ['a list of weights', '{"weights":[0.5],"source":"own"}'],
    ['an unknown source', '{"weights":{"VTI":0.5},"source":"guess"}'],
    ['a text target', '"VTI"'],
  ];

  it('is absent from an older plan, which is no damage', () => {
    saveState({ tickers: ['SPY'] });
    const saved = loadSaved();
    expect(saved.state).not.toHaveProperty('target');
    expect(saved.damage).toBeNull();
    const imported = importPlan(exportPlan({ tickers: ['SPY'] }));
    expect(imported.state).not.toHaveProperty('target');
    expect(imported.targetDropped).toBe(false);
  });

  it('comes back from the browser and from a file, in the plan and in a scenario', () => {
    const scenario = { name: 'a', tickers: ['VTI'], target: TARGET };
    saveState({ tickers: ['VTI'], target: TARGET });
    saveScenarios([scenario]);
    const saved = loadSaved();
    expect(saved.state.target).toEqual(TARGET);
    expect(saved.scenarios).toEqual([scenario]);
    expect(saved.damage).toBeNull();
    const imported = importPlan(exportPlan(saved.state, saved.scenarios));
    expect(imported.state.target).toEqual(TARGET);
    expect(imported.scenarios).toEqual([scenario]);
    expect(imported.targetDropped).toBe(false);
  });

  it('fills in what is missing beside the weights and their source', () => {
    saveState({ target: { weights: { VTI: 1 }, source: 'own', setOn: 'soon', lookback: '9y' } });
    expect(loadSaved().state.target).toEqual({
      weights: { VTI: 1 },
      source: 'own',
      templateId: null,
      setOn: null,
      lookback: null,
      asked: false,
    });
  });

  it.each(DAMAGED)('with %s is left out of the saved plan and named', (_, target) => {
    localStorage.setItem(STORAGE_KEY, `{"tickers":["VTI"],"target":${target}}`);
    const saved = loadSaved();
    expect(saved.state).toEqual({ tickers: ['VTI'] });
    expect(saved.damage.parts).toEqual(['target weights']);
  });

  it.each(DAMAGED)('with %s is left out of a scenario, which stays', (_, target) => {
    localStorage.setItem(
      'rpcompass_scenarios',
      `[{"name":"a","tickers":["VTI"],"target":${target}}]`
    );
    const saved = loadSaved();
    expect(saved.scenarios).toEqual([{ name: 'a', tickers: ['VTI'] }]);
    expect(saved.damage.parts).toEqual(['target weights']);
  });

  it.each(DAMAGED)('with %s never blocks an import', (_, target) => {
    const plan = importPlan(file(`{"tickers":["VTI"],"target":${target}}`));
    expect(plan.state).toEqual({ schemaVersion: 2, tickers: ['VTI'] });
    expect(plan.targetDropped).toBe(true);
    const other = importPlan(file('{}', `[{"tickers":["VTI"],"target":${target}}]`));
    expect(other.scenarios).toEqual([{ tickers: ['VTI'] }]);
    expect(other.targetDropped).toBe(true);
  });
});

describe('the chosen target in the open app', () => {
  it('is still saved after the app has saved its own state', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    for (const k of ['__VERSION__', '__COMMIT__', '__COMMIT_SHORT__']) vi.stubGlobal(k, 'test');
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    const target = {
      weights: { SPY: 0.5, TLT: 0.5 },
      source: 'own',
      templateId: null,
      setOn: null,
      lookback: null,
      asked: false,
    };
    // The app adds its retirement inputs, which shows that the state read back is its own save.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tickers: ['SPY', 'TLT'], target }));
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(App)));
    const saved = loadState();
    expect(saved).toHaveProperty('retirement');
    expect(saved.target).toEqual(target);
    await act(async () => root.unmount());
  });
});
