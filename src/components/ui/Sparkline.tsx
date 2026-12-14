import { useId } from 'react';

export interface SparklineSeries {
  values: number[];
  color: string;
  fill?: boolean;
}

/**
 * Ultra-lightweight responsive SVG sparkline (zero GPU canvas reallocation overhead).
 * Supports single-series (CPU %) or dual-series (Network Rx/Tx) with subtle area gradient.
 */
export function Sparkline({
  series,
  maxValue,
  height = 52,
  ariaLabel,
}: {
  series: SparklineSeries[];
  maxValue?: number;
  height?: number;
  ariaLabel?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const width = 260;
  const padY = 4;
  const plotH = height - padY * 2;

  const allValues = series.flatMap((s) => s.values);
  const computedMax =
    maxValue ?? Math.max(1024, ...allValues, 1);
  const effectiveMax = Math.max(computedMax, 1);

  const buildPath = (vals: number[]) => {
    const count = Math.max(vals.length, 2);
    const padded = vals.length >= 2 ? vals : [0, vals[0] ?? 0];
    const stepX = width / (count - 1);
    const pts = padded.map((v, idx) => {
      const clamped = Math.max(0, Math.min(effectiveMax, v));
      const x = idx * stepX;
      const y = padY + plotH - (clamped / effectiveMax) * plotH;
      return [x, y] as const;
    });

    const line = pts
      .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${width},${height} L0,${height} Z`;
    return { line, area };
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full block overflow-visible"
      style={{ height }}
      role="img"
      aria-label={ariaLabel ?? '实时趋势图'}
    >
      <defs>
        {series.map((s, idx) =>
          s.fill ? (
            <linearGradient
              key={idx}
              id={`spark-${uid}-${idx}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={s.color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
            </linearGradient>
          ) : null
        )}
      </defs>

      {/* Subtle baseline & mid grid */}
      <line
        x1={0}
        y1={height - 1}
        x2={width}
        y2={height - 1}
        stroke="var(--pc-divider)"
        strokeWidth="1"
      />
      <line
        x1={0}
        y1={padY + plotH / 2}
        x2={width}
        y2={padY + plotH / 2}
        stroke="var(--pc-divider)"
        strokeWidth="0.75"
        strokeDasharray="3 3"
      />

      {series.map((s, idx) => {
        const { line, area } = buildPath(s.values);
        return (
          <g key={idx}>
            {s.fill && <path d={area} fill={`url(#spark-${uid}-${idx})`} />}
            <path
              d={line}
              fill="none"
              stroke={s.color}
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}
    </svg>
  );
}
