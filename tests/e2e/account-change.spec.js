import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Case numbers and figures are from docs/changes/72-account-before-after/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VNQ: { price: 90 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';
const HELD = { SPY: 100, TLT: 200, VNQ: 100, CASH: 1000 };

async function openTrades(page, { taxable = HELD, roth = {}, typed = {}, prefs = {} } = {}) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0, ...typed },
    currentHoldings: { Taxable: taxable, 'Roth IRA': roth },
    prefs: { sharesNoticeSeen: true, ...prefs },
  });
  // On a phone the button in the sidebar is off screen; the one in the bottom bar comes last.
  const button = page.locator('button', { hasText: '▶ Run Analysis' });
  await (page.viewportSize().width < 1024 ? button.last() : button.first()).click();
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  await page.getByRole('tab', { name: /^Trades/ }).click();
}
const cards = page => page.getByTestId('account-change');
const card = (page, account) =>
  cards(page).filter({ has: page.getByRole('table', { name: account }) });
const rows = c => c.locator('tbody tr');

test.describe('Each account before and after the trades', () => {
  test('shows every holding and cash, and agrees with the trade list', async ({ page }) => {
    await openTrades(page);
    await expect(cards(page)).toHaveCount(1);
    const taxable = card(page, 'Taxable');
    await expect(taxable).toContainText(/Taxable\s*\$89,000/);
    await expect(rows(taxable)).toHaveText([
      /^SPY\s*Sell 25\.83\s*100\.00 sh\s*\$60,000 · 67\.4%\s*74\.17 sh\s*\$44,500 · 50\.0%$/,
      /^TLT\s*Buy 268\.42\s*200\.00 sh\s*\$19,000 · 21\.3%\s*468\.42 sh\s*\$44,500 · 50\.0%$/,
      /^VNQ\s*Sell 100\.00\s*100\.00 sh\s*\$9,000 · 10\.1%\s*0\.00 sh\s*\$0\.00 · 0\.0%$/,
      /^Cash\s*\$1,000 · 1\.1%\s*\$0\.00 · 0\.0%$/,
    ]);
    const listed = page.locator('#panel-trades table').first().locator('tbody tr');
    await expect(listed).toHaveCount(3);
    for (const trade of await listed.all()) {
      const [action, ticker, , shares] = await trade.locator('td').allInnerTexts();
      await expect(rows(taxable).filter({ hasText: ticker })).toContainText(
        new RegExp(`${action} ${shares}`, 'i')
      );
    }
  });

  test('explains the percentages, and what is left out', async ({ page }) => {
    await openTrades(page);
    const panel = page.locator('#panel-trades');
    await expect(panel).toContainText('Percentages are of your whole portfolio.');
    await expect(panel).toContainText("A single account won't match your targets");
    await expect(panel).toContainText('Trading costs and taxes are not included.');
  });

  test('turns a typed balance into the funds bought', async ({ page }) => {
    await openTrades(page, { typed: { [TRAD]: 120000 } });
    const traditional = card(page, TRAD);
    await expect(rows(traditional)).toHaveText([
      /^TLT\s*Buy 1100\.00\s*0\.00 sh\s*\$0\.00 · 0\.0%\s*1100\.00 sh\s*\$104,500 · 87\.1%$/,
      /^SPY\s*Buy 25\.83\s*0\.00 sh\s*\$0\.00 · 0\.0%\s*25\.83 sh\s*\$15,500 · 12\.9%$/,
      /^Typed balance\s*\$120,000 · 100\.0%\s*\$0\.00 · 0\.0%$/,
    ]);
    const note = 'This assumes the whole balance is available to invest.';
    await expect(traditional).toContainText(note);
    await expect(card(page, 'Taxable')).not.toContainText(note);
    await expect(rows(card(page, 'Taxable')).first()).toContainText('$89,000 · 100.0%');
  });

  test('names the example balances for a new visitor', async ({ page }) => {
    const typed = { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 };
    await openTrades(page, { taxable: {}, typed });
    await expect(cards(page)).toHaveCount(3);
    for (const c of await cards(page).all()) {
      await expect(rows(c).last()).toContainText('Example balance');
      await expect(c).toContainText('This assumes the whole balance is available to invest.');
    }
  });

  test('includes an account with no trades', async ({ page }) => {
    await openTrades(page, { taxable: { SPY: 100 }, roth: { TLT: 200 } });
    const roth = card(page, 'Roth IRA');
    await expect(roth).toContainText('No trades in this account');
    await expect(rows(roth)).toHaveText([
      /^TLT\s*No trade\s*200\.00 sh\s*\$19,000 · 100\.0%\s*200\.00 sh\s*\$19,000 · 100\.0%$/,
    ]);
    await expect(card(page, 'Taxable')).not.toContainText('No trades in this account');
  });

  test('lists a holding with no price, unchanged', async ({ page }) => {
    await openTrades(page, { taxable: { ...HELD, XYZ: 5 } });
    await expect(rows(card(page, 'Taxable')).nth(3)).toHaveText(
      /^XYZ\s*No trade\s*5\.00 sh\s*No price\s*5\.00 sh\s*No price$/
    );
    await expect(rows(card(page, 'Taxable')).nth(4)).toContainText('Cash');
  });

  test('keeps the figures of the analysis when cash is edited after it', async ({ page }) => {
    await openTrades(page);
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await page.locator('[id="cash-Taxable"]').fill('5000');
    await page.getByRole('tab', { name: /^Trades/ }).click();
    await expect(page.getByText('Inputs changed since the last analysis.')).toBeVisible();
    await expect(rows(card(page, 'Taxable')).last()).toHaveText(
      /^Cash\s*\$1,000 · 1\.1%\s*\$0\.00 · 0\.0%$/
    );
  });

  test('shows no cards when no trades are needed', async ({ page }) => {
    await openTrades(page, { taxable: { SPY: 50, TLT: 315.79 } });
    await expect(page.locator('#panel-trades')).toContainText('No trades needed');
    await expect(cards(page)).toHaveCount(0);
  });

  test('reads as a table, with no accessibility violations', async ({ page }) => {
    await openTrades(page);
    const table = page.getByRole('table', { name: 'Taxable', exact: true });
    await expect(table.getByRole('columnheader')).toHaveText(['Holding', 'Before', 'After']);
    await expect(table.getByRole('rowheader')).toHaveText([/^SPY/, /^TLT/, /^VNQ/, /^Cash/]);
    const { violations } = await new AxeBuilder({ page }).include('#panel-trades').analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale, balance] of [
    [360, 1, 120000],
    [390, 1.3, 120000],
    [390, 1.3, 1234567],
  ]) {
    test(`fits $${balance} on a phone ${width}px wide at ${fontScale * 100}% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await openTrades(page, { typed: { [TRAD]: balance }, prefs: { fontScale } });
      await expect(cards(page)).toHaveCount(2);
      const table = page.getByRole('table', { name: TRAD });
      await expect(table.getByRole('columnheader')).toHaveText(['Holding', 'Before', 'After']);
      await expect(table.getByRole('rowheader')).toHaveCount(3);
      const [first, second] = await cards(page).evaluateAll(all =>
        all.map(el => {
          const { left, right, top, bottom } = el.getBoundingClientRect();
          // Text that is wider than its cell would run into the next column.
          const spills = [...el.querySelectorAll('th, td')].filter(cell => {
            const range = document.createRange();
            range.selectNodeContents(cell);
            const text = range.getBoundingClientRect();
            const box = cell.getBoundingClientRect();
            if (box.width < 2) return false; // the Holding heading, only for screen readers here
            return text.right > box.right + 0.5 || text.left < box.left - 0.5;
          });
          // A figure split over two lines reads as a different amount.
          const broken = [];
          const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          while (texts.nextNode()) {
            for (const { 0: word, index } of texts.currentNode.data.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(texts.currentNode, index);
              range.setEnd(texts.currentNode, index + word.length);
              if (range.getClientRects().length > 1) broken.push(word);
            }
          }
          return {
            left,
            broken,
            top,
            bottom,
            offScreen: left < 0 || right > window.innerWidth,
            scrolls: el.scrollWidth > el.clientWidth,
            spills: spills.map(cell => cell.innerText),
          };
        })
      );
      for (const c of [first, second]) {
        expect(c).toMatchObject({ offScreen: false, scrolls: false, spills: [], broken: [] });
      }
      expect(second.left).toBeCloseTo(first.left, 0);
      expect(second.top).toBeGreaterThanOrEqual(first.bottom);
    });
  }
});
