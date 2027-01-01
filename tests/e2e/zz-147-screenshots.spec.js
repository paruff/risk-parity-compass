// Temporary: prints screenshots of a cash target to the CI log. Removed before merge.
import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';

const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const plan = {
  tickers: ['VTI', 'VIOV'],
  accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
  currentHoldings: { 'Traditional IRA / 401k': { VTI: 150, VIOV: 400 } },
  prefs: { sharesNoticeSeen: true },
};

for (const [name, width, height] of [
  ['desktop', 1280, 900],
  ['phone', 390, 844],
]) {
  test(`screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockPrices(page, CLOSES, undefined, { VTI: { price: 400 }, VIOV: { price: 100 } });
    await page.goto('/risk-parity-compass/');
    await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), plan);
    await page.reload();
    await page.getByRole('tab', { name: 'Risk Parity Targets' }).click();
    for (const [box, percent] of [
      ['VTI', '50'],
      ['VIOV', '40'],
      ['Cash', '10'],
    ])
      await page.getByLabel(`${box} target, percent`).fill(percent);
    const shot = async part => {
      const png = await page.screenshot({ scale: 'css' });
      const text = png.toString('base64');
      for (let i = 0; i < text.length; i += 4000)
        process.stdout.write(`SHOT ${part} ${text.slice(i, i + 4000)}\n`);
    };
    await expect(page.getByTestId('target-total')).toBeVisible();
    await expect(page.getByText('Loading prices…')).toHaveCount(0);
    await shot(`${name}-card`);
    await page.getByRole('button', { name: '▶ Run Analysis' }).last().click();
    await expect(page.getByTestId('target-chart')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('target-chart').evaluate(el => el.parentElement.scrollIntoView());
    await shot(`${name}-chart`);
  });
}
