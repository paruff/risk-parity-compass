import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fmt } from '../utils/finance';
import { scaleOf, sinceFirst, steps } from '../utils/history';
import { C } from '../tokens';

const MUTED = { fontSize: 13, color: C.onSurfaceMuted };
const PART = { whiteSpace: 'nowrap' };
const LINK = {
  background: 'none',
  border: 'none',
  color: C.negativeText,
  cursor: 'pointer',
  fontSize: 14,
  minHeight: 44,
  minWidth: 44,
  padding: '6px 4px',
};

// Less than half a cent either way is no change, and never "-$0.00".
const isZero = dollars => Math.abs(dollars) < 0.005;
const signed = dollars =>
  isZero(dollars) ? fmt.usd(0) : `${dollars > 0 ? '+' : '−'}${fmt.usd(Math.abs(dollars))}`;
const colourOf = dollars =>
  isZero(dollars) ? C.onSurfaceSecondary : dollars > 0 ? C.positiveText : C.negativeText;

function reasonText(notSaving, noPrice) {
  switch (notSaving) {
    case 'loading':
      return 'Waiting for prices.';
    case 'unpriced':
      return `Nothing is saved while ${noPrice.join(', ')} ${noPrice.length > 1 ? 'have' : 'has'} no price.`;
    case 'example':
      return 'The example balances are never saved. Enter your own to start.';
    case 'question':
      return 'Nothing is saved until you say whether your typed balances are yours.';
    case 'empty':
      return 'Enter your shares, cash or balances to start.';
    default:
      return null;
  }
}

