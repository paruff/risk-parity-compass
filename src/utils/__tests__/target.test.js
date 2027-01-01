import { describe, it, expect } from 'vitest';
import { getTemplate } from '../portfolios';
import { fromTemplate, isSet, setWeight, totalOf, weighted, withFunds } from '../target';

// Weights are fractions. Expected totals are added by hand in the comments.
const target = (weights, source = 'own') => ({
  weights,
  source,
  templateId: null,
  setOn: null,
  lookback: null,
  asked: false,
});
const FUNDS = ['AAA', 'BBB', 'CCC'];

describe('isSet', () => {
  it('is true once any weight is filled in, 0 included', () => {
    expect(isSet(target({ AAA: 0, BBB: null }))).toBe(true);
    expect(isSet(target({ CASH: 0.1 }))).toBe(true);
  });
  it('is false with no target or only empty boxes', () => {
    expect(isSet(null)).toBe(false);
    expect(isSet(undefined)).toBe(false);
    expect(isSet(target({}))).toBe(false);
    expect(isSet(target({ AAA: null }))).toBe(false);
  });
});

describe('totalOf', () => {
  it('says what is left to assign', () => {
    // 40 + 40 + 19.5 = 99.5
    const total = totalOf(target({ AAA: 0.4, BBB: 0.4, CCC: 0.195 }), FUNDS);
    expect(total).toEqual({
      complete: false,
      missing: [],
      over: -50,
      text: '0.50% left to assign',
    });
  });
  it('says what is too much', () => {
    // 60 + 41 = 101
    const total = totalOf(target({ AAA: 0.6, BBB: 0.41 }), ['AAA', 'BBB']);
    expect(total).toEqual({ complete: false, missing: [], over: 100, text: '1.00% too much' });
  });
  it('accepts three funds only once they reach exactly 100%', () => {
    // 3 x 33.33 = 99.99; 33.33 + 33.33 + 33.34 = 100
    const short = totalOf(target({ AAA: 0.3333, BBB: 0.3333, CCC: 0.3333 }), FUNDS);
    expect(short.text).toBe('0.01% left to assign');
    expect(short.complete).toBe(false);
    const full = totalOf(target({ AAA: 0.3333, BBB: 0.3333, CCC: 0.3334 }), FUNDS);
    expect(full).toEqual({ complete: true, missing: [], over: 0, text: '100.00% ✓' });
  });
  it('is not complete while a fund has no weight, even at 100%', () => {
    const total = totalOf(target({ AAA: 0.5, BBB: 0.5, CCC: null }), FUNDS);
    expect(total.missing).toEqual(['CCC']);
    expect(total.complete).toBe(false);
  });
  it('counts cash, and takes no cash weight as 0', () => {
    // 45 + 45 + 10 = 100
    expect(totalOf(target({ AAA: 0.45, BBB: 0.45, CASH: 0.1 }), ['AAA', 'BBB']).complete).toBe(
      true
    );
    expect(totalOf(target({ AAA: 0.5, BBB: 0.5 }), ['AAA', 'BBB']).complete).toBe(true);
  });
  it('counts a ticker listed twice once, and CASH in the list as cash', () => {
    // 50 + 40 + 10 = 100
    const total = totalOf(target({ AAA: 0.5, BBB: 0.4, CASH: 0.1 }), ['AAA', 'BBB', 'AAA', 'CASH']);
    expect(total).toEqual({ complete: true, missing: [], over: 0, text: '100.00% ✓' });
  });
});

describe('setWeight', () => {
  const start = fromTemplate(getTemplate('golden-butterfly'), '2026-12-31');

  it('takes a percent and makes the weights my own', () => {
    const next = setWeight(start, 'VTI', '25.5');
    expect(next.weights.VTI).toBe(0.255);
    expect(next).toMatchObject({ source: 'own', templateId: null, setOn: null });
    expect(start.weights.VTI).toBe(0.2);
  });
  it('starts a target where there was none', () => {
    expect(setWeight(null, 'AAA', 33.34)).toEqual(target({ AAA: 0.3334 }));
  });
  it('empties a weight for an empty box', () => {
    expect(setWeight(start, 'VTI', '').weights.VTI).toBeNull();
    expect(setWeight(start, 'VTI', '  ').weights.VTI).toBeNull();
  });
  it('leaves the target alone when nothing changes', () => {
    expect(setWeight(start, 'VTI', '20')).toBe(start);
    expect(setWeight(null, 'AAA', '')).toBeNull();
  });
  it('refuses what is not a percent with at most two decimals', () => {
    for (const bad of ['-1', '100.01', '33.333', 'abc', NaN, Infinity]) {
      expect(setWeight(start, 'VTI', bad)).toBe(start);
    }
    expect(setWeight(start, 'VTI', '0').weights.VTI).toBe(0);
    expect(setWeight(start, 'VTI', '100').weights.VTI).toBe(1);
  });
});

describe('withFunds', () => {
  const start = target({ AAA: 0.6, BBB: 0.4, CASH: 0 }, 'template');

  it('drops a removed fund, which leaves a gap', () => {
    const next = withFunds(start, ['AAA']);
    expect(next.weights).toEqual({ AAA: 0.6, CASH: 0 });
    expect(next.source).toBe('own');
    expect(totalOf(next, ['AAA']).text).toBe('40.00% left to assign');
  });
  it('adds a new fund with no weight', () => {
    const next = withFunds(start, ['AAA', 'BBB', 'CCC']);
    expect(next.weights).toEqual({ AAA: 0.6, BBB: 0.4, CCC: null, CASH: 0 });
    expect(next.source).toBe('own');
  });
  it('leaves the target alone when the funds are the same', () => {
    expect(withFunds(start, ['BBB', 'AAA', 'AAA'])).toBe(start);
  });
  it('leaves an unset target alone', () => {
    const unset = target({}, 'earlier');
    expect(withFunds(unset, ['AAA'])).toBe(unset);
    expect(withFunds(null, ['AAA'])).toBeNull();
  });
});

describe('fromTemplate', () => {
  it('takes the template’s weights as a copy', () => {
    const template = getTemplate('golden-butterfly');
    const made = fromTemplate(template, '2026-12-31');
    expect(made).toEqual({
      weights: { VTI: 0.2, VIOV: 0.2, VGLT: 0.2, SHY: 0.2, GLDM: 0.2 },
      source: 'template',
      templateId: 'golden-butterfly',
      setOn: '2026-12-31',
      lookback: null,
      asked: false,
    });
    expect(made.weights).not.toBe(template.allocations);
  });
});

describe('weighted', () => {
  it('keeps only the weights above 0', () => {
    expect(weighted({ AAA: 0.6, BBB: 0, CCC: null, CASH: 0.4 })).toEqual({ AAA: 0.6, CASH: 0.4 });
  });
});
