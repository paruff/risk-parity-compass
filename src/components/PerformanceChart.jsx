import Tooltip from './Tooltip';
import { fmt } from '../utils/finance';
import { C } from '../tokens';

// Told apart by width and dashes, not only by colour.
const LINE = {
  rebalanced: { stroke: C.primary, strokeWidth: 4, vectorEffect: 'non-scaling-stroke' },
  buyAndHold: {
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeDasharray: '6 4',
    vectorEffect: 'non-scaling-stroke',
  },
};

// A div, so that the print styles turn the dashed swatch black along with its line.
function Swatch({ name, line }) {
  return (
    <div
      style={{
        display: 'inline-block',
        marginRight: 6,
        verticalAlign: 'middle',
        color: C.onSurfaceStrong,
      }}
    >
      <svg width="24" height="8" aria-hidden="true" style={{ display: 'block' }}>
        <line data-line={name} x1="0" y1="4" x2="24" y2="4" {...line} />
      </svg>
    </div>
  );
}

export default function PerformanceChart({ S, perfData }) {
  if (perfData.dates.length <= 10) return null;
  const all = [...perfData.buyAndHold, ...perfData.rebalanced];
  const low = Math.min(...all);
  const span = Math.max(...all) - low || 1;
  const points = series => series.map((v, i) => `${i},${1 - (v - low) / span}`).join(' ');
  return (
    <div style={S.card}>
      <div style={S.cardTitle}>
        <Tooltip tip="Simulated cumulative return: rebalanced at your threshold vs buy-and-hold (no rebalancing).">
          Performance Simulation
        </Tooltip>
      </div>
      <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 12 }}>
        Rebalanced (solid) vs buy-and-hold (dashed) over {perfData.dates.length} trading days.
      </div>
      <div
        data-testid="performance-plot"
        style={{
          position: 'relative',
          height: 200,
          background: C.background,
          borderRadius: 6,
          padding: '12px 8px 24px 52px',
          color: C.onSurfaceStrong,
        }}
      >
        <svg
          viewBox={`0 0 ${Math.max(perfData.dates.length - 1, 1)} 1`}
          preserveAspectRatio="none"
          style={{ width: '100%', height: '100%', overflow: 'visible' }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map(y => (
            <line
              key={y}
              x1={0}
              y1={y}
              x2={perfData.dates.length - 1}
              y2={y}
              stroke="#1e293b"
              strokeWidth={0.005}
            />
          ))}
          {/* The dashed line is drawn last and thinner, so the solid one shows around it. */}
          <polyline
            data-line="rebalanced"
            points={points(perfData.rebalanced)}
            fill="none"
            {...LINE.rebalanced}
          />
          <polyline
            data-line="buy-and-hold"
            points={points(perfData.buyAndHold)}
            fill="none"
            {...LINE.buyAndHold}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            left: 4,
            top: 12,
            bottom: 24,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            fontSize: 12,
            color: C.onSurfaceMuted,
          }}
        >
          <span>{fmt.pct(Math.max(...perfData.rebalanced, ...perfData.buyAndHold) - 1)}</span>
          <span>+0%</span>
          <span>{fmt.pct(Math.min(...perfData.rebalanced, ...perfData.buyAndHold) - 1)}</span>
        </div>
      </div>
      <div
        data-testid="performance-legend"
        style={{
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          marginTop: 8,
          fontSize: 13,
          color: C.onSurfaceMuted,
        }}
      >
        <span>
          <Swatch name="rebalanced" line={LINE.rebalanced} />
          Rebalanced
        </span>
        <span>
          <Swatch name="buy-and-hold" line={LINE.buyAndHold} />
          Buy &amp; hold
        </span>
        <span style={{ marginLeft: 'auto' }}>
          Return: rebalanced {fmt.pct(perfData.rebalanced[perfData.rebalanced.length - 1] - 1)} vs
          B&H {fmt.pct(perfData.buyAndHold[perfData.buyAndHold.length - 1] - 1)}
        </span>
      </div>
    </div>
  );
}
