import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Worked by hand in docs/changes/69-derive-balances/spec.md:
// 100 SPY @ $600 + 200 TLT @ $95 + $1,000 cash = $80,000.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VNQ: { price: 90 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';
const TAXABLE = { SPY: 100, TLT: 200, CASH: 1000 };
const EXAMPLE = { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 };

async function open(
  page,
  { held = TAXABLE, other = {}, accounts, prefs = { sharesNoticeSeen: true } } = {}
) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    currentHoldings: { Taxable: held, ...other },
    accounts,
    prefs,
  });
}

const total = page => page.getByTestId('total-value');
const account = (page, name) => page.getByTestId(`balance-${name}`);
const box = (page, name) => page.locator(`[id="acct-${name}"]`);
const notice = page => page.getByText('Account values now come from your shares.');

const age73 = page =>
  page.locator('#panel-retirement tr', {
    has: page.locator('td:first-child', { hasText: /^73$/ }),
  });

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
    const row = ticker =>
      page.locator('#panel-trades table').first().locator('tr', { hasText: ticker });
    await expect(row('SPY')).toContainText('SELL');
    await expect(row('SPY')).toContainText('33.33');
    await expect(row('SPY')).toContainText('$20,000');
    await expect(row('TLT')).toContainText('BUY');
    await expect(row('TLT')).toContainText('221.05');
    await expect(row('TLT')).toContainText('$21,000');
    await expect(page.getByTestId('account-change').locator('tr', { hasText: 'Cash' })).toHaveText(
      /^Cash\s*\$1,000 · 1\.3%\s*\$0\.00 · 0\.0%$/
    );
  });

  test('only a typed balance in use counts as an input', async ({ page }) => {
    await open(page, { accounts: EXAMPLE });
    await analyse(page);
    const outdated = page.getByText('Inputs changed since the last analysis');
    await box(page, TRAD).fill('0'); // the example figures were not in use beside shares
    await expect(outdated).toHaveCount(0);
    await box(page, TRAD).fill('130000');
    await expect(outdated).toBeVisible();
  });

  test('entering shares and clearing them again is not a change', async ({ page }) => {
    await open(page, { accounts: { Taxable: 0, [TRAD]: 120000, 'Roth IRA': 0 } });
    await analyse(page);
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    const outdated = page.getByText('Inputs changed since the last analysis');
    await page.locator(`[id="holding-${TRAD}-SPY"]`).fill('5');
    await expect(outdated).toBeVisible();
    await page.locator(`[id="holding-${TRAD}-SPY"]`).fill('');
    await expect(outdated).toHaveCount(0);
  });

  test('a typed balance can be edited from its first digit', async ({ page }) => {
    await open(page, { held: {}, accounts: { Taxable: 100000, [TRAD]: 0, 'Roth IRA': 0 } });
    await box(page, 'Taxable').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Delete');
    await page.keyboard.type('2');
    await expect(box(page, 'Taxable')).toHaveValue('200000');
    await expect(total(page)).toHaveText('$200,000');
  });

  test('drive the trade preview', async ({ page }) => {
    // 95 SPY and 600 TLT are $57,000 each: already 50/50, whatever was typed.
    await open(page, {
      held: { SPY: 95, TLT: 600 },
      accounts: { Taxable: 50000, [TRAD]: 0, 'Roth IRA': 0 },
    });
    await analyse(page);
    await page.getByRole('button', { name: /Advanced/ }).click();
    await expect(page.getByText('No trades needed at current drift')).toBeVisible();
  });

  test('drive retirement and the template comparison', async ({ page }) => {
    // 400 x $600 + $25,000 = $265,000. $100 a month is 0.45% a year of that, which every window
    // since 1928 survives; from the typed $1 none would.
    await open(page, {
      held: {},
      other: { [TRAD]: { SPY: 400, CASH: 25000 } },
      accounts: { Taxable: 0, [TRAD]: 1, 'Roth IRA': 0 },
    });
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.fill('#ret-birth-year', '1955');
    await page.fill('#ret-monthly-spend', '100');
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    await expect(page.getByTestId('metric-success')).toHaveText('100.0%', { timeout: 30000 });
    await expect(age73(page)).toContainText('$10,000'); // 265,000 / 26.5
    await page.getByRole('tab', { name: 'Portfolios' }).click();
    await page.getByRole('button', { name: 'Load Permanent Portfolio' }).waitFor();
    await page.locator('#template-select').selectOption('golden-butterfly');
    await expect(page.getByTestId('metric-successRate-golden-butterfly')).toHaveText('100.0%', {
      timeout: 30000,
    });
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

  test('no tab works from a partial total after an analysis', async ({ page }) => {
    let release;
    const waiting = new Promise(resolve => (release = resolve));
    await page.addInitScript(
      scenario => localStorage.setItem('rpcompass_scenarios', JSON.stringify([scenario])),
      {
        name: 'With VNQ',
        timestamp: 1,
        tickers: ['SPY', 'TLT'],
        currentHoldings: { Taxable: TAXABLE, [TRAD]: { VNQ: 1000 } },
      }
    );
    await open(page, { accounts: { Taxable: 0, [TRAD]: 120000, 'Roth IRA': 0 } });
    await page.route('**/prices/VNQ.json', async route => {
      await waiting;
      await route.fallback();
    });
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    const calculate = page.getByRole('button', { name: '▶ Calculate' });
    await calculate.click();
    await expect(page.getByTestId('metric-success')).toBeVisible({ timeout: 30000 });

    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(calculate).toBeDisabled();
    await expect(page.locator('#panel-retirement')).toContainText('Loading prices…');
    await expect(page.locator('#panel-retirement table')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Risk Parity Targets' }).click();
    // The "My target" card stays: it holds weights, and no total.
    await expect(page.locator('#panel-analysis > :not([data-testid="my-target"])')).toHaveText(
      'Loading prices…'
    );
    await expect(page.getByTestId('my-target')).not.toContainText('$');
    release();
    // 80,000 + 1,000 x 90 = 170,000, half of it in each ticker
    await expect(
      page.locator('#panel-analysis tr', { hasText: 'SPY' }).filter({ hasText: '$85,000' })
    ).toBeVisible();
  });

  test('say so when there is nothing to project', async ({ page }) => {
    await open(page, { accounts: EXAMPLE, held: { SPY: 100 } });
    await analyse(page);
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await box(page, TRAD).fill('0');
    await page.fill('#holding-Taxable-SPY', '');
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    await expect(page.locator('#panel-retirement [role="alert"]')).toContainText(
      'Your accounts are worth $0'
    );
  });

  test('retirement works from a typed balance alone', async ({ page }) => {
    await open(page, { held: {}, accounts: { Taxable: 0, [TRAD]: 265000, 'Roth IRA': 0 } });
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.fill('#ret-birth-year', '1955');
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    // $265,000 / 26.5 at age 73
    await expect(age73(page)).toContainText('$10,000', { timeout: 30000 });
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

  test('someone returning without shares sees no notice after entering some', async ({ page }) => {
    await open(page, {
      held: {},
      accounts: { Taxable: 0, [TRAD]: 120000, 'Roth IRA': 0 },
      prefs: {},
    });
    await page.fill('#holding-Taxable-SPY', '100');
    await expect(total(page)).toHaveText('$180,000');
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
    await expect(notice(page)).toBeVisible();
  });
});
