import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Worked by hand in docs/changes/69-derive-balances/spec.md:
// 100 SPY @ $600 + 200 TLT @ $95 + $1,000 cash = $80,000.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';
const TAXABLE = { SPY: 100, TLT: 200, CASH: 1000 };
const EXAMPLE = { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 };

async function open(page, { held = TAXABLE, accounts, prefs = { sharesNoticeSeen: true } } = {}) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    currentHoldings: { Taxable: held },
    accounts,
    prefs,
  });
}

const total = page => page.getByTestId('total-value');
const account = (page, name) => page.getByTestId(`balance-${name}`);
const box = (page, name) => page.locator(`[id="acct-${name}"]`);
const notice = page => page.getByText('Account values now come from your shares.');

async function analyse(page) {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}

test.describe('Account balances', () => {
  test('come from shares where there are any, and from the typed figure elsewhere', async ({
    page,
  }) => {
    await open(page, { accounts: { Taxable: 50000, [TRAD]: 120000, 'Roth IRA': 0 } });
    await expect(account(page, 'Taxable')).toContainText('$80,000 from your shares');
    await expect(box(page, 'Taxable')).toHaveCount(0);
    await expect(account(page, TRAD)).toContainText('Typed balance');
    await expect(box(page, TRAD)).toHaveValue('120000');
    await expect(account(page, 'Roth IRA')).toContainText('Nothing entered');
    await expect(total(page)).toHaveText('$200,000');
    await page.reload();
    await expect(total(page)).toHaveText('$200,000');
  });

  test('example figures give way to shares, or to a balance I type', async ({ page }) => {
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.goto('/risk-parity-compass/');
    await expect(total(page)).toHaveText('$100,000');
    await expect(page.locator('aside').getByText('Example balance')).toHaveCount(3);

    await page.fill('#holding-Taxable-SPY', '100');
    await expect(total(page)).toHaveText('$60,000');
    await expect(box(page, TRAD)).toHaveValue('');
    await page.fill('#holding-Taxable-SPY', '');
    await expect(total(page)).toHaveText('$100,000');

    await box(page, TRAD).fill('120000');
    await expect(total(page)).toHaveText('$120,000');
    await expect(page.locator('aside').getByText('Example balance')).toHaveCount(0);
  });

  test('typing a balance beside shares does not bring example figures back', async ({ page }) => {
    await open(page, { accounts: EXAMPLE });
    await expect(total(page)).toHaveText('$80,000');
    await box(page, TRAD).fill('120000');
    await expect(total(page)).toHaveText('$200,000');
  });

  test('drive the trades', async ({ page }) => {
    // Both tickers share one price pattern, so risk parity is 50/50: $40,000 each.
    await open(page, { accounts: { Taxable: 50000, [TRAD]: 0, 'Roth IRA': 0 } });
    await analyse(page);
    await page.getByRole('tab', { name: /^Trades/ }).click();
    const row = ticker => page.locator('#panel-trades tr', { hasText: ticker });
    await expect(row('SPY')).toContainText('SELL');
    await expect(row('SPY')).toContainText('33.33');
    await expect(row('SPY')).toContainText('$20,000');
    await expect(row('TLT')).toContainText('BUY');
    await expect(row('TLT')).toContainText('221.05');
    await expect(row('TLT')).toContainText('$21,000');
    await expect(page.getByText('Cash after trades: $0.00')).toBeVisible();
  });

  test('a typed balance stops counting as an input once shares replace it', async ({ page }) => {
    await open(page, { accounts: { Taxable: 0, [TRAD]: 120000, 'Roth IRA': 0 } });
    await analyse(page);
    const outdated = page.getByText('Inputs changed since the last analysis');
    await expect(outdated).toHaveCount(0);
    await box(page, TRAD).fill('130000');
    await expect(outdated).toBeVisible();
  });

  test('say what they leave out, with the retirement results too', async ({ page }) => {
    await open(page, { held: { ...TAXABLE, XYZ: 50 } });
    const excludes = 'Excludes 1 holding with no price';
    await expect(account(page, 'Taxable')).toContainText(excludes);
    await expect(page.locator('header')).toContainText(excludes);
    await expect(total(page)).toHaveText('$80,000');
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    await expect(page.locator('#panel-retirement')).toContainText(excludes);
  });

  test('stop the analysis when nothing held has a price', async ({ page }) => {
    await open(page, { held: { XYZ: 50 }, accounts: EXAMPLE });
    await page.click('button:has-text("Run Analysis")');
    await expect(page.locator('#panel-analysis')).toContainText('worth $0');
    await expect(page.getByText('No trades needed')).toHaveCount(0);
  });

  test('never show a partial total while prices load', async ({ page }) => {
    let release;
    const waiting = new Promise(resolve => (release = resolve));
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.route('**/prices/TLT.json', async route => {
      await waiting;
      await route.fallback();
    });
    await openWithState(page, {
      tickers: ['SPY', 'TLT'],
      currentHoldings: { Taxable: TAXABLE },
      prefs: { sharesNoticeSeen: true },
    });
    await expect(total(page)).toHaveText('Loading prices…');
    await expect(account(page, 'Taxable')).toContainText('Loading prices…');
    await expect(account(page, 'Taxable')).not.toContainText('$');
    release();
    await expect(total(page)).toHaveText('$80,000');
  });

  test('retirement works from a typed balance alone', async ({ page }) => {
    await open(page, { held: {}, accounts: { Taxable: 0, [TRAD]: 265000, 'Roth IRA': 0 } });
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.fill('#ret-birth-year', '1955');
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    // $265,000 / 26.5 at age 73
    const row = page.locator('#panel-retirement tr', {
      has: page.locator('td:first-child', { hasText: /^73$/ }),
    });
    await expect(row).toContainText('$10,000', { timeout: 30000 });
  });

  test('have no accessibility violations', async ({ page }) => {
    await open(page, {
      held: { ...TAXABLE, XYZ: 50 },
      accounts: { Taxable: 50000, [TRAD]: 120000, 'Roth IRA': 0 },
      prefs: {},
    });
    await expect(notice(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('Plans from before this change', () => {
  test('explain the new values once', async ({ page }) => {
    await open(page, { accounts: { Taxable: 50000, [TRAD]: 0, 'Roth IRA': 0 }, prefs: {} });
    await expect(notice(page)).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem('rpcompass_state')).prefs.sharesNoticeSeen
        )
      )
      .toBe(true);
  });

  test('need no notice when the figures agree, or for a new visitor', async ({ page }) => {
    await open(page, { accounts: { Taxable: 80000, [TRAD]: 0, 'Roth IRA': 0 }, prefs: {} });
    await expect(total(page)).toHaveText('$80,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('a new visitor who enters shares sees no notice', async ({ page }) => {
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.goto('/risk-parity-compass/');
    await page.fill('#holding-Taxable-SPY', '100');
    await expect(total(page)).toHaveText('$60,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('import with both shares and balances', async ({ page }) => {
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.goto('/risk-parity-compass/');
    await page.setInputFiles('input[aria-label="Import plan file"]', {
      name: 'plan.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          app: 'risk-parity-compass',
          schemaVersion: 2,
          state: {
            tickers: ['SPY', 'TLT'],
            accounts: { Taxable: 50000, [TRAD]: 120000, 'Roth IRA': 0 },
            currentHoldings: { Taxable: TAXABLE },
          },
        })
      ),
    });
    await expect(page.getByText('Plan imported.')).toBeVisible();
    await expect(total(page)).toHaveText('$200,000');
  });
});
