import { useState } from 'react';
import { CASH, fmt } from '../utils/finance';
import { getTemplate } from '../utils/portfolios';
import { isSet, setWeight, totalOf } from '../utils/target';
import { C } from '../tokens';

// Why the weights can't be used yet, or null when they can or none is filled in.
export function whyIncomplete(target, tickers) {
  if (!isSet(target)) return null;
  const { complete, missing, text } = totalOf(target, tickers);
  if (complete) return null;
  if (missing.length === 0) return `${text} in My target.`;
  return `${missing.join(', ')} ${missing.length > 1 ? 'need' : 'needs'} a weight in My target.`;
}

const line = target => {
  if (!isSet(target)) return 'Equal risk, worked out each time you run the analysis';
  if (target.source === 'own') return 'Your own weights';
  if (target.source === 'equal-risk' && target.setOn) {
    return `Equal risk, suggested on ${fmt.day(target.setOn)} from ${target.lookback} of prices`;
  }
  const template = target.source === 'template' && getTemplate(target.templateId);
  return template ? `${template.name}, as published by the template` : null;
};

// A secondary action: text with no background (DESIGN.md).
const textButton = {
  background: 'none',
  border: 'none',
  color: C.focus,
  minHeight: 44,
  padding: '10px 8px',
  fontSize: 15,
  fontWeight: 600,
  fontFamily: 'inherit',
  cursor: 'pointer',
};

// One decimal, or two where a cash target leaves odd hundredths.
const percent = weight => `${(weight * 100).toFixed(2).replace(/0$/, '')}%`;

function Box({ S, ticker, label = ticker, weight, suggested, onWeight }) {
  const [draft, setDraft] = useState(null); // text while typing, so "33." can become "33.5"
  const saved = weight == null ? '' : Math.round(weight * 10000) / 100;
  return (
    <li style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
      <label
        htmlFor={`target-${ticker}`}
        style={{ fontFamily: 'monospace', fontWeight: 600, minWidth: 64, lineHeight: '44px' }}
      >
        {label}
      </label>
      {/* A suggestion that wraps stays under its own box, not under the next fund's name. */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, flex: 1 }}>
        <input
          id={`target-${ticker}`}
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step={0.01}
          aria-label={`${label} target, percent`}
          placeholder="0"
          className="sd-input"
          style={{ ...S.input, width: 120 }}
          value={draft ?? saved}
          onChange={e => {
            const text = e.target.value;
            setDraft(text);
            // A number that can't be a weight leaves the box unfilled, not at the last keystroke's.
            onWeight(ticker, setWeight(undefined, ticker, text) ? text : '');
          }}
          onBlur={() => setDraft(null)}
        />
        <span aria-hidden="true" style={{ color: C.onSurfaceMuted }}>
          %
        </span>
        {suggested !== undefined && (
          <span style={{ color: C.onSurfaceSecondary }}>
            suggested <strong data-testid={`suggested-${ticker}`}>{percent(suggested)}</strong>
          </span>
        )}
      </div>
    </li>
  );
}

// "My target": one box for each fund in the ticker list, and one for cash.
export default function TargetEditor({ S, tickers, target, onWeight, suggestion }) {
  const funds = [...new Set(tickers)].filter(t => t !== CASH);
  const source = line(target);
  return (
    <div className="sd-card" style={S.card} data-testid="my-target">
      <h2 style={{ ...S.cardTitle, margin: 0, marginBottom: 4 }}>My target</h2>
      {source && (
        <div
          data-testid="target-source"
          style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 12 }}
        >
          {source}
        </div>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {[...funds, CASH].map(t => (
          <Box
            key={t}
            S={S}
            ticker={t}
            label={t === CASH ? 'Cash' : t}
            weight={target?.weights[t]}
            suggested={suggestion.shown?.weights?.[t]}
            onWeight={onWeight}
          />
        ))}
      </ul>
      {isSet(target) && (
        <div role="status" data-testid="target-total" style={{ fontWeight: 600 }}>
          Total {totalOf(target, funds).text}
        </div>
      )}
      {suggestion.shown?.weights ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <button type="button" style={textButton} onClick={suggestion.accept}>
            Use these weights
          </button>
          <button type="button" style={textButton} onClick={suggestion.cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          style={{ ...textButton, marginTop: 8, ...(funds.length === 0 ? S.btnDisabled : {}) }}
          disabled={funds.length === 0}
          onClick={suggestion.ask}
        >
          Suggest equal-risk weights
        </button>
      )}
      {suggestion.shown?.problem && (
        <div
          role="alert"
          data-testid="suggestion-problem"
          style={{ fontSize: 13, color: C.warning, marginTop: 4 }}
        >
          {suggestion.shown.problem}
        </div>
      )}
    </div>
  );
}
