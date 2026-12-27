import { fmt } from '../utils/finance';
import { sharedIndex } from '../utils/harvest';
import { C } from '../tokens';

const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const sharesText = n => `${count(n)} ${count(n) === '1' ? 'share' : 'shares'}`;
const follows = index => (index.startsWith('Price of') ? index.toLowerCase() : `${index} index`);

function reason({ ticker, shares, effect, fund, purchase, until }) {
  const { ticker: bought, shares: n, account, bought: day } = purchase;
  const what = day
    ? `You bought ${count(n)} ${bought} on ${fmt.day(day)}.`
    : `The app suggests buying ${count(n)} ${bought} in your ${account === 'Taxable' ? 'taxable account' : account}.`;
  const similar =
    fund === 'similar'
      ? ` ${ticker} and ${bought} both follow the ${follows(sharedIndex(ticker, bought))}, so it may count as the same fund. If it does, the`
      : ' The';
  const result = effect === 'gone' ? 'gone for good' : 'postponed';
  const unless = day
    ? `you sell those too or wait until ${fmt.day(until)} to sell`
    : `you wait until ${fmt.day(until)} to buy`;
  return `${what}${similar} loss on ${sharesText(shares)} would be ${result}, unless ${unless}.`;
}

// Why a loss is at risk: one line for each purchase in `matches`, which come from washSale. Several
// lots of a fund matched with the same purchase make one line.
export default function WashReasons({ matches }) {
  const lines = new Map();
  for (const m of matches) {
    const seen = lines.get(m.purchase);
    lines.set(m.purchase, seen ? { ...seen, shares: seen.shares + m.shares } : m);
  }
  return (
    <ul
      role="list"
      style={{
        listStyle: 'none',
        margin: '4px 0 0',
        padding: 0,
        display: 'grid',
        gap: 6,
        fontSize: 13,
        color: C.onSurfaceMuted,
      }}
    >
      {[...lines.values()].map((m, i) => (
        <li key={i}>{reason(m)}</li>
      ))}
    </ul>
  );
}
