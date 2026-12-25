// Says that some saved data could not be read, and offers the original.
export default function DamageNotice({ S, damage, onDownload, onDismiss }) {
  if (!damage) return null;
  const button = { ...S.btn, width: 'auto', padding: '10px 16px' };
  return (
    <div style={S.staleBanner} role="status" data-testid="damage-notice" className="sd-noprint">
      <span>
        Some data saved in this browser was damaged: {damage.parts.join(', ')}. The app kept what it
        could read and used defaults for the rest, so check your numbers.
      </span>
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={button} onClick={onDownload}>
          Download the original
        </button>
        <button type="button" style={button} onClick={onDismiss}>
          Dismiss
        </button>
      </span>
    </div>
  );
}
