import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { layoutProblems } from './helpers/layoutProblems.js';
import { mockPrices } from './helpers/mockPrices.js';

// Every fund has the same past prices, so the targets are equal shares of the portfolio. The app
// puts TLT in the Roth IRA first. With $62,000 of SPY in the taxable account and $100,000 of cash in
// the Roth IRA, the rest of the Roth IRA goes to SPY, and nothing taxable is sold.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: 620, VOO: 570, TLT: 93, GLD: 400 };
const OLD = { bought: '2019-03-15', shares: 40, cost: 11200 };
const AUGUST = { bought: '2026-08-10', shares: 60, cost: 38400 }; // $20 a share at a loss
const DECEMBER = { bought: '2026-12-10', shares: 10, cost: 6300 };
const RATES = { income: 0.22, longTerm: 0.15, separately: false };
const WITH_ROTH = { Taxable: { SPY: 100 }, 'Roth IRA': { CASH: 100000 } };

async function open(page, plan = {}) {
  await page.clock.setFixedTime(new Date('2026-12-27T18:00:00Z'));
  const quotes = Object.entries(PRICES).map(([t, price]) => [t, { price, asOf: '2026-12-26' }]);
  await mockPrices(page, CLOSES, undefined, Object.fromEntries(quotes));
  await page.addInitScript(
    state => {
      // Only once for each plan, so that a reload keeps what was changed.
      const text = JSON.stringify(state);
      if (sessionStorage.getItem(text)) return;
      sessionStorage.setItem(text, '1');
      localStorage.setItem('rpcompass_state', text);
    },
    {
      tickers: ['SPY', 'TLT'],
      accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
      currentHoldings: WITH_ROTH,
      prefs: { sharesNoticeSeen: true },
      lots: { SPY: [OLD, AUGUST] },
      ...plan,
    }
  );
  await page.goto('/risk-parity-compass/');
  await run(page);
}
async function run(page) {
  // On a phone the button in the sidebar is off screen; the one in the bottom bar comes last.
  const button = page.locator('button', { hasText: '▶ Run Analysis' });
  await (page.viewportSize().width < 1024 ? button.last() : button.first()).click();
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  await page.getByRole('tab', { name: /^Trades/ }).click();
}
const card = page => page.getByTestId('loss-candidates');
const gains = page => page.getByTestId('taxable-gains');
const rowOf = (page, name) => card(page).locator('tbody tr').filter({ hasText: name });
const amounts = row => row.locator('[data-part="amount"]').allInnerTexts();
// [{ action, ticker, account, shares }] from the trades table.
const trades = page =>
  page
    .locator('#panel-trades table')
    .first()
    .locator('tbody tr')
    .evaluateAll(all =>
      all.map(r => {
        const [action, ticker, account, shares] = [...r.children].map(c => c.innerText.trim());
        return { action, ticker, account, shares: Number(shares) };
      })
    );
const bought = async (page, ticker, account) =>
  (await trades(page)).find(t => t.action === 'BUY' && t.ticker === ticker && t.account === account)
    .shares;
const minus = n => `−$${n >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`;
const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

