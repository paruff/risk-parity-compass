import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Worked by hand in docs/changes/69-derive-balances/spec.md:
// 100 SPY @ $600 + 200 TLT @ $95 + $1,000 cash = $80,000.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';
const TAXABLE = { SPY: 100, TLT: 200, CASH: 1000 };

async function open(page, { held = TAXABLE, accounts, tickers = ['SPY', 'TLT'], ...more } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-25T20:00:00-08:00'));
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers,
    currentHoldings: { Taxable: held },
    accounts: accounts ?? { Taxable: 50000, [TRAD]: 0, 'Roth IRA': 0 },
    prefs: { sharesNoticeSeen: true },
    ...more,
  });
}

// Dec 25 in the evening here is already Dec 26 in UTC.
test.use({ timezoneId: 'America/Los_Angeles' });

const total = page => page.getByTestId('total-value');
const warning = page => page.getByTestId('jump-warning');
const spy = page => page.locator('#holding-Taxable-SPY');
const priceBox = page => page.getByLabel('Price per share for XYZ in Taxable');

async function change(page, box, value) {
  await box.fill(value);
  await box.blur();
}
const paste = (page, text) =>
  page.getByPlaceholder(/Paste CSV/).evaluate((el, data) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', data);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);

test.describe('Jump warning', () => {
  test('names the change, and Undo works from the keyboard', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$80,000');
    await change(page, spy(page), '1000');
    await expect(warning(page)).toContainText(
      'Taxable went from $80,000 to $620,000 when SPY changed from 100 to 1,000 shares.'
    );
    await page.getByRole('button', { name: 'Undo' }).focus();
    await page.keyboard.press('Enter');
    await expect(total(page)).toHaveText('$80,000');
    await expect(spy(page)).toHaveValue('100');
    await expect(spy(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(warning(page)).toBeEmpty();
  });

  test('waits until I leave the box, and stays quiet up to 20%', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$80,000');
    await spy(page).fill('1000');
    await expect(total(page)).toHaveText('$620,000');
    await expect(warning(page)).toBeEmpty();
    await change(page, spy(page), '126');
    await expect(total(page)).toHaveText('$95,600');
    await expect(warning(page)).toBeEmpty();
  });

  test('stays quiet for a first entry', async ({ page }) => {
    await open(page, { held: { TLT: 200 } });
    await expect(total(page)).toHaveText('$19,000');
    await change(page, spy(page), '1000');
    await expect(total(page)).toHaveText('$619,000');
    await expect(warning(page)).toBeEmpty();
  });

  test('goes away when I put the old number back or dismiss it', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$80,000');
    await change(page, spy(page), '1000');
    await expect(warning(page)).toContainText('$620,000');
    await change(page, spy(page), '100');
    await expect(warning(page)).toBeEmpty();
    await change(page, spy(page), '1000');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(warning(page)).toBeEmpty();
    await expect(total(page)).toHaveText('$620,000');
  });

  test('emptying an account leaves $0, and Undo restores its typed balance too', async ({
    page,
  }) => {
    await open(page, { held: { SPY: 100 } });
    await expect(total(page)).toHaveText('$60,000');
    await change(page, spy(page), '');
    await expect(warning(page)).toContainText('Taxable went from $60,000 to $0.00');
    await expect(total(page)).toHaveText('$0.00');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(total(page)).toHaveText('$60,000');
    const typed = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rpcompass_state')).accounts.Taxable);
    await expect.poll(typed).toBe(50000);
  });

  test('shares tried and removed in one go leave the typed balance alone', async ({ page }) => {
    await open(page, { held: {} });
    await expect(total(page)).toHaveText('$50,000');
    await spy(page).fill('5');
    await expect(total(page)).toHaveText('$3,000');
    await change(page, spy(page), '');
    await expect(total(page)).toHaveText('$50,000');
  });

  test('emptying the only account does not bring example balances back', async ({ page }) => {
    await open(page, {
      held: { SPY: 100 },
      accounts: { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 },
    });
    await expect(total(page)).toHaveText('$60,000');
    await change(page, spy(page), '');
    await expect(total(page)).toHaveText('$0.00');
  });

  test('checks a paste once, after every row', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$80,000');
    // 40 x 600 + 580 x 95 + 1,000 = 80,100: each row is a big change, together they are not
    await paste(page, 'Taxable,SPY,40\nTaxable,TLT,580');
    await expect(total(page)).toHaveText('$80,100');
    await expect(warning(page)).toBeEmpty();
    await paste(page, 'Taxable,SPY,1000\nTaxable,TLT,200');
    await expect(warning(page)).toContainText(
      'Taxable went from $80,100 to $620,000 when you pasted holdings.'
    );
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(total(page)).toHaveText('$80,100');
  });

  test('a later small change survives Undo', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$80,000');
    await change(page, spy(page), '1000');
    await change(page, page.locator('#cash-Taxable'), '2000');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(total(page)).toHaveText('$81,000');
  });
});

