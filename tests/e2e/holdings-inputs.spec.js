import { test, expect } from '@playwright/test';
import { dailyDatesFor, mockPrices } from './helpers/mockPrices.js';

const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VTI: { price: 300 }, SPYY: null };

async function open(page, { state, saved, prices } = {}) {
  await mockPrices(page, CLOSES, undefined, { ...PRICES, ...prices });
  await page.goto('/risk-parity-compass/');
  await page.evaluate(
    ([s, q]) => {
      localStorage.setItem('rpcompass_state', JSON.stringify(s));
      if (q) localStorage.setItem('rpcompass_pricecache', JSON.stringify(q));
    },
    [{ tickers: ['SPY', 'TLT'], ...state }, saved]
  );
  await page.reload();
}

const card = page => page.getByTestId('holdings-value');

function paste(page, text) {
  return page.getByPlaceholder(/Paste CSV/).evaluate((el, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', value);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);
}

test('bulk paste reads 1,000 shares, keeps unlisted tickers and names skipped rows', async ({
  page,
}) => {
  await open(page);
  await paste(page, 'Taxable\tSPY\t1,000\nTaxable\tVTI\t200\nBrokerage\tTLT\t5');
  await expect(page.locator('#holding-Taxable-SPY')).toHaveValue('1000');
  await expect(page.locator('#holding-Taxable-VTI')).toHaveValue('200');
  // 1,000 x $600 + 200 x $300
  await expect(card(page)).toContainText('Total tracked (incl. cash): $660,000');
  const note = page.getByTestId('paste-result');
  await expect(note).toContainText('Added 2 rows.');
  await expect(note).toContainText('Brokerage TLT 5 (unknown account)');
});

test('an override marks the analysis outdated and ends when the price is back', async ({
  page,
}) => {
  const quote = {
    ticker: 'SPY',
    closes: CLOSES,
    dates: dailyDatesFor(CLOSES.length, '2026-10-01'),
    latestPrice: 600,
    asOf: '2026-10-01',
    at: Date.UTC(2026, 9, 1),
  };
  await open(page, {
    state: { currentHoldings: { Taxable: { SPY: 100 } } },
    saved: { 'SPY|1y': quote },
    prices: { SPY: null },
  });
  const run = () => page.getByRole('button', { name: /Run Analysis/ }).click();
  const outdated = page.getByText('Inputs changed since the last analysis');
  await run();
  const box = page.getByLabel('Override price for SPY');
  await box.fill('500');
  await expect(outdated).toBeVisible();
  await page.getByRole('button', { name: 'Recalculate' }).click();
  await expect(outdated).toHaveCount(0);
  await page.getByRole('tab', { name: 'Current Holdings' }).click();
  await expect(card(page)).toContainText('$50,000');

  await mockPrices(page, CLOSES, undefined, { ...PRICES, SPY: { price: 772 } });
  await run();
  await expect(box).toHaveCount(0);
  await expect(outdated).toHaveCount(0);
  await page.getByRole('tab', { name: 'Current Holdings' }).click();
  await expect(card(page)).toContainText('$77,200');
});

test('a failed analysis shows its error from any tab', async ({ page }) => {
  await open(page, { state: { tickers: ['SPYY', 'TLT'] } });
  await page.getByRole('button', { name: /Run Analysis/ }).click();
  await expect(page.getByText('Could not fetch data for SPYY')).toBeVisible();
  await expect(page.getByRole('button', { name: 'SPY', exact: true })).toBeVisible();
});

test('a focused box and list show the focus ring', async ({ page }) => {
  await open(page);
  await page.locator('#tickers-input').focus();
  for (const id of ['#cash-Taxable', '#pref-font-scale', '#tickers-input']) {
    await page.locator(id).focus();
    await expect(page.locator(id)).toHaveCSS('outline', 'rgb(147, 197, 253) solid 2px');
  }
});

test('arrow keys reach every tab, Learn included, and wrap around', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Portfolios' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /^Learn/ })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Current Holdings' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: /^Learn/ })).toBeFocused();
});
