import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';

const MOCK_CLOSES = Array.from({ length: 600 }, (_, i) => 100 + Math.sin(i * 0.1) * 2 + i * 0.03);
const MOCK_TIMESTAMPS = Array.from({ length: 600 }, (_, i) =>
  Math.floor((Date.now() - 600 * 30 * 24 * 60 * 60 * 1000 + i * 30 * 24 * 60 * 60 * 1000) / 1000)
);

test.describe.configure({ timeout: 120000 });

async function clickRetirementCalculate(page) {
  await page
    .locator('#panel-retirement button')
    .filter({ hasText: /^▶ Calculate$/ })
    .click();
}

test.beforeEach(async ({ page }) => {
  await mockPrices(page, MOCK_CLOSES, MOCK_TIMESTAMPS);
  await page.goto('/risk-parity-compass/');
  await page.waitForSelector('#root');
});

test('Run Analysis produces results', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
});

test('Retirement tab shows inputs after analysis', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await expect(page.getByLabel(/Monthly spend/i)).toBeVisible({ timeout: 10000 });
  await expect(page.getByLabel(/Inflation rate/i)).toBeVisible();
  await expect(page.getByLabel(/Horizon.*years/i)).toBeVisible();
});

test('Calculate retirement metrics shows SWR', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');

  await page.fill('#ret-monthly-spend', '4000');
  await page.fill('#ret-horizon-years', '30');
  await page.fill('#ret-birth-year', '1960');
  await page.fill('#ret-inflation-rate', '0.03');

  await clickRetirementCalculate(page);

  await expect(page.getByText('Safe Withdrawal Rate (SWR)')).toBeVisible({ timeout: 120000 });

  const swrText = await page
    .getByText('Safe Withdrawal Rate (SWR)')
    .locator('xpath=preceding-sibling::*[1]')
    .textContent();
  expect(swrText).toMatch(/^\d+(\.\d+)?%$/);
  expect(swrText).not.toMatch(/NaN/);
});

test('Calculate retirement metrics shows RMD table', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');

  await page.fill('#ret-monthly-spend', '5000');
  await page.fill('#ret-horizon-years', '30');
  await page.fill('#ret-birth-year', '1955');
  await page.fill('#ret-inflation-rate', '0.03');

  await clickRetirementCalculate(page);

  await expect(page.getByText(/Required Minimum Distribution/i)).toBeVisible({ timeout: 90000 });
  await expect(page.locator('table.sd-table tbody tr').first()).toBeVisible();
  await expect(page.getByText(/Distribution period/i)).toBeVisible();
});

test('Calculate retirement metrics shows withdrawal sequencing', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');

  await page.fill('#ret-monthly-spend', '5000');
  await page.fill('#ret-horizon-years', '30');
  await page.fill('#ret-birth-year', '1960');
  await page.fill('#ret-inflation-rate', '0.03');

  await clickRetirementCalculate(page);

  await expect(page.getByText(/Withdrawal sequencing/i)).toBeVisible({ timeout: 90000 });
  await expect(page.getByRole('columnheader', { name: /Taxable Withdrawal/i })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Traditional Withdrawal/i })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Roth Withdrawal/i })).toBeVisible();
});

test('Monte Carlo and Backtest charts render', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');

  await page.fill('#ret-monthly-spend', '4000');
  await page.fill('#ret-horizon-years', '30');
  await page.fill('#ret-birth-year', '1960');
  await page.fill('#ret-inflation-rate', '0.03');

  await clickRetirementCalculate(page);

  await expect(page.getByText(/Monte Carlo Fan Chart/i)).toBeVisible({ timeout: 90000 });
  await expect(page.getByText(/Historical SWR\/PWR by Start Year/i)).toBeVisible({
    timeout: 90000,
  });
});

test('Retirement tab compares static spending with the selected guardrail', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await page.fill('#ret-monthly-spend', '4000');
  await page.selectOption('#ret-guardrail', 'rpr-80');
  await clickRetirementCalculate(page);

  const panel = page.getByTestId('guardrail-comparison');
  await expect(panel).toBeVisible({ timeout: 120000 });
  await expect(panel).toContainText(/Static vs Guardrail/i);
  for (const column of ['static', 'guardrail']) {
    await expect(page.getByTestId(`cmp-success-${column}`)).toHaveText(/^\d+(\.\d+)?%$/);
    await expect(page.getByTestId(`cmp-median-${column}`)).toHaveText(/^\$[\d,]+(\.\d{2})?$/);
    await expect(page.getByTestId(`cmp-p10-${column}`)).toHaveText(/^\$[\d,]+(\.\d{2})?$/);
  }
  await expect(panel).not.toContainText('NaN');
});

test('No comparison is shown when the guardrail is None', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await clickRetirementCalculate(page);
  await expect(page.getByText('Safe Withdrawal Rate (SWR)')).toBeVisible({ timeout: 120000 });
  await expect(page.getByTestId('guardrail-comparison')).toHaveCount(0);
});