test.describe('Typed prices', () => {
  const held = { ...TAXABLE, XYZ: 50 };
  const typed = { XYZ: { price: 20, enteredAt: '2026-12-25' } };

  test('value a holding with no price, and are kept', async ({ page }) => {
    await open(page, { held });
    await expect(page.getByText('No price, counted as $0')).toBeVisible();
    await priceBox(page).pressSequentially('0.5');
    await expect(priceBox(page)).toHaveValue('0.5');
    await expect(total(page)).toHaveText('$80,025');
    await priceBox(page).fill('20');
    await expect(total(page)).toHaveText('$81,000');
    await expect(page.getByText('Your price, entered Dec 25, 2026')).toBeVisible();
    await expect(page.getByText(/^Excludes/)).toHaveCount(0);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export plan' }).click(),
    ]);
    const plan = await readFile(await download.path(), 'utf8');
    expect(JSON.parse(plan).state.manualPrices).toEqual(typed);
    await priceBox(page).fill('');
    await expect(total(page)).toHaveText('$80,000');
    await page.setInputFiles('input[aria-label="Import plan file"]', {
      name: 'plan.json',
      mimeType: 'application/json',
      buffer: Buffer.from(plan),
    });
    await expect(total(page)).toHaveText('$81,000');
  });

  test('load from saved data, and give way to a real price', async ({ page }) => {
    await open(page, { held, manualPrices: typed });
    await expect(total(page)).toHaveText('$81,000');
    await mockPrices(page, CLOSES, undefined, { ...PRICES, XYZ: { price: 22 } });
    await page.reload();
    await expect(total(page)).toHaveText('$81,100');
    await expect(priceBox(page)).toHaveCount(0);
  });

  test('count in the trades, and changing one marks the analysis outdated', async ({ page }) => {
    await open(page, { held, manualPrices: typed });
    await expect(total(page)).toHaveText('$81,000');
    await page.click('button:has-text("Run Analysis")');
    await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Inputs changed since the last analysis')).toHaveCount(0);
    await page.getByRole('tab', { name: /^Trades/ }).click();
    const row = page.locator('#panel-trades table').first().locator('tr', { hasText: 'XYZ' });
    await expect(row).toContainText('SELL');
    await expect(row).toContainText('50.00');
    await expect(row).toContainText('$1,000');
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await priceBox(page).fill('30');
    await expect(total(page)).toHaveText('$81,500');
    await expect(page.getByText('Inputs changed since the last analysis')).toBeVisible();
  });

  test('do not give a listed ticker a target', async ({ page }) => {
    await open(page, { held, manualPrices: typed, tickers: ['SPY', 'TLT', 'XYZ'] });
    await expect(total(page)).toHaveText('$81,000');
    await page.click('button:has-text("Run Analysis")');
    await expect(page.locator('#panel-analysis')).toContainText(
      "XYZ has no price history, so it can't have a target. Remove it from your list to continue. Your shares stay, under Also held here."
    );
    await expect(total(page)).toHaveText('$81,000');
  });
});

test('no accessibility violations with a warning and a price box', async ({ page }) => {
  await open(page, { held: { ...TAXABLE, XYZ: 50 } });
  await expect(priceBox(page)).toBeVisible();
  await change(page, spy(page), '1000');
  await expect(warning(page)).toContainText('$620,000');
  for (const name of ['Undo', 'Dismiss']) {
    const size = await page.getByRole('button', { name }).boundingBox();
    expect(size.height).toBeGreaterThanOrEqual(44);
  }
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
