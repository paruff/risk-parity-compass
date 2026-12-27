import { Fragment } from 'react';
import { fmt } from '../utils/finance';
import { INCOME_RATES, LONG_TERM_RATES, incomeLimit, taxSaved } from '../utils/harvest';
import { C } from '../tokens';
import { colourOf, isZero, signed } from './signedDollars';
import WashReasons from './WashReasons';

const MUTED = { fontSize: 13, color: C.onSurfaceMuted };
const NOTE = { ...MUTED, margin: '10px 0 0' };
const TITLE = 'Losses you could use';
const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const sharesText = (n, more = '') => `${count(n)} ${more}${count(n) === '1' ? 'share' : 'shares'}`;

const leftOutText = ({ ticker, reason, excess }) =>
  reason === 'more'
    ? `${ticker}: your lots have ${sharesText(excess, 'more ')} than you hold. Update them on the Current Holdings tab.`
    : `${ticker}: no price in this analysis.`;

// The three choices that the tax saved depends on.
function TaxRates({ S, rates, onChange }) {
  const label = { ...MUTED, display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44 };
  const choice = (key, text, options) => (
    <label style={{ ...label, flexWrap: 'wrap' }}>
      {text}
      <select
        className="sd-input"
        style={{ ...S.input, width: 'auto' }}
        value={rates[key] ?? ''}
        onChange={e =>
          onChange({ ...rates, [key]: e.target.value === '' ? null : Number(e.target.value) })
        }
      >
        <option value="">Not set</option>
        {options.map(r => (
          <option key={r} value={r}>
            {Math.round(r * 100)}%
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px', marginTop: 8 }}>
      {choice('income', 'Federal rate on income', INCOME_RATES)}
      {choice('longTerm', 'Federal rate on long-term gains', LONG_TERM_RATES)}
      <label style={label}>
        <input
          type="checkbox"
          checked={rates.separately}
          onChange={e => onChange({ ...rates, separately: e.target.checked })}
          style={{ width: 20, height: 20 }}
        />
        Married, filing separately
      </label>
    </div>
  );
}

// Taxable lots at a loss, and what a wash sale could disallow. `candidates` is from lossCandidates.
// `asking` while it is not known whose lots these are, and `selling` when a taxable sale is
// suggested above.
export default function LossCandidates({ S, asking, candidates, selling, taxRates, onTaxRates }) {
  const { rows, total, leftOut, undated, checked } = candidates;
  if (asking) {
    return (
      <div style={S.card} data-testid="loss-candidates">
        <div style={S.cardTitle}>{TITLE}</div>
        <div style={{ ...MUTED, color: C.warning }}>
          Choose whether to keep your lots, on the Current Holdings tab.
        </div>
      </div>
    );
  }

  const limit = fmt.usd(incomeLimit(taxRates.separately));
  const savings = [
    ['gains', 'Saves against long-term gains', taxRates.longTerm],
    ['income', 'Saves against income', taxRates.income],
  ].filter(([, , rate]) => rate !== null);
  const headings = ['Lot', 'Loss', 'At risk', ...savings.map(([, label]) => label)];
  const cell = { ...S.td, padding: '10px 6px', textAlign: 'right', verticalAlign: 'top' };
  const row = (key, name, note, { loss, gone, postponed, matches }, reasons) => {
    const saved = taxSaved(loss - gone - postponed, taxRates);
    return (
      <tr key={key} role="row">
        <th role="rowheader" scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 400 }}>
          <span style={{ fontWeight: 600, color: C.onSurface }}>{name}</span>{' '}
          {note && <div style={MUTED}>{note}</div>}
        </th>
        <td role="cell" style={{ ...cell, paddingRight: 16, color: colourOf(-loss) }}>
          <span className="sd-cell-label" style={MUTED}>
            Loss
          </span>
          <span data-part="amount" style={{ whiteSpace: 'nowrap' }}>
            {signed(-loss)}
          </span>
        </td>
        <td role="cell" style={{ ...cell, textAlign: 'left', gridColumn: '1 / -1' }}>
          <span className="sd-cell-label" style={MUTED}>
            At risk
          </span>
          <span
            data-part="amount"
            style={{ whiteSpace: 'nowrap', color: matches.length > 0 ? C.warning : undefined }}
          >
            {isZero(gone + postponed) ? 'None found' : signed(-(gone + postponed))}
          </span>
          {reasons && matches.length > 0 && <WashReasons matches={matches} />}
        </td>
        {savings.map(([part, label]) => (
          <td key={part} role="cell" style={{ ...cell, color: C.onSurface }}>
            <span className="sd-cell-label" style={MUTED}>
              {label}
            </span>
            <span data-part="amount" style={{ whiteSpace: 'nowrap' }}>
              {fmt.usd(saved[part])}
            </span>
            {part === 'income' && saved.carried >= 0.005 && (
              <div style={MUTED}>{fmt.usd(saved.carried)} more would carry over</div>
            )}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div style={S.card} data-testid="loss-candidates">
      <div style={S.cardTitle}>{TITLE}</div>
      <p style={{ ...MUTED, margin: '4px 0 0' }}>
        Selling shares at a loss can lower your tax. But a loss may not count if you buy the same or
        a nearly identical fund, in any account, within 30 days before or after. That is a wash
        sale.
      </p>
      <TaxRates S={S} rates={taxRates} onChange={onTaxRates} />
      {rows.length > 0 && (
        <>
          {savings.length === 0 && (
            <p style={NOTE}>Choose your rates to see the tax a loss could save.</p>
          )}
          <div style={{ ...S.tableWrap, marginTop: 8 }}>
            <table
              role="table"
              aria-label={TITLE}
              className="sd-history"
              style={{ ...S.table, fontVariantNumeric: 'tabular-nums' }}
            >
              <thead role="rowgroup">
                <tr role="row">
                  {headings.map((h, i) => (
                    <th
                      key={h}
                      role="columnheader"
                      scope="col"
                      style={{
                        ...S.th,
                        padding: i === 1 ? '8px 16px 8px 6px' : '8px 6px',
                        textAlign: i === 0 || i === 2 ? 'left' : 'right',
                      }}
                    >
                      {/* Never split at the hyphen of "long-term". */}
                      {h.split(' ').map((word, w) => (
                        <Fragment key={w}>
                          {w > 0 && ' '}
                          <span style={{ whiteSpace: 'nowrap' }}>{word}</span>
                        </Fragment>
                      ))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.map((r, i) =>
                  row(
                    i,
                    `${r.ticker}, ${sharesText(r.lot.shares)}`,
                    <>
                      Bought {fmt.day(r.lot.bought)},{' '}
                      <span style={{ whiteSpace: 'nowrap' }}>
                        {r.long ? 'long-term' : 'short-term'}
                      </span>
                    </>,
                    r,
                    true
                  )
                )}
                {row('total', 'Total, if you sell all of these', null, total, false)}
              </tbody>
            </table>
          </div>
          <p style={NOTE}>
            Estimates{savings.length > 0 && ' of federal tax only'}, using the prices in this
            analysis and assuming you sell today and make the purchases it suggests. Each row
            assumes you sell only that lot.
            {selling && ' Some of these shares may be part of a sale suggested above.'}
          </p>
          <p style={NOTE}>
            Losses offset gains first, then up to {limit} of other income a year. The rest carries
            over to later years.
            {savings.length === 2 && ' The two savings are alternatives, not a sum.'}
            {taxRates.income !== null &&
              ' Against short-term gains, a loss saves your income rate without that limit.'}
          </p>
        </>
      )}
      {rows.length === 0 && checked > 0 && (
        <p style={{ ...NOTE, color: C.onSurface }}>
          None of your {leftOut.length > 0 ? 'other ' : ''}lots is at a loss at the prices in this
          analysis.
        </p>
      )}
      {[
        ...leftOut.map(leftOutText),
        ...undated.map(
          ({ ticker, shares }) =>
            `${count(shares)} of your ${ticker} shares have no recorded date, so this app can't tell whether you bought them in the last 30 days.`
        ),
      ].map(text => (
        <p key={text} style={{ ...NOTE, color: C.warning }}>
          {text}
        </p>
      ))}
      <div style={NOTE}>
        <strong style={{ color: C.onSurface }}>This app can&apos;t see everything.</strong> In the
        30 days before and after the sale, also check:
        <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
          <li>purchases you already made in an IRA or 401(k)</li>
          <li>reinvested dividends, in any account</li>
          <li>your spouse&apos;s accounts, and any account not entered here</li>
          <li>funds that are nearly identical but not on this app&apos;s list</li>
        </ul>
      </div>
    </div>
  );
}