test('withdrawal table shows one year per account, net of Social Security', async ({ page }) => {
  // Worked by hand: 4,000 - 2,500 already being paid = 1,500 x 12 = $18,000 from taxable.
  // Aged 86 this year, so an RMD is still due: 500,000 / 15.2 = $32,895. Total $50,895.
  await page.fill('#acct-Taxable', '1000000');
  await page.locator('[id="acct-Traditional IRA / 401k"]').fill('500000');
  await page.locator('[id="acct-Roth IRA"]').fill('0');
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await page.fill('#ret-monthly-spend', '4000');
  await page.fill('#ret-birth-year', String(new Date().getFullYear() - 86));
  await page.fill('#ret-ss-monthly', '2500');
  await clickRetirementCalculate(page);
  const table = page.getByRole('table', { name: 'Yearly withdrawals' });
  await expect(table.locator('tbody tr')).toHaveText(
    [
      'Taxable$18,000——$18,000',
      'Traditional IRA / 401k—$32,895—$32,895',
      'Roth IRA———$0.00',
      'Yearly Total$18,000$32,895$0.00$50,895',
    ],
    { timeout: 90000 }
  );
});

test('a failed calculation can be retried', async ({ page }) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  const ids = ['acct-Taxable', 'acct-Traditional IRA / 401k', 'acct-Roth IRA'];
  for (const id of ids) await page.locator(`[id="${id}"]`).fill('0');
  await clickRetirementCalculate(page);
  await expect(page.locator('#panel-retirement [role="alert"]')).toBeVisible({ timeout: 60000 });
  await page.locator('#acct-Taxable').fill('100000');
  await clickRetirementCalculate(page);
  await expect(page.getByTestId('metric-swr')).toHaveText(/^\d+(\.\d+)?%$/, { timeout: 90000 });
  await expect(page.locator('#panel-retirement [role="alert"]')).toHaveCount(0);
});

test('results are marked outdated when inputs change, and cleared by a new analysis', async ({
  page,
}) => {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await clickRetirementCalculate(page);
  await expect(page.getByTestId('metric-swr')).toBeVisible({ timeout: 90000 });
  const notice = page.getByText('Inputs changed since this projection');
  await expect(notice).toHaveCount(0);
  await page.fill('#ret-monthly-spend', '3000');
  await expect(notice).toBeVisible();
  await clickRetirementCalculate(page);
  await expect(notice).toHaveCount(0);
  await page.locator('#acct-Taxable').fill('300000');
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Recalculate' }).click();
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.getByRole('tab', { name: 'Retirement' }).click();
  await expect(page.getByTestId('metric-swr')).toHaveCount(0);
});

test('RMD table has no Roth IRA column and matches the IRS table', async ({ page }) => {
  // Made-up balances. Worked by hand from the IRS Uniform Lifetime Table
  // (26 CFR 1.401(a)(9)-9(c); Pub. 590-B, Table III):
  //   age 73: 500,000 / 26.5 = 18,867.92
  //   age 80: 500,000 / 20.2 = 24,752.48
  //   age 90: 500,000 / 12.2 = 40,983.61
  // A Roth IRA has no RMDs while its owner is alive, so it gets no column.
  await page.fill('#acct-Taxable', '100000');
  await page.locator('[id="acct-Traditional IRA / 401k"]').fill('500000');
  await page.locator('[id="acct-Roth IRA"]').fill('200000');
  await page.click('button:has-text("Run Analysis")');
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
  await page.click('button:has-text("Retirement")');
  await page.fill('#ret-birth-year', '1953');
  await clickRetirementCalculate(page);

  const table = page
    .locator('table')
    .filter({ has: page.getByRole('columnheader', { name: 'Distribution Period' }) });
  await expect(table.locator('thead th')).toHaveText(
    ['Age', 'Distribution Period', 'Traditional IRA / 401k RMD'],
    { timeout: 90000 }
  );
  const rows = table.locator('tbody tr');
  await expect(rows.nth(0).locator('td')).toHaveText(['73', '26.5', '$18,868']);
  await expect(rows.nth(7).locator('td')).toHaveText(['80', '20.2', '$24,752']);
  await expect(rows.nth(17).locator('td')).toHaveText(['90', '12.2', '$40,984']);
});

// TEMPORARY, reverted in the next commit: prints a phone screenshot of the RMD card to the CI log.
test.describe('temporary phone screenshot', () => {
  test.use({ deviceScaleFactor: 2 });
  test('RMD card on a phone', async ({ page }) => {
    await page.fill('#acct-Taxable', '100000');
    await page.locator('[id="acct-Traditional IRA / 401k"]').fill('500000');
    await page.locator('[id="acct-Roth IRA"]').fill('200000');
    await page.click('button:has-text("Run Analysis")');
    await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 60000 });
    await page.click('button:has-text("Retirement")');
    await page.fill('#ret-birth-year', '1953');
    await clickRetirementCalculate(page);
    const table = page
      .locator('table')
      .filter({ has: page.getByRole('columnheader', { name: 'Distribution Period' }) });
    await expect(table).toBeVisible({ timeout: 90000 });
    // Tall enough to hold the whole card; the wait lets the side panel finish sliding away.
    await page.setViewportSize({ width: 390, height: 1500 });
    await page.waitForTimeout(1500);
    const wrap = await table.locator('xpath=..').evaluate(el => [el.scrollWidth, el.clientWidth]);
    console.log(`WIDTHS ${wrap.join(' ')}`);
    const data = (await table.locator('xpath=../..').screenshot()).toString('base64');
    for (let i = 0; i * 4000 < data.length; i++) {
      console.log(`SHOT phone ${data.slice(i * 4000, (i + 1) * 4000)}`);
    }
  });
});
