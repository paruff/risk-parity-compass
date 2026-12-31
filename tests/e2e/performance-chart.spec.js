import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';
import { openWithState } from './helpers/openWithState.js';

// Made-up prices and holdings.
const wave = (drift, size, step) =>
  Array.from({ length: 300 }, (_, i) => 100 + drift * i + size * Math.sin(step * i));
const RISING = wave(0.2, 5, 0.1);
const FALLING = wave(-0.1, 8, 0.07);
const LINES = ['rebalanced', 'buy-and-hold'];
const CASES = [
  // The same closes for both tickers: nothing to rebalance, so one line lies on the other.
  ['lie on each other', {}],
  ['are apart', { TLT: { closes: FALLING } }],
];

async function analyse(page, perTicker) {
  await mockPrices(page, RISING, undefined, perTicker);
  await openWithState(page, {
    tickers: ['SPY', 'TLT'],
    currentHoldings: { Taxable: { SPY: 100, TLT: 200 } },
    prefs: { sharesNoticeSeen: true },
  });
  // On a phone the button in the sidebar is off screen; the one in the bottom bar comes last.
  const button = page.locator('button', { hasText: '▶ Run Analysis' });
  await (page.viewportSize().width < 1024 ? button.last() : button.first()).click();
  await expect(page.getByTestId('performance-plot')).toBeVisible({ timeout: 15000 });
}

// How many pixels get clearly lighter or darker when one line is taken away. Compared in grey,
// so a difference of colour alone counts for nothing.
async function pixelsShownBy(page, name) {
  const plot = page.getByTestId('performance-plot');
  const line = plot.locator(`[data-line="${name}"]`);
  await plot.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const before = await plot.screenshot();
  await line.evaluate(el => (el.style.visibility = 'hidden'));
  const after = await plot.screenshot();
  await line.evaluate(el => (el.style.visibility = ''));
  return page.evaluate(
    async shots => {
      const [a, b] = await Promise.all(
        shots.map(async png => {
          const img = new Image();
          img.src = `data:image/png;base64,${png}`;
          await img.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [img.width, img.height];
          const context = canvas.getContext('2d');
          context.drawImage(img, 0, 0);
          return context.getImageData(0, 0, img.width, img.height).data;
        })
      );
      const grey = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(grey(a, i) - grey(b, i)) > 50) changed++;
      return changed;
    },
    [before.toString('base64'), after.toString('base64')]
  );
}

test.describe('Performance Simulation chart', () => {
  for (const [screen, viewport] of [
    ['desktop', { width: 1280, height: 800 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    for (const [when, perTicker] of CASES) {
      test(`shows both lines on a ${screen} when they ${when}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await analyse(page, perTicker);
        const width = await page
          .getByTestId('performance-plot')
          .locator('svg')
          .evaluate(el => el.getBoundingClientRect().width);
        for (const name of LINES) {
          // At least one clearly changed pixel for every two across the chart.
          expect(await pixelsShownBy(page, name), name).toBeGreaterThan(width / 2);
        }
      });
    }
  }

  test('tells the lines apart without colour, in the chart and its legend', async ({ page }) => {
    await analyse(page);
    const dashes = testId =>
      page
        .getByTestId(testId)
        .locator('[data-line]')
        .evaluateAll(lines =>
          Object.fromEntries(
            lines.map(l => [l.dataset.line, getComputedStyle(l).strokeDasharray !== 'none'])
          )
        );
    const expected = { rebalanced: false, 'buy-and-hold': true };
    expect(await dashes('performance-plot')).toEqual(expected);
    expect(await dashes('performance-legend')).toEqual(expected);
  });

  test('keeps the dashed line dark on a printed, white page', async ({ page }) => {
    await analyse(page);
    await page.emulateMedia({ media: 'print' });
    for (const testId of ['performance-plot', 'performance-legend']) {
      await expect(page.getByTestId(testId).locator('[data-line="buy-and-hold"]')).toHaveCSS(
        'stroke',
        'rgb(0, 0, 0)'
      );
    }
  });
});
