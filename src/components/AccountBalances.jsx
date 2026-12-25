import { ACCOUNT_TYPES, fmt, isExample } from '../utils/finance';
import { C } from '../tokens';

const LABELS = { typed: 'Typed balance', example: 'Example balance', empty: 'Nothing entered' };

// What a total leaves out. `tickers` are held but have no price.
export function ExcludesNote({ tickers, names = true }) {
  if (tickers.length === 0) return null;
  return (
    <div style={{ fontSize: 13, color: C.warning, marginTop: 3 }}>
      Excludes {tickers.length} holding{tickers.length === 1 ? '' : 's'} with no price
      {names && ` (${tickers.join(', ')})`}
    </div>
  );
}

// One account's value and where it comes from; never a partial figure while prices load.
export function BalanceLine({ value, pricesLoading }) {
  if (pricesLoading && value.missing.length > 0) return 'Loading prices…';
  return (
    <>
      {fmt.usd(value.balance)}
      {value.source === 'shares' ? ' from your shares' : ` · ${LABELS[value.source]}`}
      <ExcludesNote tickers={value.missing} />
    </>
  );
}

// Sidebar: each account's value, with a box to type a balance only where there are no shares or cash.
export default function AccountBalances({ S, accounts, balances, pricesLoading, updateAccount }) {
  // Example figures that no longer count are not shown in the boxes either.
  const setAside = isExample(accounts) && ACCOUNT_TYPES.some(a => balances[a].source === 'shares');
  return (
    <div style={S.section}>
      <div style={S.sectionTitle}>Accounts</div>
      {ACCOUNT_TYPES.map(acct => {
        const value = balances[acct];
        const label = { ...S.label, marginBottom: 2 };
        return (
          <div key={acct} data-testid={`balance-${acct}`} style={{ marginBottom: 14 }}>
            {value.source === 'shares' ? (
              <div style={label}>{acct}</div>
            ) : (
              <label style={label} htmlFor={`acct-${acct}`}>
                {acct}
              </label>
            )}
            <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 6 }}>
              <BalanceLine value={value} pricesLoading={pricesLoading} />
            </div>
            {value.source !== 'shares' && (
              <input
                id={`acct-${acct}`}
                type="number"
                min={0}
                className="sd-input"
                style={S.input}
                value={setAside ? '' : (accounts[acct] ?? '')}
                onChange={e => updateAccount(acct, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
