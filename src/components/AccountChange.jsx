import { fmt } from '../utils/finance';
import { C } from '../tokens';

const CELL = { padding: '10px 4px', verticalAlign: 'top' };
// A line may break between figures, never inside one.
const PART = { whiteSpace: 'nowrap' };

function Side({ S, side }) {
  return (
    <td role="cell" style={{ ...S.td, ...CELL }}>
      {side.shares !== undefined && <div>{fmt.shares(side.shares)} sh</div>}
      {side.value === null ? (
        <div style={{ color: C.onSurfaceMuted }}>No price</div>
      ) : (
        <div style={{ color: C.onSurfaceMuted }}>
          <span style={PART}>{fmt.usd(side.value)}</span>{' '}
          <span style={PART}>· {fmt.pct(side.weight)}</span>
        </div>
      )}
    </td>
  );
}

// The trade for one holding. Cash and typed balances are not traded, so they say nothing.
function Trade({ S, row }) {
  if (row.before.shares === undefined) return null;
  if (!row.trade) return <div style={{ fontSize: 13, color: C.onSurfaceMuted }}>No trade</div>;
  const buy = row.trade.action === 'BUY';
  return (
    <span style={{ ...S.pill(buy ? 'buy' : 'sell'), ...PART, marginTop: 4 }}>
      {buy ? 'Buy' : 'Sell'} {fmt.shares(row.trade.shares)}
    </span>
  );
}

// One account's holdings before and after the trades, from accountChanges. On a phone the
// sd-change class puts each holding's name above its figures; the roles keep it a table there.
export default function AccountChange({ S, change }) {
  const { account, value, source, rows } = change;
  const head = { ...S.th, padding: '8px 4px' };
  return (
    <div style={{ ...S.card, marginBottom: 0 }} data-testid="account-change">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div style={S.cardTitle}>{account}</div>
        <div style={{ fontWeight: 600, color: C.onSurfaceStrong }}>{fmt.usd(value)}</div>
      </div>
      {rows.every(r => !r.trade) && (
        <div style={{ fontSize: 13, color: C.onSurfaceMuted }}>No trades in this account</div>
      )}
      <table
        role="table"
        className="sd-change"
        aria-label={account}
        style={{ ...S.table, tableLayout: 'fixed', fontVariantNumeric: 'tabular-nums' }}
      >
        <thead role="rowgroup">
          <tr role="row">
            {['Holding', 'Before', 'After'].map(h => (
              <th key={h} role="columnheader" scope="col" style={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(row => (
            <tr role="row" key={row.name}>
              <th
                role="rowheader"
                scope="row"
                style={{
                  ...S.td,
                  ...CELL,
                  textAlign: 'left',
                  fontWeight: 600,
                  color: C.onSurface,
                }}
              >
                <div>{row.name}</div>
                <Trade S={S} row={row} />
              </th>
              <Side S={S} side={row.before} />
              <Side S={S} side={row.after} />
            </tr>
          ))}
        </tbody>
      </table>
      {source !== 'shares' && (
        <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginTop: 8 }}>
          This assumes the whole balance is available to invest. The app doesn&apos;t know what it
          is invested in now.
        </div>
      )}
    </div>
  );
}
