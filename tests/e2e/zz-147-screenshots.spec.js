// Temporary: prints screenshots of the "My target" card to the CI log. Removed before merge.
import { test, expect } from '@playwright/test';
import { mockPrices } from './helpers/mockPrices.js';

const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = {
  VTI: { price: 400 },
  VIOV: { price: 100 },
  VGLT: { price: 50 },
  SHY: { price: 80 },
  GLDM: { price: 80 },
};
const plan = {
  tickers: Object.keys(PRICES),
  accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
  currentHoldings: {
    'Traditional IRA / 401k': { VTI: 650, VIOV: 1800, VGLT: 3600, SHY: 2375, GLDM: 2375 },
  },
  prefs: { sharesNoticeSeen: true },
};

for (const [name, width, height, last] of [
  ['desktop', 1280, 900, '20'],
  ['phone', 390, 844, '19.5'],
]) {
  test(`screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.goto('/risk-parity-compass/');
    await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), plan);
    await page.reload();
    await page.getByRole('tab', { name: 'Risk Parity Targets' }).click();
    for (const ticker of plan.tickers)
      await page.getByLabel(`${ticker} target, percent`).fill(ticker === 'GLDM' ? last : '20');
    await expect(page.getByTestId('target-total')).toBeVisible();
    await expect(page.getByText('Loading prices…')).toHaveCount(0);
    await page.getByTestId('my-target').evaluate(el => el.scrollIntoView({ block: 'start' }));
    const png = await page.screenshot({ scale: 'css' });
    const text = png.toString('base64');
    for (let i = 0; i < text.length; i += 4000)
      process.stdout.write(`SHOT ${name} ${text.slice(i, i + 4000)}\n`);
  });
}
