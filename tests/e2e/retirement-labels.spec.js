import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Made-up prices and balances. 600 month-ends: 50.0 years of the funds' "own" history.
const series = (wave, slope) =>
  Array.from({ length: 600 }, (_, i) => 100 + Math.sin(i * wave) * 2 + i * slope);
const CLOSES = series(0.1, 0.03);
const TIMESTAMPS = Array.from({ length: 600 }, (_, i) => Date.UTC(1976, 10 + i, 15) / 1000);

test.describe.configure({ timeout: 120000 });

async function calculate(page, tickers) {
  await mockPrices(page, CLOSES, TIMESTAMPS, { VNQ: { closes: series(0.23, 0.05) } });
  await openWithState(page, {
    tickers,
    accounts: { Taxable: 200000, 'Traditional IRA / 401k': 500000, 'Roth IRA': 100000 },
    prefs: { sharesNoticeSeen: true },
  });
  await page
    .getByRole('button', { name: /Run Analysis/ })
    .first()
    .click();
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.getByRole('tab', { name: /Retirement/ }).click();
  await page.fill('#ret-monthly-spend', '4000');
  await page.selectOption('#ret-guardrail', 'rpr-80');
  await recalculate(page);
}

async function recalculate(page) {
  await page
    .locator('#panel-retirement button')
    .filter({ hasText: /^▶ Calculate$/ })
    .click();
  await expect(page.getByTestId('metric-swr')).toBeVisible({ timeout: 90000 });
}

test('with proxy history, each figure says which portfolio and history it uses', async ({
  page,
}) => {
  await calculate(page, ['SPY', 'TLT', 'GLD']);
  const basis = page.getByTestId('history-windows');
  await expect(basis).toContainText('Your target portfolio, not the mix you hold now');
  await expect(basis).toContainText(
    'SWR, PWR, success, max drawdown and the start-year chart use 1928–2025 annual index proxies, not your ETFs’ own history'
  );
  // 1928–2025 is 98 years, so 99 year-end points and 99 − 30 + 1 = 70 windows of 30 years.
  await expect(basis).toContainText('Historical windows: 70');
  await expect(basis).toContainText('inflation-adjusted balance, withdrawals included');
  await expect(page.getByText('Max Drawdown (incl. Withdrawals)')).toBeVisible();
  await expect(page.getByTestId('metric-maxdd')).toHaveText(/^\d+\.\d%$/);

  await expect(page.getByTestId('metric-horizon')).toHaveText('50.0 yr');
  await expect(page.getByTestId('basis-horizon')).toHaveText(
    'Your ETFs’ own price history. Not used for SWR, PWR, success or drawdown.'
  );
  await expect(page.getByTestId('basis-buffer')).toHaveText(
    'Target portfolio, one run through your ETFs’ own price history.'
  );
  await expect(page.getByTestId('basis-backtest')).toHaveText(
    'Target portfolio on 1928–2025 annual index proxies.'
  );
  await expect(page.getByTestId('guardrail-comparison')).toContainText(
    'Both runs use your target portfolio'
  );
  await expect(page.getByTestId('mc-method')).toContainText(
    'Your target portfolio. Method: resampled calendar years 1928–2025'
  );
  await expect(page.getByTestId('mc-method')).not.toContainText('Zero drift');
  await expect(page.getByTestId('basis-rmd')).toHaveText(
    'Uses today’s Traditional IRA / 401k balance at every age: no growth, no withdrawals, no price history.'
  );
  await expect(page.getByTestId('basis-sequencing')).toHaveText(
    'This year only, from today’s account balances: spending after Social Security and pension, and any RMD. No price history.'
  );

  // The resampled method ignores the drift setting, and says so.
  await page.selectOption('#ret-drift-mode', 'zero');
  await recalculate(page);
  await expect(page.getByTestId('mc-method')).toContainText(
    'The Zero drift setting has no effect with this method.'
  );
});

test('with no proxy for a fund, figures say they use the funds’ own history', async ({ page }) => {
  await calculate(page, ['SPY', 'VNQ']);
  const basis = page.getByTestId('history-windows');
  await expect(basis).toContainText(
    'SWR, PWR, success, max drawdown and the start-year chart use your ETFs’ own monthly history'
  );
  // 600 months, 360 to a window: 600 − 360 + 1 = 241 windows.
  await expect(basis).toContainText('Historical windows: 241');
  await expect(basis).not.toContainText('1928');
  await expect(page.getByTestId('basis-horizon')).toHaveText('Your ETFs’ own price history.');
  await expect(page.getByTestId('basis-backtest')).toHaveText(
    'Target portfolio on your ETFs’ own monthly history.'
  );
  const method = page.getByTestId('mc-method');
  await expect(method).toContainText('Your target portfolio. Method: Gaussian shocks');
  await expect(method).toContainText(
    'Volatility and correlation come from the prices in your last analysis; average return from your ETFs’ own price history.'
  );
  // The words follow the projection on screen, not an input changed since.
  await page.selectOption('#ret-drift-mode', 'zero');
  await expect(method).toContainText('average return from your ETFs’ own price history.');
  await recalculate(page);
  await expect(method).toContainText('average return set to zero.');
});

// TEMPORARY: prints screenshots to the CI log. Remove before merge.
for (const [name, width, height] of [
  ['desktop', 1280, 3300],
  ['phone', 390, 6000],
]) {
  test(`screenshot ${name}`, async ({ page }) => {
    // Calculate first: on a phone the Run Analysis button is in a drawer.
    await calculate(page, ['SPY', 'TLT', 'GLD']);
    await page.setViewportSize({ width, height });
    const shot = await page.locator('#panel-retirement').screenshot({ type: 'jpeg', quality: 55 });
    const text = shot.toString('base64');
    for (let i = 0; i < text.length; i += 4000)
      console.log(`SHOT ${name} ${String(i / 4000).padStart(4, '0')} ${text.slice(i, i + 4000)}`);
  });
}
