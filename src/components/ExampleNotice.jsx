import { fmt } from '../utils/finance';

export const keepButtonId = account => `keep-example-${account}`;

// Asks whether typed balances that match the app's starting examples are really the user's.
// There is no Dismiss: the total is in doubt until each one is answered.
export default function ExampleNotice({ S, accounts, amounts, onAnswer }) {
  if (accounts.length === 0) return null;
  const button = { ...S.btn, width: 'auto', padding: '10px 16px', minHeight: 44 };
  const [question, reason] =
    accounts.length > 1
      ? [
          'Are these balances yours?',
          'They match the examples this app starts with, and they count toward your total.',
        ]
      : [
          'Is this balance yours?',
          'It matches the example this app starts with, and it counts toward your total.',
        ];
  return (
    <div
      style={{ ...S.staleBanner, display: 'block' }}
      role="status"
      data-testid="example-notice"
      className="sd-noprint"
    >
      <strong>{question}</strong> {reason}
      {accounts.map(account => (
        <div
          key={account}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}
        >
          <span style={{ flex: '1 1 220px' }}>
            {account}: {fmt.usd(amounts[account])}
          </span>
          <button
            type="button"
            id={keepButtonId(account)}
            aria-label={`Keep ${fmt.usd(amounts[account])} in ${account}`}
            style={button}
            onClick={() => onAnswer(account, true)}
          >
            Keep
          </button>
          <button
            type="button"
            aria-label={`Set to $0 in ${account}`}
            style={button}
            onClick={() => onAnswer(account, false)}
          >
            Set to $0
          </button>
        </div>
      ))}
    </div>
  );
}
