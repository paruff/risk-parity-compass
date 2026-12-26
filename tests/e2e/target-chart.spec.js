import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Case numbers and figures are from docs/changes/71-target-chart/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = { SPY: { price: 600 }, TLT: { price: 95 }, VNQ: { price: 90 }, XYZ: null };
const TRAD = 'Traditional IRA / 401k';
const HELD = { SPY: 100, TLT: 200, VNQ: 100, CASH: 1000 };

async function analyse(page, { held = HELD, traditional = 0, ...more } = {}) {
  await mockPrices(page, CLOSES, undefined, PRICES);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    accounts: { Taxable: 0, [TRAD]: traditional, 'Roth IRA': 0 },
    currentHoldings: { Taxable: held },
    prefs: { sharesNoticeSeen: true },
    ...more,
  });
  await run(page);
}
async function run(page) {
  // On a phone the button in the sidebar is off screen; the one in the bottom bar comes last.
  const button = page.locator('button', { hasText: '▶ Run Analysis' });
  await (page.viewportSize().width < 1024 ? button.last() : button.first()).click();
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}
const chart = page => page.getByTestId('target-chart');
const rows = page => chart(page).getByRole('listitem');
const examples = (page, prefs) =>
  analyse(page, {
    prefs: { sharesNoticeSeen: true, ...prefs },
    held: {},
    accounts: { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 },
  });

