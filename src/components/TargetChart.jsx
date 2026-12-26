import { chartTop, fmt } from '../utils/finance';
import { C } from '../tokens';

const colourOf = gap => (gap === null ? C.onSurfaceMuted : gap > 0 ? C.negative : C.positive);

function gapText({ weight, target, gap }) {
  if (weight === null) return 'No price';
  if (target === null) return 'No target';
  const points = (Math.abs(gap) * 100).toFixed(1);
  if (points === '0.0') return 'On target';
  return `${points} points ${gap > 0 ? 'over' : 'under'}`;
}

function Key({ children, ...swatch }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span style={{ width: 10, height: 10, borderRadius: 2, ...swatch }} />
      {children}
    </span>
  );
}

// The target, edged with the card's colour so that it shows on either bar colour.
const LINE = {
  boxSizing: 'border-box',
  width: 4,
  background: C.onSurfaceStrong,
  border: `solid ${C.surface}`,
  borderWidth: '0 1px',
};

function Row({ row, top }) {
  const { name, weight, target, past } = row;
  const across = share => `${(share / top) * 100}%`;
  return (
    <li>
      <div
        data-part="text"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 12,
          fontSize: 14,
          color: C.onSurfaceSecondary,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span style={{ minWidth: 48, fontWeight: 600, color: C.onSurface }}>{name}</span>
        {weight !== null && <span>{fmt.pct(weight)}</span>}
        {weight !== null && target !== null && (
          <span style={{ color: C.onSurfaceMuted }}>target {fmt.pct(target)}</span>
        )}
        <span style={{ marginLeft: 'auto' }}>
          {gapText(row)}
          {past && (
            <span role="img" aria-label="past your trade trigger" style={{ color: C.warning }}>
              {' '}
              ⚠
            </span>
          )}
        </span>
      </div>
      {weight !== null && (
        <div
          aria-hidden="true"
          data-part="track"
          style={{ position: 'relative', height: 16, marginTop: 3 }}
        >
          <div
            data-part="bar"
            style={{
              position: 'absolute',
              left: 0,
              top: 2,
              height: 12,
              width: across(weight),
              background: colourOf(row.gap),
              borderRadius: 2,
              transition: 'width 0.6s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          {target !== null && (
            <div
              data-part="target"
              style={{
                ...LINE,
                position: 'absolute',
                left: `clamp(0px, calc(${across(target)} - 2px), calc(100% - 4px))`,
                height: 16,
              }}
            />
          )}
        </div>
      )}
    </li>
  );
}

// Current weight against target for every row of targetRows, on one shared scale.
// `untargeted` is 'typed' or 'example' when the rows include such a balance.
export default function TargetChart({ rows, threshold, untargeted }) {
  const top = chartTop(rows);
  return (
    <div data-testid="target-chart">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px 14px',
          fontSize: 13,
          color: C.onSurfaceMuted,
          marginBottom: 12,
        }}
      >
        <Key background={C.positive}>under target</Key>
        <Key background={C.negative}>over target</Key>
        <Key {...LINE} height={14} borderRadius={0}>
          target
        </Key>
        <span>⚠ past your {fmt.pct(threshold)} trade trigger</span>
      </div>
      <ul
        role="list"
        style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}
      >
        {rows.map(row => (
          <Row key={row.name} row={row} top={top} />
        ))}
      </ul>
      <div
        aria-hidden="true"
        data-testid="chart-scale"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          borderTop: `1px solid ${C.border}`,
          marginTop: 8,
          paddingTop: 3,
          fontSize: 12,
          color: C.onSurfaceMuted,
        }}
      >
        <span>0%</span>
        <span>{Math.round(top * 100)}%</span>
      </div>
      {untargeted && (
        <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginTop: 10 }}>
          {`The app doesn't know what ${untargeted === 'example' ? 'an example' : 'a typed'} balance is invested in, so it has no target.`}
        </div>
      )}
    </div>
  );
}
