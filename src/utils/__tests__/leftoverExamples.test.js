import { describe, it, expect } from 'vitest';
import { leftoverExamples } from '../finance';

const TRAD = 'Traditional IRA / 401k';
const typed = (Taxable, traditional, roth) => ({
  Taxable,
  [TRAD]: traditional,
  'Roth IRA': roth,
});

// Case numbers are from docs/changes/120-example-balances/spec.md.
describe('leftoverExamples', () => {
  it.each([
    ['case 1', typed(60000, 30000, 20000), [TRAD, 'Roth IRA']],
    ['case 6', typed(50000, 30000, 90000), ['Taxable', TRAD]],
    ['case 7', typed(50000, 120000, 20000), ['Taxable', 'Roth IRA']],
    ['case 8, all three unchanged', typed(50000, 30000, 20000), []],
    ['case 10, a cent off', typed(60000, 30000.01, 0), []],
    ['an account missing', { [TRAD]: 30000, 'Roth IRA': 20000 }, [TRAD, 'Roth IRA']],
    ['an amount in another account', typed(30000, 20000, 50000), []],
    ['nothing saved', undefined, []],
  ])('%s', (_name, balances, expected) => {
    expect(leftoverExamples(balances)).toEqual(expected);
  });
});
