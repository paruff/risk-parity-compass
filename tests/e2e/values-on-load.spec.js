import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { dailyDatesFor, mockPrices } from './helpers/mockPrices.js';

// Hand-computed: 100 SPY @ $600 = $60,000, 200 TLT @ $95 = $19,000, cash $1,000: $80,000.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VNQ: { price: 90 }, XYZ: null };
const TAXABLE = { SPY: 100, TLT: 200, CASH: 1000 };

async function open(page, { held = {}, tickers = ['SPY', 'TLT'], prices = {}, saved } = {}) {
  await mockPrices(page, CLOSES, undefined, { ...PRICES, ...prices });
  await page.addInitScript(
    ([state, quotes]) => {
      localStorage.setItem('rpcompass_state', JSON.stringify(state));
      if (quotes) localStorage.setItem('rpcompass_pricecache', JSON.stringify(quotes));
    },
    [{ tickers, currentHoldings: { Taxable: { ...TAXABLE, ...held } } }, saved]
  );
  await page.goto('/risk-parity-compass/');
}

const card = page => page.getByTestId('holdings-value');
const also = page => page.getByTestId('also-held-Taxable');

async function analyse(page) {
  await page.click('button:has-text("Run Analysis")');
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  await page.click('button:has-text("Current Holdings")');
}

const savedQuote = (ticker, price) => ({
  [`${ticker}|1y`]: {
    ticker,
    closes: CLOSES.map(c => (c * price) / CLOSES[CLOSES.length - 1]),
    dates: dailyDatesFor(CLOSES.length, '2026-10-01'),
    latestPrice: price,
    asOf: '2026-10-01',
    at: Date.UTC(2026, 9, 1),
  },
});

