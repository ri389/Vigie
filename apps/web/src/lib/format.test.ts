import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatDayKey,
  formatDuration,
  formatMs,
  formatShortDayKey,
  formatTime,
  plural,
} from './format';

describe('format helpers', () => {
  it('formats times in UTC whatever the server time zone', () => {
    const date = new Date('2026-12-05T14:05:30Z');
    expect(formatTime(date)).toBe('14:05 UTC');
    expect(formatDateTime(date)).toBe('5 déc., 14:05 UTC');
    expect(formatDayKey('2026-12-05')).toBe('samedi 5 décembre 2026');
    expect(formatShortDayKey('2026-12-05')).toBe('sam. 5 déc. 2026');
  });

  it('formats durations with at least one minute', () => {
    expect(formatDuration(10_000)).toBe('1 min');
    expect(formatDuration(12 * 60_000)).toBe('12 min');
    expect(formatDuration(125 * 60_000)).toBe('2 h 5 min');
    expect(formatDuration(28 * 3_600_000)).toBe('1 j 4 h');
  });

  it('formats milliseconds with a French thousands separator', () => {
    expect(formatMs(1234)).toBe('1 234 ms');
    expect(formatMs(null)).toBe('—');
  });

  it('pluralizes French words', () => {
    expect(plural(0, 'jour')).toBe('0 jour');
    expect(plural(1, 'jour')).toBe('1 jour');
    expect(plural(2, 'jour')).toBe('2 jours');
    expect(plural(3, 'service opérationnel', 'services opérationnels')).toBe(
      '3 services opérationnels',
    );
  });
});
