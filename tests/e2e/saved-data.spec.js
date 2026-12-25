import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { mockPrices } from './helpers/mockPrices.js';

const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const TRAD = 'Traditional IRA / 401k';
const NOTHING_TYPED = { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 };

// Saves the data once, so a reload sees what the app itself saved.
async function open(page, state, scenarios) {
  await mockPrices(page, CLOSES, undefined, { SPY: { price: 600 }, TLT: { price: 95 } });
  await page.addInitScript(
    ([s, sc]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rpcompass_state', s);
      if (sc) localStorage.setItem('rpcompass_scenarios', sc);
    },
    [
      typeof state === 'string' ? state : JSON.stringify(state),
      scenarios && JSON.stringify(scenarios),
    ]
  );
  await page.goto('/risk-parity-compass/');
}
const notice = page => page.getByTestId('damage-notice');
const total = page => page.getByTestId('total-value');

test.describe('Damaged saved data', () => {
  test('one bad account keeps the others, and says so until dismissed', async ({ page }) => {
    await open(page, {
      tickers: ['SPY', 'TLT'],
      accounts: NOTHING_TYPED,
      currentHoldings: { Taxable: null, 'Roth IRA': { SPY: 10 } },
      prefs: { sharesNoticeSeen: true },
    });
    // 10 SPY @ $600
    await expect(total(page)).toHaveText('$6,000');
    await expect(notice(page)).toContainText('holdings');
    await page.reload();
    await expect(total(page)).toHaveText('$6,000');
    const axe = await new AxeBuilder({ page }).include('[data-testid="damage-notice"]').analyze();
    expect(axe.violations).toEqual([]);

    const saving = page.waitForEvent('download');
    await notice(page).getByRole('button', { name: 'Download the original' }).click();
    const file = JSON.parse(await readFile(await (await saving).path(), 'utf8'));
    expect(file.state.currentHoldings).toEqual({ Taxable: null, 'Roth IRA': { SPY: 10 } });

    await notice(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(page)).toHaveCount(0);
    await page.reload();
    await expect(total(page)).toHaveText('$6,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('unreadable data opens with the examples and says so', async ({ page }) => {
    await open(page, '{nope');
    await expect(total(page)).toHaveText('$100,000');
    await expect(notice(page)).toContainText('saved plan');
  });

  test('a missing retirement field gets its default, without a notice', async ({ page }) => {
    await open(page, { retirement: { monthlySpend: 2500 } });
    await page.click('button:has-text("Run Analysis")');
    await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await expect(page.locator('#ret-monthly-spend')).toHaveValue('2500');
    await expect(page.locator('#ret-guardrail')).toHaveValue('none');
    await expect(page.locator('#ret-birth-year')).toHaveValue('1960');
    await expect(notice(page)).toHaveCount(0);
  });

  test('a damaged scenario still loads', async ({ page }) => {
    await open(page, { accounts: NOTHING_TYPED, prefs: { sharesNoticeSeen: true } }, [
      {
        name: 'Mine',
        timestamp: 1,
        tickers: ['SPY'],
        currentHoldings: { Taxable: null, 'Roth IRA': { TLT: 100 } },
      },
    ]);
    await expect(notice(page)).toContainText('saved scenarios');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    // 100 TLT @ $95
    await expect(total(page)).toHaveText('$9,500');
  });
});
