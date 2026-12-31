import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// TEMPORARY, removed in the next commit: prints screenshots of the chart to the CI log.
// Made-up prices and holdings.
const wave = (drift, size, step) =>
  Array.from({ length: 300 }, (_, i) => 100 + drift * i + size * Math.sin(step * i));

for (const [screen, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 844 }],
]) {
  for (const [lines, perTicker] of [
    ['apart', { TLT: { closes: wave(-0.1, 8, 0.07) } }],
    ['overlapping', {}],
  ]) {
    test(`screenshot ${screen} ${lines} (temporary)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await mockPrices(page, wave(0.2, 5, 0.1), undefined, perTicker);
      await openWithState(page, {
        tickers: ['SPY', 'TLT'],
        currentHoldings: { Taxable: { SPY: 100, TLT: 200 } },
        prefs: { sharesNoticeSeen: true },
      });
      const button = page.locator('button', { hasText: '▶ Run Analysis' });
      await (viewport.width < 1024 ? button.last() : button.first()).click();
      const plot = page.getByTestId('performance-plot');
      await expect(plot).toBeVisible({ timeout: 15000 });
      await plot.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const data = (await plot.locator('xpath=..').screenshot()).toString('base64');
      for (let i = 0; i * 4000 < data.length; i++) {
        console.log(`SHOT ${screen}-${lines} ${data.slice(i * 4000, (i + 1) * 4000)}`);
      }
    });
  }
}