test.describe('Losses you could use', () => {
  test('warns about a purchase the app suggests in an IRA', async ({ page }) => {
    await open(page);
    const n = await bought(page, 'SPY', 'Roth IRA');
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(60);
    const row = rowOf(page, 'SPY, 60 shares');
    expect(await amounts(row)).toEqual(['−$1,200', minus(n * 20)]);
    await expect(row).toContainText(
      `The app suggests buying ${count(n)} SPY in your Roth IRA. The loss on ${count(n)} shares would be gone for good, unless you wait until Jan 27, 2027 to buy.`
    );
    await expect(gains(page)).toHaveCount(0); // nothing taxable is sold
  });

  test('checks a sale the app suggests, against its own purchase in an IRA', async ({ page }) => {
    // Three funds: some of the SPY is sold, while the Roth IRA buys SPY or VOO.
    await open(page, {
      tickers: ['SPY', 'VOO', 'TLT'],
      lots: { SPY: [{ bought: '2026-08-10', shares: 100, cost: 64000 }] },
    });
    const all = await trades(page);
    const sold = all.find(t => t.action === 'SELL' && t.account === 'Taxable').shares;
    const value = all
      .filter(t => t.action === 'BUY' && ['SPY', 'VOO'].includes(t.ticker))
      .reduce((total, t) => total + t.shares * PRICES[t.ticker], 0);
    expect(value).toBeGreaterThan(0);
    const loss = Math.min(sold, value / 620) * 20;
    await expect(gains(page)).toContainText(`At risk: ${minus(loss)} of the loss.`);
    await expect(gains(page)).toContainText('gone for good');
    await expect(gains(page)).toContainText("This app can't see every purchase");
    await expect(card(page)).toContainText('may be part of a sale suggested above');
  });

  test('says a similar fund may count', async ({ page }) => {
    await open(page, { tickers: ['VOO', 'TLT'], currentHoldings: WITH_ROTH });
    await expect(rowOf(page, 'SPY, 60 shares')).toContainText(
      'SPY and VOO both follow the S&P 500 index, so it may count as the same fund.'
    );
  });

  test('says a lot bought in the last 30 days would postpone a loss', async ({ page }) => {
    await open(page, {
      currentHoldings: { Taxable: { SPY: 110 } },
      lots: { SPY: [OLD, AUGUST, DECEMBER] },
    });
    const row = rowOf(page, 'SPY, 60 shares');
    expect(await amounts(row)).toEqual(['−$1,200', '−$200.00']);
    await expect(row).toContainText('would be postponed');
    await expect(row).toContainText('wait until Jan 10, 2027 to sell');
    expect(await amounts(rowOf(page, 'SPY, 10 shares'))).toEqual(['−$100.00', 'None found']);
    expect(await amounts(rowOf(page, 'Total'))).toEqual(['−$1,300', 'None found']);
  });

  test('shows when no trades are needed', async ({ page }) => {
    // $62,000 in each fund.
    await open(page, { currentHoldings: { Taxable: { SPY: 100 }, 'Roth IRA': { TLT: 666.6667 } } });
    await expect(page.getByText('No trades needed.')).toBeVisible();
    expect(await amounts(rowOf(page, 'SPY, 60 shares'))).toEqual(['−$1,200', 'None found']);
    await expect(card(page)).toContainText("This app can't see everything.");
  });

  test('shows no card without lots, and changes no trade', async ({ page }) => {
    await open(page);
    const before = await trades(page);
    await expect(card(page)).toBeVisible();
    await open(page, { lots: {} });
    await expect(card(page)).toHaveCount(0);
    expect(await trades(page)).toEqual(before);
  });

  test('says so when nothing is at a loss, or lots have too many shares', async ({ page }) => {
    await open(page, { lots: { SPY: [OLD] } });
    await expect(card(page)).toContainText('None of your lots is at a loss');
    await open(page, { lots: { SPY: [OLD, { ...AUGUST, shares: 80 }] } });
    await expect(card(page)).toContainText('SPY: your lots have 20 more shares than you hold.');
    await expect(card(page).getByRole('table')).toHaveCount(0);
  });

  test('keeps to the analysis when shares are edited, and only asks after an import', async ({
    page,
  }) => {
    await open(page);
    const before = await amounts(rowOf(page, 'SPY, 60 shares'));
    await page.getByRole('tab', { name: /^Current Holdings/ }).click();
    await page.locator('[id="holding-Taxable-SPY"]').fill('80');
    await page.getByRole('tab', { name: /^Trades/ }).click();
    expect(await amounts(rowOf(page, 'SPY, 60 shares'))).toEqual(before);

    await page.getByLabel('Import plan file').setInputFiles({
      name: 'plan.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          app: 'risk-parity-compass',
          schemaVersion: 2,
          state: { tickers: ['SPY', 'TLT'], currentHoldings: { Taxable: { SPY: 100 } } },
        })
      ),
    });
    await expect(card(page)).toContainText('Choose whether to keep your lots');
    await expect(card(page).getByRole('table')).toHaveCount(0);
  });

  test('shows the tax saved, and keeps the rates in the browser and in a plan file', async ({
    page,
  }) => {
    // 200 TLT at $140, now $93: a loss of $9,400. Rates of 22% and 15%.
    const plan = {
      currentHoldings: { Taxable: { TLT: 200 } },
      lots: { TLT: [{ bought: '2021-06-15', shares: 200, cost: 28000 }] },
    };
    await open(page, plan);
    const row = rowOf(page, 'TLT, 200 shares');
    await expect(card(page)).toContainText('Choose your rates');
    await expect(page.getByRole('alert')).toHaveCount(0); // an older plan opens with no notice
    expect(await amounts(row)).toEqual(['−$9,400', 'None found']);

    const income = card(page).getByLabel('Federal rate on income');
    const longTerm = card(page).getByLabel('Federal rate on long-term gains');
    await longTerm.selectOption('15%');
    expect(await amounts(row)).toEqual(['−$9,400', 'None found', '$1,410']);
    await income.selectOption('22%');
    expect(await amounts(row)).toEqual(['−$9,400', 'None found', '$1,410', '$660.00']);
    await expect(row).toContainText('$6,400 more would carry over');
    await card(page).getByLabel('Married, filing separately').check();
    const after = ['−$9,400', 'None found', '$1,410', '$330.00'];
    expect(await amounts(row)).toEqual(after);
    await expect(row).toContainText('$7,900 more would carry over');
    await expect(card(page)).toContainText('up to $1,500 of other income');

    await page.reload();
    await run(page);
    expect(await amounts(row)).toEqual(after);

    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export plan' }).click();
    const file = await (await saving).path();
    await longTerm.selectOption('0%');
    expect(await amounts(row)).toEqual(['−$9,400', 'None found', '$0.00', '$330.00']);
    await income.selectOption('Not set');
    expect(await amounts(row)).toEqual(['−$9,400', 'None found', '$0.00']);
    await page.getByLabel('Import plan file').setInputFiles(file);
    await expect(income).toHaveValue('0.22');
    expect(await amounts(row)).toEqual(after);
  });

  test('has no accessibility violations', async ({ page }) => {
    await open(page, { taxRates: RATES });
    const table = card(page).getByRole('table', { name: 'Losses you could use' });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Lot',
      'Loss',
      'At risk',
      'Saves against long-term gains',
      'Saves against income',
    ]);
    await expect(table.getByRole('rowheader')).toHaveCount(2);
    const { violations } = await new AxeBuilder({ page }).include('#panel-trades').analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
    [820, 1.3],
  ]) {
    test(`fits a screen ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, {
        prefs: { sharesNoticeSeen: true, fontScale },
        taxRates: RATES,
        tickers: ['SPY', 'VOO', 'TLT'],
        currentHoldings: { Taxable: { SPY: 10000 }, 'Roth IRA': { CASH: 10000000 } },
        lots: { SPY: [{ ...AUGUST, shares: 9000.1234, cost: 9500000 }] },
      });
      await expect(card(page)).toContainText('have no recorded date');
      await expect(gains(page)).toContainText('At risk');
      expect(await layoutProblems(card(page))).toEqual([]);
      expect(await layoutProblems(gains(page))).toEqual([]);
    });
  }
});
