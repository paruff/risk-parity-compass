import { fmt, oldestQuote } from '../utils/finance';
import { C } from '../tokens';

// When the listed tickers' prices were collected. With mixed dates it shows the oldest, by name,
// so one stale price cannot hide behind newer ones.
export default function PriceDate({ tickers, quotes }) {
  const oldest = oldestQuote(tickers, quotes);
  if (!oldest) return null;
  const [first, ...rest] = oldest.tickers;
  return (
    <div
      style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 8 }}
      data-testid="data-timestamp"
    >
      Prices collected {fmt.day(oldest.asOf)}
      {oldest.mixed &&
        ` or later (oldest: ${first}${rest.length > 0 ? ` and ${rest.length} more` : ''})`}
    </div>
  );
}
