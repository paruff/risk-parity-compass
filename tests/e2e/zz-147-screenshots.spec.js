// Temporary: prints screenshots of a loaded template to the CI log. Removed before merge.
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
  tickers: ['VTI', 'VIOV'],
  accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
  currentHoldings: {
    'Traditional IRA / 401k': { VTI: 650, VIOV: 1800, VGLT: 3600, SHY: 2375, GLDM: 2375 },
  },
  prefs: { sharesNoticeSeen: true },
};

for (const [name, width, height] of [
  ['desktop', 1280, 900],
  ['phone', 390, 844],
]) {
  test(`screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockPrices(page, CLOSES, undefined, PRICES);
    await page.goto('/risk-parity-compass/');
    await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), plan);
    await page.reload();
    await page.getByRole('tab', { name: 'Portfolios' }).click();
    await page.getByRole('button', { name: 'Load Golden Butterfly' }).click();
    await expect(page.getByTestId('template-applied')).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Trades \(/ })).toBeVisible({ timeout: 15000 });
    await page.getByRole('tab', { name: 'Risk Parity Targets' }).click();
    await page.getByTestId('template-applied').evaluate(el => el.scrollIntoView());
    const png = await page.screenshot({ scale: 'css' });
    const text = png.toString('base64');
    for (let i = 0; i < text.length; i += 4000)
      process.stdout.write(`SHOT ${name} ${text.slice(i, i + 4000)}\n`);
  });
}
