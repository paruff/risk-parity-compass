import { Fragment } from 'react';
import { fmt } from '../utils/finance';
import { totalGains } from '../utils/lots';
import { C } from '../tokens';
import { colourOf, isZero, signed } from './signedDollars';
import WashReasons from './WashReasons';

const MUTED = { fontSize: 13, color: C.onSurfaceMuted };
const TITLE = 'Gains and losses in your taxable account';
const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// Why a sale has no figure.
function unknownText({ gain, excess }) {
  switch (gain.status) {
    case 'check':
      return 'Unknown: choose whether to keep your lots, on the Current Holdings tab.';
    case 'more':
      return `Unknown: your lots have ${count(excess)} more ${
        count(excess) === '1' ? 'share' : 'shares'
      } than you hold. Update them on the Current Holdings tab.`;
    default:
      return 'Unknown: no lots recorded. Add them under your taxable account on the Current Holdings tab.';
  }
}

// What a figure leaves out or assumes, if anything.
function caveat({ shares, gain }) {
  if (gain.status !== 'partial') return null;
  return gain.missing > 0
    ? `For ${count(gain.known)} of ${count(shares)} shares. The other ${count(gain.missing)} have no recorded cost.`
    : 'Some shares you hold have no recorded cost. This assumes they are sold last.';
}

// The overall figure, for the trades table.
export function GainCell({ sale }) {
  if (!sale) return '–';
  const { shares, gain } = sale;
  if (gain.total === null) return 'Unknown';
  return (
    <>
      <span style={{ whiteSpace: 'nowrap', color: colourOf(gain.total) }}>
        {signed(gain.total)}
      </span>
      {gain.missing > 0 && (
        <span style={{ ...MUTED, display: 'block' }}>
          {' '}
          for {count(gain.known)} of {count(shares)} shares
        </span>
      )}
    </>
  );
}

// The estimated gain or loss of each suggested sale: { ticker, shares, gain, excess }, where gain is
// from saleGain, or has the status 'check' while it is not known whose lots these are. `risk` is what
// a wash sale could disallow, from salesAtRisk.
export default function TaxableGains({ S, sales, risk, sellFirst, onSellFirst }) {
  const total = totalGains(sales.map(s => s.gain));
  const leftOut = [
    total.unknown > 0 &&
      `${total.unknown} ${total.unknown === 1 ? 'sale' : 'sales'} with an unknown gain`,
    total.partial > 0 && 'shares with no recorded cost',
  ].filter(Boolean);

  const cell = { ...S.td, padding: '10px 6px', textAlign: 'right' };
  const rowHead = (name, note) => (
    <th role="rowheader" scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 400 }}>
      <span style={{ fontWeight: 600, color: C.onSurface }}>{name}</span>
      {note && <div style={MUTED}>{note}</div>}
    </th>
  );
  const figures = gain =>
    [
      ['Long-term', gain.long],
      ['Short-term', gain.short],
      ['Overall', gain.total],
    ].map(([label, dollars]) => (
      <td key={label} role="cell" style={{ ...cell, color: colourOf(dollars) }}>
        <span className="sd-cell-label" style={MUTED}>
          {label}
        </span>
        <span data-part="amount" style={{ whiteSpace: 'nowrap' }}>
          {signed(dollars)}
        </span>
      </td>
    ));

  return (
    <div style={S.card} data-testid="taxable-gains">
      <div style={S.cardTitle}>{TITLE}</div>
      <label style={{ ...MUTED, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        Sell first
        <select
          className="sd-input"
          style={{ ...S.input, width: 'auto' }}
          value={sellFirst}
          onChange={e => onSellFirst(e.target.value)}
        >
          <option value="oldest">Oldest shares</option>
          <option value="highest">Highest-cost shares</option>
        </select>
      </label>
      <div style={{ ...S.tableWrap, marginTop: 8 }}>
        <table
          role="table"
          aria-label={TITLE}
          className="sd-history"
          style={{ ...S.table, fontVariantNumeric: 'tabular-nums' }}
        >
          <thead role="rowgroup">
            <tr role="row">
              {['Sale', 'Long-term', 'Short-term', 'Overall'].map((h, i) => (
                <th
                  key={h}
                  role="columnheader"
                  scope="col"
                  style={{
                    ...S.th,
                    padding: '8px 6px',
                    whiteSpace: 'nowrap',
                    textAlign: i > 0 ? 'right' : 'left',
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {sales.map(sale => {
              const matches = risk.matches.filter(m => m.ticker === sale.ticker);
              return (
                <Fragment key={sale.ticker}>
                  <tr role="row">
                    {rowHead(`${sale.ticker}, ${fmt.shares(sale.shares)} shares`, caveat(sale))}
                    {sale.gain.total === null ? (
                      <td role="cell" colSpan={3} style={{ ...cell, color: C.warning }}>
                        {unknownText(sale)}
                      </td>
                    ) : (
                      figures(sale.gain)
                    )}
                  </tr>
                  {matches.length > 0 && (
                    <tr role="row">
                      <td role="cell" colSpan={4} style={{ ...cell, textAlign: 'left' }}>
                        <span style={{ color: C.warning }}>
                          At risk: {signed(-matches.reduce((n, m) => n + m.loss, 0))} of the loss.
                        </span>{' '}
                        <WashReasons matches={matches} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {total.total !== null && (
              <tr role="row">
                {rowHead(
                  'Total',
                  leftOut.length > 0 && `The total leaves out ${leftOut.join(', and ')}.`
                )}
                {figures(total)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ ...MUTED, margin: '10px 0 0' }}>
        Estimates, using the prices in this analysis and assuming you sell today. Tell your broker
        which shares to sell, or it will use its own rule.
      </p>
      {!isZero(risk.loss) && (
        <p style={{ ...MUTED, margin: '6px 0 0' }}>
          {risk.matches.length > 0
            ? "This app can't see every purchase: check the list below."
            : "No purchase that this app knows about would spoil these losses. It can't see everything: check the list below."}
        </p>
      )}
    </div>
  );
}
