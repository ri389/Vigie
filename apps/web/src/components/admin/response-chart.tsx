import { buildChart, type ChartPoint } from '@/lib/chart';

const tickTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const tickDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

/** Static SVG line chart: rendered on the server, no client-side library. */
export function ResponseChart({
  points,
  from,
  to,
  xTicks,
  label,
}: {
  points: ChartPoint[];
  from: Date;
  to: Date;
  xTicks: number;
  label: string;
}) {
  const chart = buildChart(points, { from, to, xTickCount: xTicks });
  const showDays = to.getTime() - from.getTime() > 2 * 86_400_000;

  return (
    <figure>
      <svg viewBox="0 0 720 240" role="img" aria-label={label} className="w-full overflow-visible">
        {chart.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={chart.plot.left}
              x2={chart.plot.right}
              y1={tick.y}
              y2={tick.y}
              className="stroke-rule"
              strokeWidth={1}
            />
            <text
              x={chart.plot.left - 8}
              y={tick.y}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted text-[11px] tabular"
            >
              {Math.round(tick.value)} ms
            </text>
          </g>
        ))}
        {chart.xTicks.map((tick) => (
          <text
            key={tick.at.getTime()}
            x={tick.x}
            y={chart.plot.bottom + 18}
            textAnchor="middle"
            className="fill-muted text-[11px]"
          >
            {showDays ? tickDay.format(tick.at) : tickTime.format(tick.at)}
          </text>
        ))}
        <path
          d={chart.p95Path}
          fill="none"
          className="stroke-warn"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <path
          d={chart.avgPath}
          fill="none"
          className="stroke-ink"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {chart.p95Dots.map((dot) => (
          <circle
            key={`p95-${String(dot.x)}`}
            cx={dot.x}
            cy={dot.y}
            r={2.5}
            className="fill-warn"
          />
        ))}
        {chart.avgDots.map((dot) => (
          <circle key={`avg-${String(dot.x)}`} cx={dot.x} cy={dot.y} r={3} className="fill-ink" />
        ))}
        {chart.empty && (
          <text
            x={(chart.plot.left + chart.plot.right) / 2}
            y={(chart.plot.top + chart.plot.bottom) / 2}
            textAnchor="middle"
            className="fill-muted text-sm"
          >
            Aucune vérification réussie sur cette période
          </text>
        )}
      </svg>
      <figcaption className="text-muted mt-2 flex gap-6 text-sm">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="bg-ink inline-block h-0.5 w-5" /> Moyenne
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="border-warn inline-block w-5 border-t-2 border-dashed"
          />{' '}
          95e centile
        </span>
        <span>Heures en UTC</span>
      </figcaption>
    </figure>
  );
}
