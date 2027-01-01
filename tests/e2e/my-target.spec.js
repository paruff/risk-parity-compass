import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { layoutProblems } from './helpers/layoutProblems.js';
import { mockPrices } from './helpers/mockPrices.js';

// Made-up prices and holdings, from the test values in docs/changes/147-chosen-target/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = {
  VTI: { price: 400 },
  VIOV: { price: 100 },
  VGLT: { price: 50 },
  SHY: { price: 80 },
  GLDM: { price: 80 },
};
const TRAD = 'Traditional IRA / 401k';
const FUNDS = Object.keys(PRICES);
const EQUAL_RISK = 'Equal risk, worked out each time you run the analysis';

// $1,000,000, 20% in each fund (case 1).
const AT_TARGET = { VTI: 500, VIOV: 2000, VGLT: 4000, SHY: 2500, GLDM: 2500 };
const planWith = (held, more = {}) => ({
  tickers: FUNDS,
  accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 },
  currentHoldings: { [TRAD]: held },
  prefs: { sharesNoticeSeen: true },
  ...more,
});

const card = page => page.getByTestId('my-target');
const box = (page, ticker) => page.getByLabel(`${ticker} target, percent`);
const run = page => page.getByRole('button', { name: '▶ Run Analysis' });
const total = page => page.getByTestId('target-total');
const source = page => page.getByTestId('target-source');
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('rpcompass_state')));
const openTargets = page => page.getByRole('tab', { name: 'Risk Parity Targets' }).click();

// Saved once, not on every load, so that a reload shows what the app saved.
async function open(page, plan) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await page.goto('/risk-parity-compass/');
  await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), plan);
  await page.reload();
  await openTargets(page);
}

async function type(page, weights) {
  for (const [ticker, percent] of Object.entries(weights)) await box(page, ticker).fill(percent);
}
const EACH_20 = Object.fromEntries(FUNDS.map(t => [t, '20']));

async function analyse(page) {
  await run(page).click();
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}

// Each trade as "ACTION TICKER shares".
async function trades(page) {
  await page.getByRole('tab', { name: /^Trades/ }).click();
  const rows = page.locator('#panel-trades table').first().locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const cells = await rows.evaluateAll(all =>
    all.map(row => [0, 1, 3].map(i => row.cells[i].textContent.trim()).join(' '))
  );
  return cells.sort();
}

test.describe('Typing my own weights', () => {
  test('a portfolio already at them needs no trades', async ({ page }) => {
    await open(page, planWith(AT_TARGET));
    await type(page, EACH_20);
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    await expect(source(page)).toHaveText('Your own weights');
    await analyse(page);
    await page.getByRole('tab', { name: /^Trades/ }).click();
    await expect(page.getByText('No trades needed.')).toBeVisible();
  });

  test('a portfolio away from them gets the trades that reach them', async ({ page }) => {
    // Case 3: 26, 18, 18, 19 and 19% of $1,000,000.
    await open(page, planWith({ VTI: 650, VIOV: 1800, VGLT: 3600, SHY: 2375, GLDM: 2375 }));
    await type(page, EACH_20);
    await analyse(page);
    expect(await trades(page)).toEqual([
      'BUY GLDM 125.00',
      'BUY SHY 125.00',
      'BUY VGLT 400.00',
      'BUY VIOV 200.00',
      'SELL VTI 150.00',
    ]);
  });

  test('weights short of 100% turn Run Analysis off and say why', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV', 'VGLT'] }));
    await type(page, { VTI: '40', VIOV: '40', VGLT: '20' });
    await analyse(page);
    await type(page, { VGLT: '19.5' });
    await expect(total(page)).toHaveText('Total 0.50% left to assign');
    await expect(run(page)).toBeDisabled();
    await expect(page.getByText(/Run Analysis is off/)).toHaveText(
      'Run Analysis is off: 0.50% left to assign in My target.'
    );
    // The earlier results stay, marked as out of date.
    await expect(page.getByText('Inputs changed since the last analysis.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recalculate' })).toBeDisabled();
    await expect(page.getByText('Risk Parity Weights')).toBeVisible();
  });

  test('a fund I add has to be filled in, and removing one leaves a gap', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await type(page, { VTI: '60', VIOV: '40' });
    await page.fill('#tickers-input', 'VTI, VIOV, SHY');
    await page.press('#tickers-input', 'Enter');
    await expect(box(page, 'SHY')).toHaveValue('');
    await expect(page.getByText(/Run Analysis is off/)).toContainText('SHY needs a weight');
    await type(page, { SHY: '0' });
    await expect(run(page)).toBeEnabled();
    await page.fill('#tickers-input', 'VIOV, SHY');
    await page.press('#tickers-input', 'Enter');
    await expect(total(page)).toHaveText('Total 60.00% left to assign');
    await expect(run(page)).toBeDisabled();
  });

  test('with none filled in, equal risk is worked out as before', async ({ page }) => {
    // The same price history for both, so equal risk is half each.
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await analyse(page);
    const targets = page.locator('#panel-analysis table').first().locator('tbody td:nth-child(3)');
    await expect(targets.nth(0)).toHaveText('50.0%');
    await expect(targets.nth(1)).toHaveText('50.0%');

    await type(page, { VTI: '30' });
    await expect(source(page)).toHaveText('Your own weights');
    await type(page, { VTI: '' });
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await expect(run(page)).toBeEnabled();
    await expect.poll(async () => (await saved(page)).target).toBeUndefined();
  });

  test('they stay after a reload, in a scenario and in an exported plan', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await type(page, { VTI: '62.5', VIOV: '37.5' });
    await page.reload();
    await openTargets(page);
    await expect(box(page, 'VTI')).toHaveValue('62.5');
    await expect(box(page, 'VIOV')).toHaveValue('37.5');
    await expect(source(page)).toHaveText('Your own weights');

    await page.fill('#scenario-name', 'Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export plan' }).click(),
    ]);
    const buffer = await readFile(await download.path());

    await type(page, { VTI: '10', VIOV: '90' });
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(box(page, 'VTI')).toHaveValue('62.5');

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await openTargets(page);
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await page.setInputFiles('input[aria-label="Import plan file"]', {
      name: 'plan.json',
      mimeType: 'application/json',
      buffer,
    });
    await expect(page.getByText('Plan imported.')).toBeVisible();
    await expect(box(page, 'VTI')).toHaveValue('62.5');
    await expect(box(page, 'VIOV')).toHaveValue('37.5');
  });

  test('the card works from the keyboard and has no violations', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await box(page, 'VTI').focus();
    await page.keyboard.type('55');
    await page.keyboard.press('Tab');
    await expect(box(page, 'VIOV')).toBeFocused();
    await page.keyboard.type('45');
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    const { violations } = await new AxeBuilder({ page }).include('#panel-analysis').analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
  ]) {
    test(`the card fits ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, planWith(AT_TARGET, { prefs: { sharesNoticeSeen: true, fontScale } }));
      await type(page, { ...EACH_20, GLDM: '19.99' });
      await expect(total(page)).toHaveText('Total 0.01% left to assign');
      expect(await layoutProblems(card(page))).toEqual([]);
    });
  }
});