test.describe('Target chart', () => {
  test('shows every holding, furthest from target first', async ({ page }) => {
    await analyse(page);
    await expect(rows(page)).toHaveText([
      /^TLT\s*21\.3%\s*target 50\.0%\s*28\.7 points under\s*⚠$/,
      /^SPY\s*67\.4%\s*target 50\.0%\s*17\.4 points over\s*⚠$/,
      /^VNQ\s*10\.1%\s*target 0\.0%\s*10\.1 points over\s*⚠$/,
      /^CASH\s*1\.1%\s*target 0\.0%\s*1\.1 points over$/,
    ]);
    await expect(page.getByTestId('chart-scale')).toHaveText(/^0%\s*70%$/);
    await expect(chart(page)).toContainText('past your 5.0% trade trigger');
  });

  test('draws every bar and target line on one scale', async ({ page }) => {
    await analyse(page);
    await page.waitForTimeout(800); // bars grow for 0.6 s
    const drawn = await rows(page).evaluateAll(items =>
      items.map(item => {
        const track = item.querySelector('[data-part="track"]').getBoundingClientRect();
        const bar = item.querySelector('[data-part="bar"]').getBoundingClientRect();
        const line = item.querySelector('[data-part="target"]').getBoundingClientRect();
        return {
          start: ((bar.left - track.left) / track.width) * 100,
          bar: (bar.width / track.width) * 100,
          line: ((line.left + line.width / 2 - track.left) / track.width) * 100,
        };
      })
    );
    // TLT, SPY, VNQ, CASH, as a share of the width when it ends at 70%
    const expected = [
      [30.5, 71.4],
      [96.3, 71.4],
      [14.4, 0],
      [1.6, 0],
    ];
    expect(drawn).toHaveLength(4);
    drawn.forEach((d, i) => {
      expect(Math.abs(d.start)).toBeLessThan(0.5);
      expect(Math.abs(d.bar - expected[i][0])).toBeLessThan(0.5);
      expect(Math.abs(d.line - expected[i][1])).toBeLessThan(0.5);
    });
  });

  test('keeps the target line inside the chart when it is at either end', async ({ page }) => {
    // 19 SPY x 600 = 120 TLT x 95 = 11,400, so the scale ends at 50%, where both targets are.
    await analyse(page, { held: { SPY: 19, TLT: 120 } });
    await expect(rows(page)).toHaveText([/50\.0%\s*On target$/, /50\.0%\s*On target$/]);
    await expect(page.getByTestId('chart-scale')).toHaveText(/^0%\s*50%$/);
    const outside = () =>
      rows(page).evaluateAll(items =>
        items.map(item => {
          const track = item.querySelector('[data-part="track"]').getBoundingClientRect();
          const line = item.querySelector('[data-part="target"]').getBoundingClientRect();
          return line.left < track.left - 0.1 || line.right > track.right + 0.1;
        })
      );
    expect(await outside()).toEqual([false, false]);
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await page.locator('[id="cash-Taxable"]').fill('1000');
    await page.getByRole('tab', { name: 'Risk Parity Targets' }).click();
    await expect(rows(page).filter({ hasText: 'CASH' })).toContainText('target 0.0%');
    expect(await outside()).toEqual([false, false, false]);
  });

  test('agrees with the table, which keeps the ticker list order', async ({ page }) => {
    await analyse(page);
    const table = page.locator('#panel-analysis table').first().locator('tbody tr');
    await expect(table.locator('td:first-child')).toHaveText(['SPY', 'TLT', 'VNQ', 'CASH']);
    for (const row of await table.all()) {
      const [ticker, offTarget] = [
        await row.locator('td').first().innerText(),
        await row.locator('td').last().innerText(),
      ];
      const inChart = rows(page).filter({ hasText: ticker });
      const [size] = offTarget.match(/[\d.]+/);
      await expect(inChart).toContainText(
        `${size} points ${offTarget.startsWith('-') ? 'under' : 'over'}`
      );
      expect((await inChart.innerText()).includes('⚠')).toBe(offTarget.includes('⚠'));
    }
  });

  test('accounts for a typed balance', async ({ page }) => {
    await analyse(page, { traditional: 120000 });
    await expect(rows(page)).toHaveText([
      /^TLT\s*9\.1%.*40\.9 points under/,
      /^SPY\s*28\.7%.*21\.3 points under/,
      /^VNQ\s*4\.3%.*4\.3 points over$/,
      /^CASH\s*0\.5%.*0\.5 points over$/,
      /^Typed balances\s*57\.4%\s*No target$/,
    ]);
    await expect(page.getByTestId('chart-scale')).toHaveText(/^0%\s*60%$/);
    await expect(chart(page)).toContainText(
      "The app doesn't know what a typed balance is invested in, so it has no target."
    );
  });

  test('explains the example balances to a new visitor', async ({ page }) => {
    await examples(page);
    await expect(rows(page)).toHaveText([
      /^SPY\s*0\.0%.*50\.0 points under/,
      /^TLT\s*0\.0%.*50\.0 points under/,
      /^Example balances\s*100\.0%\s*No target$/,
    ]);
    await expect(chart(page)).toContainText(
      "The app doesn't know what an example balance is invested in, so it has no target."
    );
  });

  test('says when a holding has no price', async ({ page }) => {
    await analyse(page, { held: { ...HELD, XYZ: 5 } });
    await expect(rows(page)).toHaveCount(5);
    await expect(rows(page).nth(3)).toContainText('CASH');
    await expect(rows(page).nth(4)).toHaveText(/^XYZ\s*No price$/);
    await expect(rows(page).nth(4).locator('[data-part="bar"]')).toHaveCount(0);
    await expect(rows(page).first()).toContainText('28.7 points under');
  });

  test("uses the person's own trade trigger", async ({ page }) => {
    await analyse(page, { threshold: 0.12 });
    await expect(chart(page)).toContainText('past your 12.0% trade trigger');
    await expect(rows(page).nth(1)).toContainText('⚠');
    await expect(rows(page).nth(2)).toHaveText(/10\.1 points over$/);
  });

  test('reads as text, with no accessibility violations', async ({ page }) => {
    await analyse(page);
    const heard = await chart(page).ariaSnapshot();
    expect(heard.match(/listitem/g)).toHaveLength(4);
    expect(heard.match(/img "past your trade trigger"/g)).toHaveLength(3);
    const { violations } = await new AxeBuilder({ page })
      .include('[data-testid="target-chart"]')
      .analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
  ]) {
    test(`fits a phone ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await examples(page, { fontScale });
      const problems = await chart(page).evaluate(el => {
        const found = [];
        if (el.scrollWidth > el.clientWidth) found.push('scrolls sideways');
        for (const item of el.querySelectorAll('li')) {
          const boxes = [...item.querySelectorAll('[data-part="text"] > span')].map(s =>
            s.getBoundingClientRect()
          );
          boxes.forEach((a, i) =>
            boxes.slice(i + 1).forEach(b => {
              if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
                found.push(`overlap in ${item.innerText}`);
              }
            })
          );
        }
        return found;
      });
      expect(problems).toEqual([]);
      await expect(rows(page).last()).toContainText('Example balances');
    });
  }
});
