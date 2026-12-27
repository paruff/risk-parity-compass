import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fmt } from '../utils/finance';
import { compareLots, parseLots, pasteLots, readLot, withLot, withoutLot } from '../utils/lots';
import { C } from '../tokens';

const MUTED = { fontSize: 13, color: C.onSurfaceMuted };
const LINK = {
  background: 'none',
  border: 'none',
  color: C.accent,
  cursor: 'pointer',
  fontSize: 14,
  minHeight: 44,
  minWidth: 44,
  padding: '6px 4px',
};
const EMPTY = { ticker: '', bought: '', shares: '', cost: '' };
const FIELDS = [
  ['ticker', 'Ticker', { autoCapitalize: 'characters', autoComplete: 'off' }],
  ['bought', 'Date bought', { type: 'date' }],
  ['shares', 'Shares', { inputMode: 'decimal', autoComplete: 'off' }],
  ['cost', 'Total cost ($)', { inputMode: 'decimal', autoComplete: 'off' }],
];

const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 4 });
const sharesText = n => `${count(n)} ${count(n) === '1' ? 'share' : 'shares'}`;
// To the cent, so that a cost can be checked against a statement.
const dollars = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const naming = (ticker, lot) =>
  `the ${count(lot.shares)} ${ticker} shares bought ${fmt.day(lot.bought)}`;

function comparison({ covered, status }, shares) {
  switch (status) {
    case 'none':
      return 'No lots yet.';
    case 'match':
      return `Matches your ${sharesText(shares)}.`;
    case 'fewer':
      return `Lots cover ${count(covered)} of your ${sharesText(shares)}.`;
    default:
      return `Lots have ${count(covered - shares)} more ${
        count(covered - shares) === '1' ? 'share' : 'shares'
      } than you hold. If you sold some, update them here.`;
  }
}

const lotsText = n => `${n} ${n === 1 ? 'lot' : 'lots'}`;

// What the last paste did.
function PasteResult({ paste: { before, after, changes, kept, skipped }, onUndo }) {
  return (
    <>
      {changes.length === 0 && <div>No lots added.</div>}
      {changes.map(({ ticker, was, now }) => (
        <div key={ticker}>
          {ticker}: {was > 0 ? `${lotsText(was)} replaced with ${now}.` : `${lotsText(now)} added.`}
        </div>
      ))}
      {kept.map(ticker => (
        <div key={ticker} style={{ color: C.warning }}>
          {ticker}: not changed, because a row can&apos;t be read.
        </div>
      ))}
      {skipped.length > 0 && (
        <div style={{ color: C.warning }}>
          Not added:
          {skipped.map(({ line, reason }, i) => (
            <div key={i} style={{ overflowWrap: 'anywhere' }}>
              {line} ({reason})
            </div>
          ))}
        </div>
      )}
      {before !== after && (
        <button type="button" style={LINK} onClick={onUndo}>
          Undo
        </button>
      )}
    </>
  );
}

