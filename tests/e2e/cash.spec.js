import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';

const MOCK_CLOSES = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);

test.beforeEach(async ({ page }) => {
  await mockPrices(page, MOCK_CLOSES);
  await page.goto('/risk-parity-compass/');
  await page.waitForSelector('#root');
  await page.click('button:has-text("Current Holdings")');
});

test.describe('Cash tracking', () => {
  test('cash counts toward the total and the account, and persists', async ({ page }) => {
    await page.fill('#cash-Taxable', '10000');
    // Cash is the whole account now; the example balances no longer count.
    await expect(page.getByTestId('balance-Taxable')).toContainText('$10,000 from your shares');
    await expect(page.getByTestId('total-value')).toHaveText('$10,000');
    await expect(page.getByText('Total tracked (incl. cash): $10,000')).toBeVisible();
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem('rpcompass_state') || '{}')?.currentHoldings?.Taxable
          ?.CASH === 10000
    );
    await page.reload();
    await page.waitForSelector('#root');
    await page.click('button:has-text("Current Holdings")');
    await expect(page.locator('#cash-Taxable')).toHaveValue('10000');
  });

  test('trades show cash left after buys', async ({ page }) => {
    await page.fill('#cash-Taxable', '50000');
    await page.click('button:has-text("Run Analysis")');
    await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
    await page.click('button:has-text("Trades")');
    await expect(page.getByTestId('account-change').locator('tr', { hasText: 'Cash' })).toHaveText(
      /^Cash\s*\$50,000 · 100\.0%\s*\$0\.00 · 0\.0%$/
    );
  });

  test('shows no target drift before an analysis', async ({ page }) => {
    await page.fill('#cash-Taxable', '10000');
    await expect(page.getByTestId('total-value')).toHaveText('$10,000');
    await expect(page.getByText(/\d% target/)).toHaveCount(0);
  });
});

test('flags a position far from its risk parity target after analysis', async ({ page }) => {
  // Everything in SPY; risk parity never puts ~all of the portfolio in one asset.
  await page.fill('#holding-Taxable-SPY', '100');
  await page.click('button:has-text("Run Analysis")');
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  await page.click('button:has-text("Current Holdings")');
  await expect(page.getByText(/SPY is .* of holdings vs .* target/)).toBeVisible();
});

test('analysis lists cash as a current weight with a 0% target', async ({ page }) => {
  await page.fill('#cash-Taxable', '10000');
  await page.click('button:has-text("Run Analysis")');
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  // Cash is all of the $10,000 total: 100.0% current, 0.0% target
  const row = page.locator('tr', { has: page.locator('td:text-is("CASH")') });
  await expect(row).toContainText('$10,000');
  await expect(row).toContainText('+100.0%');
});