test.describe('Values on load', () => {
  test('shows value, weight and total before Run Analysis', async ({ page }) => {
    await open(page);
    await expect(card(page)).toContainText('$60,000 · 75.0%');
    await expect(card(page)).toContainText('$19,000 · 23.8%');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $80,000');
    await expect(page.getByText('≈ $60,000')).toBeVisible();
  });

  test('follows the share count as it is typed', async ({ page }) => {
    await open(page);
    await page.fill('#holding-Taxable-SPY', '110');
    await expect(card(page)).toContainText('$66,000');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $86,000');
  });

  test('says when a listed holding has no price', async ({ page }) => {
    await open(page, { held: { XYZ: 50 }, tickers: ['SPY', 'TLT', 'XYZ'] });
    await expect(card(page)).toContainText('No price for XYZ, so it is not included.');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $80,000');
  });

  test('values and counts a holding outside the ticker list', async ({ page }) => {
    await open(page, { held: { VNQ: 40 } });
    // 40 x $90 = $3,600 on top of $80,000
    await expect(also(page)).toContainText('≈ $3,600');
    await expect(also(page)).toContainText('Not in your target list. Add it to keep it.');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $83,600');
  });

  test('shows the note even when nothing held has a value', async ({ page }) => {
    await open(page, { held: { SPY: 0, TLT: 0, CASH: 0, XYZ: 50 }, tickers: ['SPY', 'XYZ'] });
    await expect(card(page)).toContainText('No price for XYZ, so it is not included.');
  });

  test('does not suggest trades or targets before Run Analysis', async ({ page }) => {
    await open(page);
    await expect(card(page)).toContainText('$80,000');
    await page.getByRole('button', { name: /Advanced/ }).click();
    await expect(page.getByLabel(/threshold/i).first()).toBeVisible();
    await expect(page.getByText(/trades if run now|No trades needed/)).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /^Trades/ })).toHaveText('Trades');
    await expect(page.getByText(/\d% target/)).toHaveCount(0);
  });

  test('says prices are loading instead of showing $0', async ({ page }) => {
    let release;
    const held = new Promise(resolve => (release = resolve));
    await open(page, { tickers: ['TLT'], held: { SPY: 0 } });
    await page.route('**/prices/TLT.json', async route => {
      await held;
      await route.fallback();
    });
    await page.reload();
    await expect(card(page)).toContainText('Loading prices…');
    await expect(card(page)).not.toContainText('$');
    release();
    await expect(card(page)).toContainText('$19,000');
  });

  test('uses the last saved price when a price file is missing', async ({ page }) => {
    await open(page, {
      held: { XYZ: 50 },
      tickers: ['SPY', 'TLT', 'XYZ'],
      saved: savedQuote('XYZ', 20),
    });
    // 50 x $20 = $1,000 on top of $80,000
    await expect(card(page)).toContainText('Total tracked (incl. cash): $81,000');
    await expect(card(page)).not.toContainText('No price for');
  });

  test('keeps counting a ticker removed after an analysis', async ({ page }) => {
    await open(page);
    await analyse(page);
    await page.locator('#tickers-input').fill('SPY');
    await page.locator('#tickers-input').press('Enter');
    await expect(also(page)).toContainText('≈ $19,000');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $80,000');
  });

  test('a typed override changes the value at once', async ({ page }) => {
    await open(page, { prices: { SPY: null }, saved: savedQuote('SPY', 600) });
    await analyse(page);
    await expect(card(page)).toContainText('$80,000');
    await page.getByLabel('Override price for SPY').fill('610');
    await expect(card(page)).toContainText('$61,000');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $81,000');
  });

  test('has no accessibility violations with values showing', async ({ page }) => {
    await open(page, { held: { XYZ: 50, VNQ: 40 }, tickers: ['SPY', 'TLT', 'XYZ'] });
    await expect(card(page)).toContainText('No price for XYZ');
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('Holdings outside the ticker list', () => {
  test('Run Analysis suggests selling them from the account that holds them', async ({ page }) => {
    await open(page, { held: { VNQ: 40 } });
    await analyse(page);
    await page.getByRole('tab', { name: /^Trades/ }).click();
    const row = page.locator('#panel-trades tr', { hasText: 'VNQ' });
    await expect(row).toContainText('SELL');
    await expect(row).toContainText('40.00');
    await expect(row).toContainText('Taxable');
  });

  test('one without a price does not stop the analysis or trade', async ({ page }) => {
    await open(page, { held: { XYZ: 50 } });
    await expect(also(page)).toContainText('No price, counted as $0');
    await analyse(page);
    await expect(also(page)).toContainText('No price, counted as $0');
    await page.getByRole('tab', { name: /^Trades/ }).click();
    await expect(page.locator('#panel-trades tr', { hasText: 'SPY' }).first()).toBeVisible();
    await expect(page.locator('#panel-trades tr', { hasText: 'XYZ' })).toHaveCount(0);
  });

  test('one without a price is not marked in the ticker list', async ({ page }) => {
    await open(page, { held: { XYZ: 50 } });
    await expect(also(page)).toContainText('No price');
    await expect(page.getByText('✗')).toHaveCount(0);
  });

  test('stay visible after loading a template that drops them', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Portfolios' }).click();
    await page.getByRole('button', { name: 'Load Permanent Portfolio' }).click();
    await expect(page.locator('#tickers-input')).not.toHaveValue('SPY, TLT');
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await expect(also(page)).toContainText('≈ $60,000');
  });

  test('a row stays while its box is emptied and retyped', async ({ page }) => {
    await open(page, { held: { VNQ: 40 } });
    await page.fill('#holding-Taxable-VNQ', '');
    await expect(page.locator('#holding-Taxable-VNQ')).toBeVisible();
    await page.fill('#holding-Taxable-VNQ', '10');
    await expect(card(page)).toContainText('Total tracked (incl. cash): $80,900');
  });
});

test.describe('Price date', () => {
  const line = page => page.getByTestId('data-timestamp');
  const OLD = '2026-10-28';
  const NEW = '2026-12-24';

  test('shows the date the prices were collected', async ({ page }) => {
    await open(page);
    await expect(line(page)).toHaveText('Prices collected Oct 28, 2026');
  });

  test('names the oldest price when dates differ', async ({ page }) => {
    await open(page, { prices: { TLT: { price: 95, asOf: NEW } } });
    await expect(line(page)).toHaveText('Prices collected Oct 28, 2026 or later (oldest: SPY)');
  });

  test('shortens the list when several share the oldest date', async ({ page }) => {
    await open(page, {
      tickers: ['SPY', 'TLT', 'GLD', 'EEM'],
      prices: { GLD: { price: 370, asOf: OLD }, EEM: { price: 50, asOf: NEW } },
    });
    await expect(line(page)).toHaveText(
      'Prices collected Oct 28, 2026 or later (oldest: SPY and 2 more)'
    );
  });

  test('labels the analysis time as such, and keeps the price date', async ({ page }) => {
    await open(page);
    await page.click('button:has-text("Run Analysis")');
    await expect(page.getByText(/^Analysis run at \d{1,2}:\d{2}/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Last prices|Price data as of/)).toHaveCount(0);
    await expect(line(page)).toHaveText('Prices collected Oct 28, 2026');
  });
});

test.describe('Price date in US Pacific time', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('does not slip to the day before', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('data-timestamp')).toHaveText('Prices collected Oct 28, 2026');
  });
});