function Lots({ S, ticker, lots, onEdit, onDelete }) {
  const cell = { ...S.td, padding: '10px 6px', textAlign: 'right' };
  const amount = (label, text) => (
    <td role="cell" style={cell}>
      <span className="sd-cell-label" style={MUTED}>
        {label}
      </span>
      <span style={{ whiteSpace: 'nowrap' }}>{text}</span>
    </td>
  );
  return (
    <div style={S.tableWrap}>
      <table
        role="table"
        aria-label={`${ticker} lots`}
        className="sd-history"
        style={{ ...S.table, fontVariantNumeric: 'tabular-nums' }}
      >
        <thead role="rowgroup">
          <tr role="row">
            {['Bought', 'Shares', 'Cost per share', 'Total cost', 'Change'].map((h, i) => (
              <th
                key={h}
                role="columnheader"
                scope="col"
                style={{ ...S.th, padding: '8px 6px', textAlign: i > 0 ? 'right' : 'left' }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {lots.map((lot, i) => (
            <tr key={i} role="row">
              <th
                role="rowheader"
                scope="row"
                style={{ ...cell, textAlign: 'left', fontWeight: 600, color: C.onSurface }}
              >
                {fmt.day(lot.bought)}
              </th>
              {amount('Shares', count(lot.shares))}
              {amount('Cost per share', dollars(lot.cost / lot.shares))}
              {amount('Total cost', dollars(lot.cost))}
              <td role="cell" style={{ ...cell, paddingTop: 0, paddingBottom: 0 }}>
                <button
                  type="button"
                  aria-label={`Edit ${naming(ticker, lot)}`}
                  style={{ ...LINK, marginRight: 12 }}
                  onClick={() => onEdit(lot)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  id={`delete-lot-${ticker}-${i}`}
                  aria-label={`Delete ${naming(ticker, lot)}`}
                  style={{ ...LINK, color: C.negativeText }}
                  onClick={() => onDelete(lot, i)}
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// What was paid for the shares in the taxable account. `held` is its { [ticker]: shares }, and
// `asking` is true when an imported plan had no lots and these may not belong to its holdings.
// `pasted` is what the last paste did, until lots change again.
export default function PurchaseLots({
  S,
  lots,
  held,
  today,
  asking,
  onChange,
  onAnswer,
  pasted,
  onPaste,
}) {
  const [draft, setDraft] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [editing, setEditing] = useState(null); // { ticker, lot } being changed
  const [message, setMessage] = useState('');
  const heading = useRef(null);
  // Deleting or importing can remove the lot being edited; what was typed then adds a new one.
  const replacing = editing && lots[editing.ticker]?.includes(editing.lot) ? editing : null;

  const funds = [...new Set([...Object.keys(held), ...Object.keys(lots)])].map(ticker => {
    const shares = held[ticker] ?? 0;
    return { ticker, shares, compared: compareLots(lots[ticker], shares) };
  });
  const wrong = funds.filter(f => ['fewer', 'more'].includes(f.compared.status)).length;

  // Rendered first, so that focus can move to what is there afterwards.
  const thenFocus = (change, ...ids) => {
    flushSync(change);
    (ids.map(id => document.getElementById(id)).find(Boolean) ?? heading.current)?.focus();
  };
  const reset = (next = EMPTY) => {
    setDraft(next);
    setErrors({});
    setEditing(null);
  };
  const submit = e => {
    e.preventDefault();
    const { ticker, lot, errors: found } = readLot(draft, today);
    if (!lot) {
      const first = FIELDS.find(([key]) => found[key])[0];
      thenFocus(() => {
        setErrors(found);
        setMessage('');
      }, `lot-${first}`);
      return;
    }
    const rest = replacing ? withoutLot(lots, replacing.ticker, replacing.lot) : lots;
    thenFocus(
      () => {
        onChange(withLot(rest, ticker, lot));
        // The next lot is often of the same fund.
        reset(replacing ? EMPTY : { ...EMPTY, ticker });
        setMessage(
          `${replacing ? 'Saved' : 'Added'} ${count(lot.shares)} ${ticker} bought ${fmt.day(lot.bought)}.`
        );
      },
      replacing ? `lots-${ticker}` : 'lot-bought'
    );
  };
  const edit = (ticker, lot) =>
    thenFocus(() => {
      reset({
        ticker,
        bought: lot.bought,
        shares: String(lot.shares),
        cost: String(lot.cost),
      });
      setEditing({ ticker, lot });
      setMessage('');
    }, 'lot-bought');
  const remove = (ticker, lot, i) =>
    thenFocus(
      () => {
        onChange(withoutLot(lots, ticker, lot));
        setMessage(`Deleted ${naming(ticker, lot)}.`);
      },
      `delete-lot-${ticker}-${i}`,
      `delete-lot-${ticker}-${i - 1}`,
      `lots-${ticker}`
    );

  const paste = text => {
    const read = parseLots(text, today);
    const { lots: after, changes, kept } = pasteLots(lots, read);
    setMessage('');
    onPaste({ before: lots, after, changes, kept, skipped: read.skipped });
  };

  const button = { ...S.btn, width: 'auto', padding: '10px 16px' };
  return (
    <div data-testid="purchase-lots" style={{ marginTop: 14 }}>
      {asking && (
        <div
          data-testid="lots-question"
          role="status"
          className="sd-noprint"
          style={{ ...S.staleBanner, marginBottom: 8 }}
        >
          <span>
            The plan you imported has no purchase lots. Keep the ones that were here only if its
            holdings are yours. Removing them can&apos;t be undone.
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" style={button} onClick={() => thenFocus(() => onAnswer(true))}>
              Keep my lots
            </button>
            <button type="button" style={button} onClick={() => thenFocus(() => onAnswer(false))}>
              Remove them
            </button>
          </div>
        </div>
      )}
      <details>
        <summary
          ref={heading}
          style={{
            cursor: 'pointer',
            fontSize: 14,
            minHeight: 44,
            padding: '12px 0',
            boxSizing: 'border-box',
            color: wrong > 0 ? C.warning : C.onSurfaceMuted,
          }}
        >
          {wrong === 0
            ? 'Purchase lots (optional)'
            : `Purchase lots: ${wrong} ${wrong === 1 ? "fund doesn't" : "funds don't"} match your shares`}
        </summary>
        <div style={{ ...MUTED, marginBottom: 12 }}>
          What you paid for these shares, as your broker reports it. Gains on the Trades tab are
          coming in a later update.
        </div>
        <form noValidate onSubmit={submit}>
          {/* One box per row on a phone, where a date needs the width. */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
              gap: 10,
            }}
          >
            {FIELDS.map(([key, label, props]) => (
              <div key={key}>
                <label style={S.label} htmlFor={`lot-${key}`}>
                  {label}
                </label>
                <input
                  id={`lot-${key}`}
                  type="text"
                  className="sd-input"
                  style={{ ...S.input, fontFamily: 'inherit', colorScheme: 'dark' }}
                  value={draft[key]}
                  aria-invalid={errors[key] ? true : undefined}
                  aria-describedby={errors[key] ? `lot-${key}-error` : undefined}
                  onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}
                  {...props}
                  {...(key === 'bought' && { max: today })}
                />
                {errors[key] && (
                  <div
                    id={`lot-${key}-error`}
                    style={{ fontSize: 13, color: C.warning, marginTop: 3 }}
                  >
                    {errors[key]}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 10 }}>
            <button type="submit" style={button}>
              {replacing ? 'Save lot' : 'Add lot'}
            </button>
            {replacing && (
              <button
                type="button"
                style={LINK}
                onClick={() => thenFocus(() => reset(), `lots-${replacing.ticker}`)}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
        <div
          role="status"
          data-testid="lot-message"
          style={{ ...MUTED, minHeight: 20, marginTop: 6 }}
        >
          {message}
        </div>
        <label style={{ ...S.label, marginTop: 8 }} htmlFor="paste-lots">
          Paste many lots
        </label>
        <textarea
          id="paste-lots"
          aria-describedby="paste-lots-help"
          placeholder="SPY,3/15/2019,40,11200"
          className="sd-input"
          style={{ ...S.input, height: 64, fontFamily: 'monospace', fontSize: 14 }}
          onPaste={e => paste(e.clipboardData.getData('text'))}
        />
        <div id="paste-lots-help" style={MUTED}>
          Rows of ticker, date (month first), shares and total cost. A paste replaces all the lots
          of each fund in it.
        </div>
        <div role="status" data-testid="lots-pasted" style={{ ...MUTED, marginTop: 6 }}>
          {pasted && (
            <PasteResult
              paste={pasted}
              onUndo={() => thenFocus(() => onChange(pasted.before), 'paste-lots')}
            />
          )}
        </div>
        {funds.map(({ ticker, shares, compared }) => (
          <div key={ticker} role="group" aria-label={`${ticker} lots`} style={{ marginTop: 14 }}>
            <div
              id={`lots-${ticker}`}
              tabIndex={-1}
              style={{ fontWeight: 600, color: C.onSurface, outline: 'none' }}
            >
              {ticker}
            </div>
            <div
              style={{
                fontSize: 13,
                color: ['fewer', 'more'].includes(compared.status) ? C.warning : C.onSurfaceMuted,
              }}
            >
              {comparison(compared, shares)}
            </div>
            {lots[ticker] && (
              <Lots
                S={S}
                ticker={ticker}
                lots={lots[ticker]}
                onEdit={lot => edit(ticker, lot)}
                onDelete={(lot, i) => remove(ticker, lot, i)}
              />
            )}
          </div>
        ))}
      </details>
    </div>
  );
}
