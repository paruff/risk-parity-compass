import { useState } from 'react';
import { fmt } from '../utils/finance';
import { C } from '../tokens';

// A price for a holding the app has none for. `typed` is { price, enteredAt } or undefined.
export default function PriceBox({ S, account, ticker, typed, onChange }) {
  const [draft, setDraft] = useState(null); // text while typing, so "0" can become "0.5"
  return (
    <label style={{ display: 'block', fontSize: 13, color: C.onSurfaceMuted, marginTop: 6 }}>
      Price per share
      <input
        type="number"
        min={0}
        step={0.01}
        aria-label={`Price per share for ${ticker} in ${account}`}
        className="sd-input"
        style={{ ...S.input, marginTop: 4 }}
        value={draft ?? typed?.price ?? ''}
        onChange={e => {
          setDraft(e.target.value);
          onChange(ticker, parseFloat(e.target.value));
        }}
        onBlur={() => setDraft(null)}
      />
      {typed && `Your price${typed.enteredAt ? `, entered ${fmt.day(typed.enteredAt)}` : ''}`}
    </label>
  );
}
