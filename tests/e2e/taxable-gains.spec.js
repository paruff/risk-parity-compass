import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockPrices } from './helpers/mockPrices.js';

// Every fund has the same past prices, so the targets are equal shares of the portfolio. With $62,000
// in SPY and none in TLT, that is a sale of 50 SPY: cases 1 to 5 of
// docs/changes/74-purchase-lots/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: 620, TLT: 93, GLD: 400 };
const OLD = { bought: '2019-03-15', shares: 40, cost: 11200 };
const NEW = { bought: '2026-08-10', shares: 60, cost: 38400 };

async function open(page, plan = {}) {
  await page.clock.setFixedTime(new Date('2026-12-26T18:00:00Z'));
  const quotes = Object.entries(PRICES).map(([t, price]) => [t, { price, asOf: '2026-12-26' }]);
  await mockPrices(page, CLOSES, undefined, Object.fromEntries(quotes));
  await page.addInitScript(
    state => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rpcompass_state', JSON.stringify(state));
    },
    {
      tickers: ['SPY', 'TLT'],
      accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
      currentHoldings: { Taxable: { SPY: 100 } },
      prefs: { sharesNoticeSeen: true },
      lots: { SPY: [OLD, NEW] },
      ...plan,
    }
  );
  await page.goto('/risk-parity-compass/');
}
const openTab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
async function run(page) {
  // On a phone the button in the sidebar is off screen; the one in the bottom bar comes last.
  const button = page.locator('button', { hasText: '▶ Run Analysis' });
  await (page.viewportSize().width < 1024 ? button.last() : button.first()).click();
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
  await openTab(page, 'Trades');
}
const card = page => page.getByTestId('taxable-gains');
const rowOf = (page, name) => card(page).locator('tbody tr').filter({ hasText: name });
const trades = page => page.locator('#panel-trades table').first().locator('tbody tr');
// { SPY: { shares, gain } } for each sale in the trades table.
const sales = async page =>
  Object.fromEntries(
    await trades(page).evaluateAll(all =>
      all
        .map(r => [...r.children].map(c => c.innerText.trim()))
        .filter(([action]) => action === 'SELL')
        .map(c => [c[1], { shares: Number(c[3]), gain: c[5] }])
    )
  );
const dollars = n =>
  `${n < 0 ? '−' : '+'}$${Math.abs(n) >= 1000 ? Math.round(Math.abs(n)).toLocaleString('en-US') : Math.abs(n).toFixed(2)}`;

