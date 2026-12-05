import { describe, expect, it } from 'vitest';
import { buildChart, isolatedPoints, linePath, niceCeil, type ChartLayout } from './chart';

describe('niceCeil', () => {
  it.each([
    [0, 1],
    [1, 1],
    [1.2, 2],
    [3, 5],
    [7, 10],
    [120, 200],
    [480, 500],
    [501, 1000],
    [2400, 5000],
  ])('rounds %d up to %d', (value, expected) => {
    expect(niceCeil(value)).toBe(expected);
  });
});

describe('linePath', () => {
  it('breaks the line on missing values', () => {
    expect(linePath([{ x: 0, y: 10 }, { x: 1, y: 20 }, null, { x: 3, y: 5 }, { x: 4, y: 6 }])).toBe(
      'M0.0 10.0L1.0 20.0M3.0 5.0L4.0 6.0',
    );
  });

  it('returns an empty path without points', () => {
    expect(linePath([null, null])).toBe('');
  });
});

describe('buildChart', () => {
  const layout: ChartLayout = {
    width: 110,
    height: 110,
    padding: { top: 10, right: 0, bottom: 0, left: 10 },
  };
  const from = new Date('2026-01-01T00:00:00Z');
  const to = new Date('2026-01-01T01:00:00Z');

  it('scales points into the plot area', () => {
    const chart = buildChart(
      [
        { at: from, avg: 100, p95: 200 },
        { at: new Date('2026-01-01T00:30:00Z'), avg: 50, p95: null },
        { at: to, avg: 0, p95: 100 },
      ],
      { from, to, xTickCount: 2 },
      layout,
    );
    expect(chart.maxY).toBe(200);
    expect(chart.avgPath).toBe('M10.0 60.0L60.0 85.0L110.0 110.0');
    expect(chart.p95Path).toBe('M10.0 10.0M110.0 60.0');
    expect(chart.p95Dots).toEqual([
      { x: 10, y: 10 },
      { x: 110, y: 60 },
    ]);
    expect(chart.avgDots).toEqual([]);
    expect(chart.yTicks.map((t) => t.value)).toEqual([0, 50, 100, 150, 200]);
    expect(chart.xTicks.map((t) => t.x)).toEqual([10, 60, 110]);
    expect(chart.empty).toBe(false);
  });

  it('flags an empty chart', () => {
    const chart = buildChart([{ at: from, avg: null, p95: null }], { from, to }, layout);
    expect(chart.empty).toBe(true);
    expect(chart.avgPath).toBe('');
  });
});

describe('isolatedPoints', () => {
  it('keeps points without neighbors only', () => {
    expect(isolatedPoints([1, null, 2, 3, null, 4])).toEqual([1, 4]);
    expect(isolatedPoints([null, 5, null])).toEqual([5]);
  });
});
