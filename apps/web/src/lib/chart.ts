/**
 * Geometry of the response time chart, rendered as static SVG on the server.
 * Pure functions: scales, ticks and line paths are unit tested.
 */

export interface ChartPoint {
  at: Date;
  avg: number | null;
  p95: number | null;
}

export interface ChartLayout {
  width: number;
  height: number;
  padding: { top: number; right: number; bottom: number; left: number };
}

export const DEFAULT_LAYOUT: ChartLayout = {
  width: 720,
  height: 240,
  padding: { top: 12, right: 12, bottom: 28, left: 56 },
};

export interface ChartModel {
  empty: boolean;
  maxY: number;
  avgPath: string;
  p95Path: string;
  /** Points without a neighbor: a path cannot show them, so they are drawn as dots. */
  avgDots: { x: number; y: number }[];
  p95Dots: { x: number; y: number }[];
  yTicks: { value: number; y: number }[];
  xTicks: { at: Date; x: number }[];
  plot: { left: number; top: number; right: number; bottom: number };
}

/** Smallest "nice" number (1, 2 or 5 times a power of ten) greater than or equal to value. */
export function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) {
    if (step * magnitude >= value) return step * magnitude;
  }
  return 10 * magnitude;
}

/** SVG path through the points; a null value breaks the line instead of drawing to zero. */
export function linePath(points: readonly ({ x: number; y: number } | null)[]): string {
  let path = '';
  let penDown = false;
  for (const point of points) {
    if (point === null) {
      penDown = false;
      continue;
    }
    path += `${penDown ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    penDown = true;
  }
  return path;
}

/** Points whose previous and next points are both missing. */
export function isolatedPoints<T>(points: readonly (T | null)[]): T[] {
  return points.filter(
    (point, i): point is T => point !== null && !points[i - 1] && !points[i + 1],
  );
}

export function buildChart(
  points: readonly ChartPoint[],
  range: { from: Date; to: Date; xTickCount?: number },
  layout: ChartLayout = DEFAULT_LAYOUT,
): ChartModel {
  const plot = {
    left: layout.padding.left,
    top: layout.padding.top,
    right: layout.width - layout.padding.right,
    bottom: layout.height - layout.padding.bottom,
  };
  const span = Math.max(1, range.to.getTime() - range.from.getTime());
  const values = points.flatMap((p) => [p.avg, p.p95]).filter((v): v is number => v !== null);
  const maxY = niceCeil(Math.max(0, ...values));

  const x = (at: Date) =>
    plot.left + ((at.getTime() - range.from.getTime()) / span) * (plot.right - plot.left);
  const y = (value: number) => plot.bottom - (value / maxY) * (plot.bottom - plot.top);
  const toPoint = (at: Date, value: number | null) =>
    value === null ? null : { x: x(at), y: y(value) };

  const xTickCount = range.xTickCount ?? 6;
  const avg = points.map((p) => toPoint(p.at, p.avg));
  const p95 = points.map((p) => toPoint(p.at, p.p95));
  return {
    empty: values.length === 0,
    maxY,
    avgPath: linePath(avg),
    p95Path: linePath(p95),
    avgDots: isolatedPoints(avg),
    p95Dots: isolatedPoints(p95),
    yTicks: [0, 0.25, 0.5, 0.75, 1].map((f) => ({ value: maxY * f, y: y(maxY * f) })),
    xTicks: Array.from({ length: xTickCount + 1 }, (_, i) => {
      const at = new Date(range.from.getTime() + (span * i) / xTickCount);
      return { at, x: x(at) };
    }),
    plot,
  };
}
