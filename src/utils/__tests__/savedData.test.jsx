// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../App';
import { NO_HISTORY } from '../history';
import { damagedFile, dismissDamage, importPlan, loadSaved, saveHistory } from '../storage';

const STATE = 'rpcompass_state';
const SCENARIOS = 'rpcompass_scenarios';
const HISTORY = 'rpcompass_history';
const HELD = { Taxable: { SPY: 100 }, 'Roth IRA': { TLT: 20 } };
let store;

// Node's own localStorage global shadows jsdom's; use an in-memory stand-in.
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    key: i => [...store.keys()][i],
    get length() {
      return store.size;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const put = (key, value) =>
  store.set(key, typeof value === 'string' ? value : JSON.stringify(value));

describe('loadSaved', () => {
  it('has nothing to report for a new visitor', () => {
    expect(loadSaved()).toEqual({
      state: {},
      scenarios: [],
      history: NO_HISTORY,
      damage: null,
    });
    expect([...store.keys()]).toEqual([]);
  });

  it('returns good data unchanged', () => {
    const state = {
      tickers: ['SPY'],
      lookback: '1y',
      threshold: 0.05,
      accounts: { Taxable: 5 },
      currentHoldings: HELD,
      manualPrices: { XYZ: { price: 5, enteredAt: '2026-12-01' } },
      retirement: { monthlySpend: 4000, guardrail: 'none', expectedReturn: null },
      prefs: { fontScale: 1.15 },
      learning: { rubricChoice: null, modules: { cost: { attempts: 1 } } },
      selectedTemplateId: null,
      lastBackupAt: null,
      examplesToCheck: ['Roth IRA'],
    };
    const scenarios = [{ name: 'a', timestamp: 1, tickers: ['TLT'], currentHoldings: HELD }];
    put(STATE, state);
    put(SCENARIOS, scenarios);
    const history = {
      values: [{ date: '2026-12-26', held: { SPY: [100, 620] }, cash: 6000, typed: 0 }],
      paused: true,
      skipped: null,
    };
    saveHistory(history);
    expect(JSON.parse(store.get(HISTORY))).toEqual(history);
    expect(loadSaved()).toEqual({ state, scenarios, history, damage: null });
  });

  it('keeps the plan when only the history is damaged', () => {
    const good = { date: '2026-12-26', held: {}, cash: 5, typed: 0 };
    const raw = JSON.stringify({ values: [good, { date: 'x' }] });
    put(STATE, { currentHoldings: HELD });
    put(HISTORY, raw);
    const { state, history, damage } = loadSaved();
    expect(state.currentHoldings).toEqual(HELD);
    expect(history.values).toEqual([good]);
    expect(damage).toMatchObject({ parts: ['value history'], history: raw });
    expect(JSON.parse(damagedFile(damage)).history).toEqual(JSON.parse(raw));

    put(HISTORY, '{nope');
    expect(loadSaved()).toMatchObject({
      state: { currentHoldings: HELD },
      history: NO_HISTORY,
      damage: { parts: ['value history'], history: '{nope' },
    });
  });

  it('returns good lots unchanged, and drops only damaged ones', () => {
    const lots = {
      SPY: [
        { bought: '2019-03-15', shares: 40, cost: 11_200 },
        { bought: '2026-08-10', shares: 60, cost: 38_400 },
      ],
    };
    const state = { currentHoldings: HELD, lots, sellFirst: 'highest', lotsToCheck: true };
    put(STATE, state);
    expect(loadSaved()).toMatchObject({ state, damage: null });

    const raw = JSON.stringify({ ...state, lots: { SPY: [...lots.SPY, { shares: 'x' }] } });
    put(STATE, raw);
    const { state: mended, damage } = loadSaved();
    expect(mended).toEqual(state);
    expect(damage).toMatchObject({ parts: ['purchase lots'], state: raw });
  });

  it('keeps lots when the holdings are damaged', () => {
    const lots = { SPY: [{ bought: '2019-03-15', shares: 40, cost: 11_200 }] };
    put(STATE, { currentHoldings: { Taxable: { SPY: 'x', TLT: 5 } }, lots });
    const { state, damage } = loadSaved();
    expect(state).toEqual({ currentHoldings: { Taxable: { TLT: 5 } }, lots });
    expect(damage.parts).toEqual(['holdings']);
  });

  it('ignores a choice of order it does not know', () => {
    put(STATE, { sellFirst: 'x', lotsToCheck: 'x', taxRates: { income: 9 } });
    expect(loadSaved()).toMatchObject({ state: {}, damage: null });
    expect(loadSaved().state).not.toHaveProperty('sellFirst');
    expect(loadSaved().state).not.toHaveProperty('taxRates');
    expect(loadSaved().state).not.toHaveProperty('lotsToCheck');
  });

  it('ignores lots inside a scenario', () => {
    put(SCENARIOS, [{ name: 'a', timestamp: 1, tickers: ['TLT'], lots: { SPY: ['x'] } }]);
    expect(loadSaved().damage).toBeNull();
    expect(loadSaved().scenarios).toHaveLength(1);
  });

  it('keeps the history when only the plan is damaged', () => {
    const history = {
      values: [{ date: '2026-12-26', held: {}, cash: 5, typed: 0 }],
      paused: false,
      skipped: null,
    };
    put(STATE, '{nope');
    put(HISTORY, history);
    expect(loadSaved()).toMatchObject({ history, damage: { parts: ['saved plan'] } });
  });

  it.each([
    // [field, saved, what is kept, name shown]
    [
      'currentHoldings',
      { Taxable: null, ...{ 'Roth IRA': { SPY: 10 } } },
      { 'Roth IRA': { SPY: 10 } },
      'holdings',
    ],
    [
      'currentHoldings',
      { Taxable: { SPY: 10, TLT: null, GLD: '5' } },
      { Taxable: { SPY: 10 } },
      'holdings',
    ],
    ['currentHoldings', 'none', undefined, 'holdings'],
    ['accounts', { Taxable: null, 'Roth IRA': 7 }, { 'Roth IRA': 7 }, 'typed balances'],
    ['tickers', ['SPY', 5], ['SPY'], 'ticker list'],
    ['tickers', 'SPY', undefined, 'ticker list'],
    ['threshold', 7, undefined, 'rebalance threshold'],
    ['lookback', '10y', undefined, 'look-back period'],
    [
      'retirement',
      { monthlySpend: '4000', birthYear: 1955 },
      { birthYear: 1955 },
      'retirement inputs',
    ],
    ['prefs', { fontScale: 'big', highContrast: true }, { highContrast: true }, 'display settings'],
    [
      'learning',
      { rubricChoice: 2, modules: { cost: null, risk: {} } },
      { rubricChoice: 2, modules: { risk: {} } },
      'learning progress',
    ],
    ['learning', null, undefined, 'learning progress'],
    [
      'manualPrices',
      { XYZ: { price: 5, enteredAt: null }, ABC: { price: 'x' } },
      { XYZ: { price: 5, enteredAt: null } },
      'typed prices',
    ],
    ['extraTemplateIds', 'x', undefined, 'portfolio choices'],
    ['examplesToCheck', 'Taxable', undefined, 'typed balances'],
    ['examplesToCheck', ['Checking'], undefined, 'typed balances'],
    ['examplesToCheck', [5], undefined, 'typed balances'],
    ['lastBackupAt', 'x', undefined, 'last backup date'],
  ])('repairs %s of %j', (field, value, kept, name) => {
    const raw = JSON.stringify({ comparisonMode: false, [field]: value });
    put(STATE, raw);
    const { state, damage } = loadSaved();
    expect(state[field]).toEqual(kept);
    expect(state.comparisonMode).toBe(false);
    expect(damage.parts).toEqual([name]);
    expect(damage.state).toBe(raw);
  });

  it.each([['{nope'], ['[]'], ['5']])('reports a saved plan that is %s', raw => {
    put(STATE, raw);
    expect(loadSaved()).toMatchObject({ state: {}, damage: { parts: ['saved plan'], state: raw } });
  });

  it('repairs a scenario, and drops one with no tickers', () => {
    const good = { name: 'a', timestamp: 1, tickers: ['SPY'] };
    put(SCENARIOS, [
      good,
      { ...good, name: 'b', currentHoldings: { Taxable: null, 'Roth IRA': { SPY: 1 } } },
      { name: 'c' },
      { ...good, name: {} },
      null,
    ]);
    const { scenarios, damage } = loadSaved();
    expect(scenarios).toEqual([
      good,
      { ...good, name: 'b', currentHoldings: { 'Roth IRA': { SPY: 1 } } },
    ]);
    expect(damage.parts).toEqual(['saved scenarios']);
  });

  it('keeps reporting until dismissed, then still has the original', () => {
    const raw = '{"currentHoldings":{"Taxable":null}}';
    put(STATE, raw);
    loadSaved();
    put(STATE, { currentHoldings: {} }); // the app saves the repaired data
    expect(loadSaved().damage).toMatchObject({ parts: ['holdings'], state: raw });
    dismissDamage();
    expect(loadSaved().damage).toBeNull();
    expect(JSON.parse(store.get('rpcompass_damaged')).state).toBe(raw);
  });

  it('still reports the original when the copy cannot be stored', () => {
    put(STATE, '{nope');
    localStorage.setItem = () => {
      throw new Error('quota');
    };
    expect(loadSaved().damage.state).toBe('{nope');
  });

  it('gives a file that imports once the damaged value is mended by hand', () => {
    put(STATE, { tickers: ['SPY'], currentHoldings: { Taxable: null, 'Roth IRA': { SPY: 10 } } });
    const file = damagedFile(loadSaved().damage);
    expect(() => importPlan(file)).toThrow('Plan currentHoldings');
    const mended = file.replace('"Taxable": null', '"Taxable": {"TLT": 5}');
    expect(importPlan(mended).state.currentHoldings).toEqual({
      Taxable: { TLT: 5 },
      'Roth IRA': { SPY: 10 },
    });
    expect(damagedFile({ parts: [], state: '{nope', scenarios: null })).toContain('{nope');
  });
});

// Strict Mode, as on the dev server, runs effects twice when the app opens.
describe('opening the app in Strict Mode', () => {
  it('never saves the defaults over the saved plan', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    for (const k of ['__VERSION__', '__COMMIT__', '__COMMIT_SHORT__']) vi.stubGlobal(k, 'test');
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    put(STATE, { tickers: ['SPY', 'TLT'], currentHoldings: HELD, prefs: { fontScale: 1.15 } });
    const saves = [];
    const setItem = localStorage.setItem;
    localStorage.setItem = (k, v) => {
      if (k === STATE) saves.push(JSON.parse(v));
      setItem(k, v);
    };
    const root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(
        <React.StrictMode>
          <App />
        </React.StrictMode>
      )
    );
    expect(saves.length).toBeGreaterThan(0);
    for (const s of saves) {
      expect(s.currentHoldings).toEqual(HELD);
      expect(s.tickers).toEqual(['SPY', 'TLT']);
      expect(s.prefs.fontScale).toBe(1.15);
    }
    await act(async () => root.unmount());
  });
});
