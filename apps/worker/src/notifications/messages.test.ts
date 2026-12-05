import { describe, expect, it } from 'vitest';
import {
  buildIncidentAlert,
  formatDuration,
  formatUtc,
  type IncidentAlertContext,
} from './messages';

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [45_000, '45 s'],
    [60_000, '1 min'],
    [12 * 60_000 + 59_000, '12 min'],
    [2 * 3_600_000, '2 h'],
    [2 * 3_600_000 + 5 * 60_000, '2 h 5 min'],
    [3 * 86_400_000, '3 j'],
    [3 * 86_400_000 + 4 * 3_600_000, '3 j 4 h'],
    [-5_000, '0 s'],
  ])('formats %d ms as "%s"', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('formatUtc', () => {
  it('formats to the minute in UTC', () => {
    expect(formatUtc(new Date('2026-03-04T05:06:59.999Z'))).toBe('2026-03-04 05:06 UTC');
  });
});

describe('buildIncidentAlert', () => {
  const base: IncidentAlertContext = {
    event: 'OPENED',
    monitorName: 'Portfolio',
    monitorUrl: 'https://example.com',
    startedAt: new Date('2026-01-01T10:00:00Z'),
    resolvedAt: null,
    errorKind: 'UNEXPECTED_STATUS',
    errorMessage: 'HTTP 200 attendu, 503 reçu',
    statusPageUrl: 'https://status.example.com/status/main',
  };

  it('describes an outage with its cause', () => {
    expect(buildIncidentAlert(base)).toEqual({
      subject: '[Vigie] EN PANNE : Portfolio',
      text: [
        '🔴 Portfolio est en panne.',
        '',
        'URL : https://example.com',
        'Depuis : 2026-01-01 10:00 UTC',
        'Cause : Statut HTTP inattendu (HTTP 200 attendu, 503 reçu)',
        '',
        'Page de statut : https://status.example.com/status/main',
      ].join('\n'),
    });
  });

  it('describes a recovery with the outage duration', () => {
    const message = buildIncidentAlert({
      ...base,
      event: 'RESOLVED',
      resolvedAt: new Date('2026-01-01T11:05:00Z'),
      statusPageUrl: null,
    });
    expect(message).toEqual({
      subject: '[Vigie] RÉTABLI : Portfolio',
      text: [
        '🟢 Portfolio fonctionne de nouveau.',
        '',
        'URL : https://example.com',
        'En panne du 2026-01-01 10:00 UTC au 2026-01-01 11:05 UTC',
        'Durée : 1 h 5 min',
      ].join('\n'),
    });
  });

  it('omits the cause when it is unknown', () => {
    const { text } = buildIncidentAlert({ ...base, errorKind: null, errorMessage: null });
    expect(text).not.toContain('Cause');
  });
});