// One dot per saved value, placed by date. Hidden from screen readers: the table says it all.
function Chart({ all }) {
  const { low, high } = scaleOf(all.map(s => s.total));
  const [start, end] = [all[0], all.at(-1)].map(s => Date.parse(s.date));
  const points = all.map(({ date, total }) => ({
    date,
    x: ((Date.parse(date) - start) / (end - start)) * 100,
    y: ((high - total) / (high - low)) * 100,
  }));
  const ends = { ...MUTED, display: 'flex', justifyContent: 'space-between', gap: 12 };
  return (
    <div aria-hidden="true" data-part="chart" style={{ marginTop: 14 }}>
      <div style={MUTED}>{fmt.usd(high)}</div>
      <div
        style={{ borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.borderStrong}` }}
      >
        <div data-part="plot" style={{ position: 'relative', height: 140, margin: '0 5px' }}>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ position: 'absolute', width: '100%', height: '100%' }}
          >
            <polyline
              points={points.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={C.accent}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map(({ date, x, y }) => (
            <span
              key={date}
              data-part="dot"
              style={{
                position: 'absolute',
                left: `calc(${x}% - 4px)`,
                top: `calc(${y}% - 4px)`,
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: C.accent,
              }}
            />
          ))}
        </div>
      </div>
      <div style={MUTED}>{fmt.usd(low)}</div>
      <div style={ends}>
        <span>{fmt.day(all[0].date)}</span>
        <span style={{ textAlign: 'right' }}>{fmt.day(all.at(-1).date)}</span>
      </div>
    </div>
  );
}

function Summary({ last, whole }) {
  const direction = isZero(whole.change)
    ? 'No change'
    : `${whole.change > 0 ? 'Up' : 'Down'} ${fmt.usd(Math.abs(whole.change))}`;
  const line = (label, dollars) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, maxWidth: 380 }}>
      <span style={{ color: C.onSurfaceMuted }}>{label}</span>{' '}
      <span style={{ ...PART, color: colourOf(dollars) }}>{signed(dollars)}</span>
    </div>
  );
  return (
    <div style={{ fontSize: 14, lineHeight: 1.6, color: C.onSurfaceSecondary }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.onSurfaceStrong }}>
        {fmt.usd(last.total)} on {fmt.day(last.date)}
      </div>
      <div>
        {direction} since {fmt.day(whole.date)}
      </div>
      {line('From prices', whole.fromPrices)}
      {line('From changes to your holdings', whole.fromHoldings)}
      <div style={MUTED}>
        Changes to your holdings include deposits, withdrawals, trades and dividends.
      </div>
    </div>
  );
}

function Table({ S, all, onDelete }) {
  const right = { textAlign: 'right' };
  const cell = { ...S.td, padding: '10px 6px', ...right };
  const amount = (label, dollars) => (
    <td role="cell" style={{ ...cell, ...(dollars !== null && { color: colourOf(dollars) }) }}>
      <span className="sd-cell-label" style={MUTED}>
        {label}
      </span>
      <span style={PART}>{dollars === null ? '–' : signed(dollars)}</span>
    </td>
  );
  return (
    <div data-part="table" style={S.tableWrap}>
      <table
        role="table"
        aria-label="Every saved value"
        className="sd-history"
        style={{ ...S.table, fontVariantNumeric: 'tabular-nums' }}
      >
        <thead role="rowgroup">
          <tr role="row">
            {['Date', 'Total', 'Change', 'From prices', 'From holdings', 'Delete'].map((h, i) => (
              <th
                key={h}
                role="columnheader"
                scope="col"
                style={{ ...S.th, padding: '8px 6px', ...(i > 0 && right) }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {[...all].reverse().map(s => (
            <tr key={s.date} role="row">
              <th
                role="rowheader"
                scope="row"
                style={{ ...cell, textAlign: 'left', fontWeight: 600, color: C.onSurface }}
              >
                {fmt.day(s.date)}
              </th>
              <td role="cell" style={cell}>
                <span className="sd-cell-label" style={MUTED}>
                  Total
                </span>
                <span style={PART}>{fmt.usd(s.total)}</span>
              </td>
              {amount('Change', s.change)}
              {amount('From prices', s.fromPrices)}
              {amount('From holdings', s.fromHoldings)}
              <td role="cell" style={{ ...cell, paddingTop: 0, paddingBottom: 0 }}>
                <button
                  type="button"
                  id={`delete-value-${s.date}`}
                  aria-label={`Delete the value for ${fmt.day(s.date)}`}
                  style={LINK}
                  onClick={() => onDelete(s.date)}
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

const extent = ({ values }) =>
  `${values.length} ${values.length === 1 ? 'value' : 'values'}, latest ${fmt.day(values.at(-1).date)}`;

// The total on each date the app was used, and what changed it.
export default function ValueHistory({
  S,
  history,
  fileHistory,
  onKeep,
  onUseFile,
  notSaving,
  noPrice,
  onResume,
  onDelete,
  onDeleteAll,
}) {
  const [confirming, setConfirming] = useState(false);
  const title = useRef(null);
  const all = steps(history.values);
  const last = all.at(-1);
  const reason = reasonText(notSaving, noPrice);
  const button = { ...S.btn, width: 'auto', padding: '10px 16px' };

  // Rendered first, so that focus can move to what is there afterwards.
  const thenFocus = (change, id) => {
    flushSync(change);
    (document.getElementById(id) ?? title.current)?.focus();
  };
  const remove = date => {
    const i = all.findIndex(s => s.date === date);
    const next = all[i - 1] ?? all[i + 1]; // the row below in the table, or else the one above
    thenFocus(() => onDelete(date), `delete-value-${next?.date}`);
  };

  return (
    <div style={S.card} data-testid="value-history">
      <div ref={title} tabIndex={-1} style={{ ...S.cardTitle, outline: 'none' }}>
        Value over time
      </div>
      {fileHistory && (
        <div style={{ ...S.staleBanner, marginBottom: 12 }} role="status" className="sd-noprint">
          <div>
            <div>
              This browser and the plan you imported each have a value history. Choose which one to
              keep: they can&apos;t be combined. Nothing is saved until you do.
            </div>
            <div style={{ marginTop: 6 }}>
              This browser: {history.values.length > 0 ? extent(history) : 'none'}
            </div>
            <div>The file: {extent(fileHistory)}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" style={button} onClick={() => thenFocus(onKeep)}>
              Keep this browser&apos;s
            </button>
            <button type="button" style={button} onClick={() => thenFocus(onUseFile)}>
              Use the file&apos;s
            </button>
          </div>
        </div>
      )}
      {history.paused && !fileHistory && (
        <div style={{ ...S.staleBanner, marginBottom: 12 }} role="status" className="sd-noprint">
          <span>Saving is paused, because you loaded a scenario or imported a plan.</span>
          <button type="button" style={button} onClick={() => thenFocus(onResume)}>
            These are my holdings
          </button>
        </div>
      )}
      {all.length === 0 && !reason && <div style={MUTED}>Nothing is saved yet.</div>}
      {all.length === 1 && (
        <div style={{ fontSize: 14, color: C.onSurfaceSecondary }}>
          Saved {fmt.usd(last.total)} on {fmt.day(last.date)}. The next value is saved when you come
          back after a price update.
        </div>
      )}
      {all.length > 1 && (
        <>
          <Summary last={last} whole={sinceFirst(history.values)} />
          <Chart all={all} />
          <div style={{ ...MUTED, marginTop: 6 }}>
            Lines join the dates you used the app. They don&apos;t show what happened in between.
          </div>
        </>
      )}
      {/* With values on screen, waiting for prices needs no mention. */}
      {reason && (all.length === 0 || notSaving !== 'loading') && (
        <div style={{ ...MUTED, marginTop: all.length > 0 ? 8 : 0 }}>{reason}</div>
      )}
      {all.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary
            style={{ ...MUTED, cursor: 'pointer', minHeight: 44, lineHeight: '44px', fontSize: 14 }}
          >
            Show every saved value
          </summary>
          <Table S={S} all={all} onDelete={remove} />
          {confirming ? (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={MUTED}>This can&apos;t be undone.</span>
              <button
                type="button"
                style={LINK}
                onClick={() => {
                  setConfirming(false);
                  thenFocus(onDeleteAll);
                }}
              >
                Yes, delete all {all.length}
              </button>
              <button
                type="button"
                id="keep-values"
                style={{ ...LINK, color: C.accent }}
                onClick={() => thenFocus(() => setConfirming(false), 'delete-values')}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              id="delete-values"
              style={LINK}
              onClick={() => thenFocus(() => setConfirming(true), 'keep-values')}
            >
              Delete all
            </button>
          )}
        </details>
      )}
    </div>
  );
}
