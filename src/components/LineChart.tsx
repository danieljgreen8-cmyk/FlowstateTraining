import { useRef, useState } from 'react';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  /** Secondary encoding so identity never rests on colour alone. */
  dashed?: boolean;
  shape?: 'circle' | 'square';
  /** y by x-index; null = no value at that x. */
  values: (number | null)[];
}

interface LineChartProps {
  title: string;
  xLabels: string[];
  series: ChartSeries[];
  unit?: string;
  yMin?: number;
  yMax?: number;
  format?: (v: number) => string;
  height?: number;
}

const W = 340;
const PAD = { l: 34, r: 40, t: 10, b: 22 };

/** Legend / tooltip key: a short stroke drawn with the series' own dash and marker. */
function SeriesKey({ s }: { s: ChartSeries }) {
  return (
    <svg className="k" width="22" height="10" viewBox="0 0 22 10" aria-hidden="true">
      <line x1="1" x2="21" y1="5" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinecap="round" />
      {s.shape === 'square' ? <rect x="8" y="2" width="6" height="6" rx="1" fill={s.color} /> : <circle cx="11" cy="5" r="3" fill={s.color} />}
    </svg>
  );
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

/**
 * Line chart: one shared y-axis, ≥2 series get a legend and end-of-line
 * labels, a crosshair readout on touch/hover, and a table view toggle so no
 * value is reachable only through colour or hover.
 */
export function LineChart({ title, xLabels, series, unit = '', yMin, yMax, format = (v) => String(v), height = 170 }: LineChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const H = height;

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const { lo, hi, ticks } = (() => {
    let lo = yMin ?? Math.min(...all);
    let hi = yMax ?? Math.max(...all);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1, ticks: [] as number[] };
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.1;
    if (yMin === undefined) lo -= pad;
    if (yMax === undefined) hi += pad;
    return { lo, hi, ticks: niceTicks(lo, hi) };
  })();

  const n = xLabels.length;
  const x = (i: number) => PAD.l + (n <= 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (n - 1));
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);

  if (all.length === 0) {
    return <div className="empty small">No data yet for {title.toLowerCase()}.</div>;
  }

  const onMove = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };

  const xTickEvery = Math.max(1, Math.ceil(n / 6));
  const multi = series.length > 1;

  return (
    <div className="stack">
      {multi && (
        <div className="legend" aria-hidden="true">
          {series.map((s) => (
            <span key={s.key}><SeriesKey s={s} />{s.label}</span>
          ))}
        </div>
      )}
      <div className="chart">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${title} chart. Use the table view for exact values.`}
          onPointerMove={(e) => onMove(e.clientX)}
          onPointerDown={(e) => onMove(e.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          <g className="grid">
            {ticks.map((t) => <line key={t} x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />)}
          </g>
          <g className="axis">
            {ticks.map((t) => (
              <text key={t} x={PAD.l - 6} y={y(t) + 4} textAnchor="end">{format(t)}</text>
            ))}
            {xLabels.map((l, i) => (i % xTickEvery === 0 || i === n - 1 ? <text key={i} x={x(i)} y={H - 4} textAnchor="middle">{l}</text> : null))}
          </g>
          {series.map((s) => {
            // Break the line at gaps only within a series' own points.
            const pts = s.values.map((v, i) => (v === null ? null : ([x(i), y(v)] as const))).filter((p): p is readonly [number, number] => p !== null);
            const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
            const lastIdx = s.values.reduce<number>((acc, v, i) => (v !== null ? i : acc), -1);
            const last = s.values[lastIdx];
            return (
              <g key={s.key}>
                <path className="series" d={d} stroke={s.color} strokeDasharray={s.dashed ? '5 4' : undefined} />
                {s.values.map((v, i) =>
                  v === null ? null : s.shape === 'square' ? (
                    <rect key={i} className="marker" x={x(i) - 4} y={y(v) - 4} width={8} height={8} rx={1.5} fill={s.color} />
                  ) : (
                    <circle key={i} className="marker" cx={x(i)} cy={y(v)} r={4} fill={s.color} />
                  ),
                )}
                {last !== null && last !== undefined && (
                  <text className="label" x={x(lastIdx) + 8} y={y(last) + 4}>{format(last)}</text>
                )}
              </g>
            );
          })}
          {hover !== null && <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} />}
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: `${Math.min(Math.max((x(hover) / W) * 100, 15), 70)}%` }}>
            <div className="faint xsmall">{xLabels[hover]}</div>
            {series.map((s) => {
              const v = s.values[hover];
              return v === null || v === undefined ? null : (
                <div key={s.key} className="num">
                  <SeriesKey s={s} />
                  <strong>{format(v)}{unit}</strong> <span className="faint">{s.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setShowTable((v) => !v)}>
        {showTable ? 'Hide table' : 'Show table'}
      </button>
      {showTable && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Session</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr>
            </thead>
            <tbody>
              {xLabels.map((l, i) => (
                <tr key={i}>
                  <td>{l}</td>
                  {series.map((s) => <td key={s.key}>{s.values[i] === null || s.values[i] === undefined ? '–' : `${format(s.values[i]!)}${unit}`}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
