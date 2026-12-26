import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VNQ: { price: 90 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';

async function analyse(page, currentHoldings) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 },
    currentHoldings,
    prefs: { sharesNoticeSeen: true },
  });
  await page.click('button:has-text("Run Analysis")');
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}

const table = page => page.locator('#panel-analysis table').first();
const cells = (page, ticker) =>
  table(page)
    .locator('tbody tr', { has: page.locator('td:first-child', { hasText: ticker }) })
    .locator('td');

test.describe('Holdings outside the ticker list, on the Targets tab', () => {
  // 100 SPY x 600 + 200 TLT x 95 + (60 + 40) VNQ x 90 + 1,000 cash = 89,000. VNQ is 9,000 of it.
  // SPY and TLT have the same price history, so each gets half: 44,500.
  const HELD = {
    Taxable: { SPY: 100, TLT: 200, VNQ: 60, CASH: 1000 },
    'Roth IRA': { VNQ: 40 },
  };

  test('have a row with a 0% target, and the rows add up to the total', async ({ page }) => {
    await analyse(page, HELD);
    await expect(page.getByTestId('total-value')).toHaveText('$89,000');
    // Ticker, volatility, target, target value, current value, off target
    await expect(cells(page, 'VNQ')).toHaveText([
      'VNQ',
      '—',
      '0.0%',
      '$0.00',
      '$9,000',
      '+10.1% ⚠',
    ]);
    await expect(cells(page, 'SPY').nth(3)).toHaveText('$44,500');
    const values = await table(page).locator('tbody td:nth-child(5)').allInnerTexts();
    const dollars = values.map(v => Number(v.replace(/[$,]/g, '')));
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(89000);
    await expect(page.locator('#panel-analysis')).toContainText(
      'Not in your ticker list, so the target is 0%: VNQ.'
    );
  });

  test('have a bar', async ({ page }) => {
    await analyse(page, HELD);
    // Furthest from target first
    await expect(page.getByTestId('target-chart').getByRole('listitem')).toHaveText([
      /^TLT\s*21\.3%\s*target 50\.0%/,
      /^SPY\s*67\.4%\s*target 50\.0%/,
      /^VNQ\s*10\.1%\s*target 0\.0%/,
      /^CASH\s*1\.1%\s*target 0\.0%/,
    ]);
    await expect(page.locator('[data-part="bar"]')).toHaveCount(4);
  });

  test('say when they have no price', async ({ page }) => {
    await analyse(page, { Taxable: { SPY: 100, XYZ: 5 } });
    await expect(cells(page, 'XYZ')).toHaveText(['XYZ', '—', '0.0%', '$0.00', 'No price', '—']);
  });

  test('add nothing when every holding is listed', async ({ page }) => {
    await analyse(page, { Taxable: { SPY: 100, TLT: 200, VNQ: 0 } });
    await expect(table(page).locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('#panel-analysis')).not.toContainText('Not in your ticker list');
  });
});
