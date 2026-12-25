import { CASH, fmt } from '../utils/finance';

const count = n => n.toLocaleString('en-US', { maximumFractionDigits: 4 });

function reason({ cells, pasted }) {
  if (pasted) return 'you pasted holdings';
  const [{ ticker, was, now }] = cells;
  return ticker === CASH
    ? `cash changed from ${fmt.usd(was)} to ${fmt.usd(now)}`
    : `${ticker} changed from ${count(was)} to ${count(now)} shares`;
}

// Says when an edit made an account's value jump. The wrapper is always present so that screen
// readers announce what appears in it, and sticks so it is seen from the last account too.
export default function JumpWarning({ S, jump, onUndo, onDismiss }) {
  const button = { ...S.btn, width: 'auto', padding: '10px 16px' };
  return (
    <div
      role="status"
      data-testid="jump-warning"
      className="sd-noprint"
      style={{ position: 'sticky', top: 0, zIndex: 5 }}
    >
      {jump && (
        <div style={S.staleBanner}>
          <div>
            {jump.accounts.map(({ account, before, after }) => (
              <div key={account}>
                {account} went from {fmt.usd(before)} to {fmt.usd(after)} when {reason(jump)}.
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={button} onClick={onUndo}>
              Undo
            </button>
            <button type="button" style={button} onClick={onDismiss}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
