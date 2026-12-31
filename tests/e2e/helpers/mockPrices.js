export const dailyDatesFor = (count, last = '2026-10-28') =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(last) - (count - 1 - i) * 864e5).toISOString().slice(0, 10)
  );

// Serves the bundled price snapshot shape for every ticker, so specs never depend on the
// real files in public/prices/. `closes` become the daily series; the monthly series reuses
// them with `timestamps` (seconds) when given, else with one month per point ending now.
// `perTicker` changes single tickers: { price, asOf } scales the closes so the last one is
// `price`, and { closes } gives one ticker its own series; null answers 404, as for a ticker with
// no price file.
export async function mockPrices(page, closes, timestamps, perTicker = {}) {
  const stamps =
    timestamps ??
    Array.from({ length: closes.length }, (_, i) =>
      Math.floor((Date.now() - (closes.length - i) * 30 * 864e5) / 1000)
    );
  const dates = stamps.map(ts => new Date(ts * 1000).toISOString().slice(0, 7));
  // One calendar day per close, ending on the default collection date.
  const dailyDates = dailyDatesFor(closes.length);
  await page.route('**/risk-parity-compass/prices/*.json', route => {
    const ticker = route.request().url().split('/').pop().replace('.json', '');
    const own = perTicker[ticker];
    if (own === null) return route.fulfill({ status: 404 });
    const series = own?.closes ?? closes;
    const scale = own?.price ? own.price / series[series.length - 1] : 1;
    const scaled = series.map(c => c * scale);
    if (own?.price) scaled[scaled.length - 1] = own.price; // exact, free of rounding error
    return route.fulfill({
      json: {
        ticker,
        asOf: own?.asOf ?? '2026-10-28',
        daily: scaled,
        dailyDates,
        monthly: { dates, closes: scaled },
      },
    });
  });
}
