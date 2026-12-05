import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDayKey, formatDuration, formatMs, formatTime } from './format';

describe('format helpers', () => {
  it('formats times in UTC whatever the server time zone', () => {
    const date = new Date('2026-12-05T14:05:30Z');
    expect(formatTime(date)).toBe('14:05 UTC');
    expect(formatDateTime(date)).toBe('5 Dec, 14:05 UTC');
    expect(formatDayKey('2026-12-05')).toBe('Sat, 5 Dec 2026');
  });

  it('formats durations with at least one minute', () => {
    expect(formatDuration(10_000)).toBe('1 min');
    expect(formatDuration(12 * 60_000)).toBe('12 min');
    expect(formatDuration(125 * 60_000)).toBe('2 h 5 min');
    expect(formatDuration(28 * 3_600_000)).toBe('1 d 4 h');
  });

  it('formats milliseconds and missing values', () => {
    expect(formatMs(1234)).toBe('1,234 ms');
    expect(formatMs(null)).toBe('—');
  });
});
