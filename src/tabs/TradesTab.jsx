import { fmt } from '../utils/finance';
import { C } from '../tokens';
import AccountChange from '../components/AccountChange';
import Confetti from '../components/Confetti';
import ErrorBoundary from '../components/ErrorBoundary';
import LossCandidates from '../components/LossCandidates';
import TaxableGains, { GainCell } from '../components/TaxableGains';
import { lossCandidates, salesAtRisk } from '../utils/harvest';
import { taxableSales } from '../utils/lots';

export default function TradesTab({
  S,
  accountChanges,
  analysisState,
  exportState,
  exportTradesCSV,
  lots,
  lotsToCheck,
  onSellFirst,
  onTaxRates,
  sellFirst,
  soldAt,
  soldFrom,
  taxRates,
  threshold,
  today,
  trades,
}) {
  const sales = taxableSales(trades, { lots, soldFrom, today, sellFirst, asking: lotsToCheck });
  const saleOf = tr =>
    tr.account === 'Taxable' && tr.action === 'SELL' && sales.find(s => s.ticker === tr.ticker);
  const context = { lots, trades, prices: soldAt, today };
  const losses = analysisState === 'done' && Object.keys(lots).length > 0 && (
    <LossCandidates
      S={S}
      asking={lotsToCheck}
      candidates={lossCandidates({ ...context, held: soldFrom })}
      selling={sales.length > 0}
      taxRates={taxRates}
      onTaxRates={onTaxRates}
    />
  );
  return (
    <ErrorBoundary>
      <div role="tabpanel" id="panel-trades" aria-labelledby="tab-trades">
        {analysisState !== 'done' && (
          <div style={{ color: C.onSurfaceMuted, textAlign: 'center', marginTop: 60 }}>
            Run Analysis first to generate trades.
          </div>
        )}

        {analysisState === 'done' && trades.length === 0 && (
          <div style={{ ...S.card, textAlign: 'center', padding: '32px 20px' }}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>✓</div>
            <div style={{ color: C.onSurfaceMuted, fontSize: 15 }}>
              All positions are within the{' '}
              <strong style={{ color: C.onSurfaceMuted }}>{fmt.pct(threshold)}</strong> rebalance
              band. No trades needed.
            </div>
            <div style={{ color: C.onSurfaceMuted, fontSize: 13, marginTop: 8 }}>
              Shannon's Demon: Only rebalance when drift captures a meaningful volatility premium
              above transaction costs.
            </div>
            <Confetti />
          </div>
        )}
        {trades.length === 0 && losses}

        {analysisState === 'done' && trades.length > 0 && (
          <>
            <div style={S.warning}>
              These trades move your portfolio toward risk parity targets within tax-efficient
              accounts. <strong>Verify share counts and prices before executing.</strong> Consider
              tax impact of sells in taxable accounts.
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                style={{ ...S.btn, width: 'auto', padding: '12px 16px' }}
                onClick={exportTradesCSV}
              >
                📋 Copy trades as CSV
              </button>
            </div>
            <details style={{ marginBottom: 12 }}>
              <summary
                style={{
                  cursor: 'pointer',
                  fontSize: 14,
                  color: C.onSurfaceMuted,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                Advanced
              </summary>
              <button
                type="button"
                style={{
                  ...S.btn,
                  width: 'auto',
                  padding: '12px 16px',
                  marginTop: 8,
                }}
                onClick={exportState}
              >
                📦 Copy full state JSON
              </button>
            </details>

            <div style={S.card}>
              <div style={S.cardTitle}>Rebalancing Trades</div>
              <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 8 }}>
                Percentages are of your whole portfolio.
              </div>
              <div style={S.tableWrap}>
                <table className="sd-table" style={S.table}>
                  <thead>
                    <tr>
                      {[
                        'Action',
                        'Ticker',
                        'Account',
                        'Shares',
                        'Amount',
                        'Est. gain or loss',
                        'Current Allocation',
                        'Target Allocation',
                        'Off Target',
                      ].map(h => (
                        <th key={h} style={S.th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {trades.map((tr, i) => (
                      <tr key={i}>
                        <td style={S.td}>
                          <span style={S.pill(tr.action.toLowerCase())}>{tr.action}</span>
                        </td>
                        <td
                          style={{
                            ...S.td,
                            fontFamily: 'monospace',
                            fontWeight: 600,
                            color: C.onSurface,
                          }}
                        >
                          {tr.ticker}
                        </td>
                        <td style={{ ...S.td, color: C.onSurfaceMuted }}>{tr.account}</td>
                        <td style={S.td}>{fmt.shares(tr.shares)}</td>
                        <td style={S.td}>{fmt.usd(tr.dollarAmount)}</td>
                        <td data-part="gain" style={S.td}>
                          <GainCell sale={saleOf(tr)} />
                        </td>
                        <td style={S.td}>{fmt.pct(tr.currentWeight)}</td>
                        <td style={{ ...S.td, color: C.focus }}>{fmt.pct(tr.targetWeight)}</td>
                        <td style={{ ...S.td, color: C.negativeText }}>{fmt.pct(tr.drift)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {sales.length > 0 && (
              <TaxableGains
                S={S}
                sales={sales}
                risk={salesAtRisk(sales, { ...context, sellFirst })}
                sellFirst={sellFirst}
                onSellFirst={onSellFirst}
              />
            )}

            {losses}

            <div style={S.cardTitle}>Each account, before and after</div>
            <p style={{ fontSize: 13, color: C.onSurfaceMuted, margin: '4px 0 12px' }}>
              Percentages are of each account. A single account won&apos;t match your targets: the
              app puts each fund where it is taxed least, so only your whole portfolio does. Trading
              costs and taxes are not included.
            </p>
            {/* One card per row where two would not fit. */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
                alignItems: 'start',
                gap: 12,
              }}
            >
              {accountChanges.map(change => (
                <AccountChange key={change.account} S={S} change={change} />
              ))}
            </div>
          </>
        )}
      </div>
    </ErrorBoundary>
  );
}
