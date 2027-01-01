import { useState } from 'react';
import { CASH } from '../utils/finance';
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
  const template = target.source === 'template' && getTemplate(target.templateId);
  return template ? `${template.name}, as published by the template` : null;
};

function Box({ S, ticker, label = ticker, weight, onWeight }) {
  const [draft, setDraft] = useState(null); // text while typing, so "33." can become "33.5"
  const saved = weight == null ? '' : Math.round(weight * 10000) / 100;
  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
      <label
        htmlFor={`target-${ticker}`}
        style={{ fontFamily: 'monospace', fontWeight: 600, minWidth: 64 }}
      >
        {label}
      </label>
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
    </li>
  );
}

// "My target": one box for each fund in the ticker list, and one for cash.
export default function TargetEditor({ S, tickers, target, onWeight }) {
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
            onWeight={onWeight}
          />
        ))}
      </ul>
      {isSet(target) && (
        <div role="status" data-testid="target-total" style={{ fontWeight: 600 }}>
          Total {totalOf(target, funds).text}
        </div>
      )}
    </div>
  );
}