test.describe('Gains and losses of taxable sales', () => {
  test('shows them by the oldest shares, then by the highest cost', async ({ page }) => {
    await open(page);
    await run(page);
    expect(await sales(page)).toEqual({ SPY: { shares: 50, gain: '+$13,400' } });
    await expect(rowOf(page, 'SPY')).toContainText('+$13,600');
    await expect(rowOf(page, 'SPY')).toContainText('−$200.00');
    await expect(card(page)).toContainText('A loss may not count');
    await expect(trades(page).filter({ hasText: 'BUY' }).locator('[data-part="gain"]')).toHaveText(
      '–'
    );

    await card(page).getByLabel('Sell first').selectOption({ label: 'Highest-cost shares' });
    await expect(rowOf(page, 'SPY')).toContainText('−$1,000');
    expect((await sales(page)).SPY.gain).toBe('−$1,000');

    await page.reload();
    await run(page);
    await expect(card(page).getByLabel('Sell first')).toHaveValue('highest');
    expect((await sales(page)).SPY.gain).toBe('−$1,000');
  });

  test('works out two sales, and their total', async ({ page }) => {
    await open(page, {
      tickers: ['SPY', 'TLT', 'GLD'],
      currentHoldings: { Taxable: { SPY: 100, TLT: 600 } },
      lots: {
        SPY: [{ bought: '2019-03-15', shares: 100, cost: 28000 }],
        TLT: [{ bought: '2021-06-15', shares: 600, cost: 84000 }],
      },
    });
    await run(page);
    const sold = await sales(page);
    // Bought at $280 and $140 a share.
    const [spy, tlt] = [sold.SPY.shares * (620 - 280), sold.TLT.shares * (93 - 140)];
    expect(spy).toBeGreaterThan(1000);
    expect(tlt).toBeLessThan(-1000);
    expect(sold.SPY.gain).toBe(dollars(spy));
    expect(sold.TLT.gain).toBe(dollars(tlt));
    await expect(rowOf(page, 'Total')).toContainText(dollars(spy + tlt));
  });

  test('says what is missing, and where to add it', async ({ page }) => {
    await open(page, { lots: { SPY: [OLD] } });
    await run(page);
    await expect(card(page)).toContainText(
      'For 40 of 50 shares. The other 10 have no recorded cost.'
    );
    // Lots changed after the analysis count at once.
    await openTab(page, 'Current Holdings');
    const section = page.getByTestId('purchase-lots');
    await section.locator('summary').click();
    await expect(section).toContainText('Used to estimate gains on the Trades tab.');
    await section.getByRole('button', { name: /^Delete the 40 SPY/ }).click();
    await openTab(page, 'Trades');
    await expect(card(page)).toContainText('Unknown: no lots recorded');
    await expect(card(page)).toContainText('Current Holdings');
    expect((await sales(page)).SPY.gain).toBe('Unknown');
  });

  test('gives no figure when lots have too many shares, or may not be mine', async ({ page }) => {
    await open(page, { lots: { SPY: [OLD, { ...NEW, shares: 80 }] } });
    await run(page);
    await expect(card(page)).toContainText('your lots have 20 more shares than you hold');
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
    await expect(card(page)).toContainText('choose whether to keep your lots');
  });

  test('keeps to the shares the analysis used when they are edited later', async ({ page }) => {
    await open(page);
    await run(page);
    await openTab(page, 'Current Holdings');
    await page.locator('[id="holding-Taxable-SPY"]').fill('80');
    await openTab(page, 'Trades');
    expect(await sales(page)).toEqual({ SPY: { shares: 50, gain: '+$13,400' } });
  });

  test('changes no trade, and shows no card without a taxable sale', async ({ page }) => {
    await open(page, { currentHoldings: { 'Roth IRA': { SPY: 100 } } });
    await run(page);
    await expect(card(page)).toHaveCount(0);
    const roth = await trades(page).evaluateAll(all =>
      all.map(r => [0, 1, 3, 4, 5].map(i => r.children[i].innerText.trim()))
    );
    expect(roth.sort()).toEqual([
      ['BUY', 'TLT', '333.33', '$31,000', '–'],
      ['SELL', 'SPY', '50.00', '$31,000', '–'],
    ]);
  });

  test('has no accessibility violations', async ({ page }) => {
    await open(page, { lots: { SPY: [OLD] } });
    await run(page);
    const table = card(page).getByRole('table', {
      name: 'Gains and losses in your taxable account',
    });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Sale',
      'Long-term',
      'Short-term',
      'Overall',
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
        tickers: ['SPY', 'TLT', 'GLD'],
        currentHoldings: { Taxable: { SPY: 10000, TLT: 60000 } },
        lots: {
          SPY: [
            { ...OLD, shares: 1000.1234, cost: 280000 },
            { ...NEW, shares: 1000, cost: 1900000 },
          ],
        },
      });
      await run(page);
      await expect(card(page)).toContainText('Unknown: no lots recorded');
      const problems = await card(page).evaluate(el => {
        const found = [];
        const edge = el.getBoundingClientRect();
        if (edge.right > window.innerWidth) found.push('off screen');
        for (const part of [el, ...el.querySelectorAll('*')]) {
          const { overflowX } = getComputedStyle(part);
          if (overflowX === 'auto' && part.scrollWidth > part.clientWidth) found.push('scrolls');
        }
        const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const headings = texts.currentNode.parentElement.closest('thead');
          if (headings?.getBoundingClientRect().height < 2) continue;
          if (texts.currentNode.parentElement.closest('select')) continue;
          for (const { 0: word, index } of texts.currentNode.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(texts.currentNode, index);
            range.setEnd(texts.currentNode, index + word.length);
            const boxes = [...range.getClientRects()];
            if (boxes.length > 1) found.push(`split: ${word}`);
            if (boxes.some(b => b.right > edge.right)) found.push(`outside: ${word}`);
          }
        }
        return found;
      });
      expect(problems).toEqual([]);
    });
  }
});
