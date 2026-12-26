import { describe, it, expect } from 'vitest';
import { chartTop, targetRows } from '../finance';

// Case numbers are from docs/changes/71-target-chart/spec.md, worked by hand. Trigger 5%.
const entry = (name, value, target = 0) => ({ name, value, target });
const CASE_1 = [
  entry('SPY', 60000, 0.5),
  entry('TLT', 19000, 0.5),
  entry('VNQ', 9000),
  entry('CASH', 1000),
];
const names = rows => rows.map(r => r.name);
const points = rows => rows.map(r => (r.gap === null ? null : Number((r.gap * 100).toFixed(3))));
const percent = rows => rows.map(r => Number((r.weight * 100).toFixed(3)));
const pair = (spy, tlt) => [entry('SPY', spy, 0.5), entry('TLT', tlt, 0.5)];

describe('targetRows and chartTop', () => {
  it('case 1 and 2: furthest from target first, on one scale', () => {
    const rows = targetRows(CASE_1, 89000, 0.05);
    expect(names(rows)).toEqual(['TLT', 'SPY', 'VNQ', 'CASH']);
    expect(percent(rows)).toEqual([21.348, 67.416, 10.112, 1.124]);
    expect(points(rows)).toEqual([-28.652, 17.416, 10.112, 1.124]);
    expect(rows.map(r => r.past)).toEqual([true, true, true, false]);
    expect(chartTop(rows)).toBe(0.7);
  });

  it('case 4: a typed balance comes last and has no gap', () => {
    const rows = targetRows([entry('Typed balances', 120000, null), ...CASE_1], 209000, 0.05);
    expect(names(rows)).toEqual(['TLT', 'SPY', 'VNQ', 'CASH', 'Typed balances']);
    expect(percent(rows)).toEqual([9.091, 28.708, 4.306, 0.478, 57.416]);
    expect(points(rows)).toEqual([-40.909, -21.292, 4.306, 0.478, null]);
    expect(rows[4].past).toBe(false);
    expect(rows.reduce((sum, r) => sum + r.weight, 0)).toBeCloseTo(1, 12);
    expect(chartTop(rows)).toBe(0.6);
  });

  it('case 5: only example balances', () => {
    const rows = targetRows([...pair(0, 0), entry('Example balances', 100000, null)], 100000, 0.05);
    expect(names(rows)).toEqual(['SPY', 'TLT', 'Example balances']);
    expect(points(rows)).toEqual([-50, -50, null]);
    expect(chartTop(rows)).toBe(1);
  });

  it('case 6: equal gaps keep the order given, and are not past the trigger', () => {
    const [spy, tlt] = pair(54000, 46000);
    const rows = targetRows([tlt, spy], 100000, 0.05);
    expect(names(rows)).toEqual(['TLT', 'SPY']);
    expect(names(targetRows([spy, tlt], 100000, 0.05))).toEqual(['SPY', 'TLT']);
    expect(points(rows)).toEqual([-4, 4]);
    expect(rows.map(r => r.past)).toEqual([false, false]);
  });

  it('case 7: past the trigger, over and under', () => {
    const rows = targetRows(pair(55100, 44900), 100000, 0.05);
    expect(points(rows)).toEqual([5.1, -5.1]);
    expect(rows.map(r => r.past)).toEqual([true, true]);
  });

  it('a gap equal to the trigger is not past it', () => {
    const rows = targetRows(pair(55000, 45000), 100000, 0.05);
    expect(rows.map(r => r.past)).toEqual([false, false]);
  });

  it('case 8: on target, with the scale not rounded up further', () => {
    const rows = targetRows(pair(50000, 50000), 100000, 0.05);
    expect(points(rows)).toEqual([0, 0]);
    expect(chartTop(rows)).toBe(0.5);
  });

  it('case 9: no price comes after cash and changes nothing else', () => {
    const rows = targetRows([entry('XYZ', null), ...CASE_1], 89000, 0.05);
    expect(names(rows)).toEqual(['TLT', 'SPY', 'VNQ', 'CASH', 'XYZ']);
    expect(rows[4]).toMatchObject({ weight: null, gap: null, past: false });
    expect(rows.slice(0, 4)).toEqual(targetRows(CASE_1, 89000, 0.05));
    expect(chartTop(rows)).toBe(0.7);
  });

  it('a total of $0 gives weights of 0', () => {
    const rows = targetRows(pair(0, 0), 0, 0.05);
    expect(rows.map(r => r.weight)).toEqual([0, 0]);
    expect(points(rows)).toEqual([-50, -50]);
    expect(chartTop([])).toBe(0.1);
  });
});
