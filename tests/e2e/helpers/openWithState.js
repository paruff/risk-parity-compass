import { dailyDatesFor } from './mockPrices.js';

// Opens the app with saved state, and optionally saved quotes, in the browser. Mock prices first.
export async function openWithState(page, state, savedQuotes) {
  await page.addInitScript(
    ([s, quotes]) => {
      localStorage.setItem('rpcompass_state', JSON.stringify(s));
      if (quotes) localStorage.setItem('rpcompass_pricecache', JSON.stringify(quotes));
    },
    [state, savedQuotes]
  );
  await page.goto('/risk-parity-compass/');
}

// A quote saved on Oct 1, 2026, as the app keeps it for when a price file is missing.
export const savedQuote = (ticker, price, closes) => ({
  [`${ticker}|1y`]: {
    ticker,
    closes: closes.map(c => (c * price) / closes[closes.length - 1]),
    dates: dailyDatesFor(closes.length, '2026-10-01'),
    latestPrice: price,
    asOf: '2026-10-01',
    at: Date.UTC(2026, 9, 1),
  },
});
