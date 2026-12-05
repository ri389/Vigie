import { describe, expect, it } from 'vitest';
import type { HistoryDay } from '@vigie/core';
import {
  groupIncidentsByDay,
  historyUptime,
  summarizeOverall,
  toServiceState,
  type IncidentView,
  type ServiceState,
} from './status-view';

function services(...states: ServiceState[]) {
  return states.map((state, i) => ({ name: `Service ${String(i + 1)}`, state }));
}

describe('summarizeOverall', () => {
  it('reports that everything runs', () => {
    expect(summarizeOverall(services('operational', 'operational', 'pending'))).toEqual({
      state: 'operational',
      headline: 'Tous les services fonctionnent.',
    });
  });

  it('names the only failing service', () => {
    expect(summarizeOverall(services('operational', 'down'))).toEqual({
      state: 'partial-outage',
      headline: 'Service 2 est en panne.',
    });
  });

  it('counts several failing services', () => {
    expect(summarizeOverall(services('down', 'operational', 'down'))).toEqual({
      state: 'partial-outage',
      headline: '2 services sont en panne.',
    });
  });

  it('reports a major outage when every active service is down', () => {
    expect(summarizeOverall(services('down', 'down', 'paused')).state).toBe('major-outage');
    expect(summarizeOverall(services('down', 'down')).headline).toBe(
      'Tous les services sont en panne.',
    );
    expect(summarizeOverall(services('down')).headline).toBe('Service 1 est en panne.');
  });

  it('ignores paused services', () => {
    expect(summarizeOverall(services('paused', 'paused')).state).toBe('empty');
    expect(summarizeOverall(services('paused', 'operational')).state).toBe('operational');
  });

  it('says monitoring is starting when no service has been checked yet', () => {
    expect(summarizeOverall(services('pending', 'pending'))).toEqual({
      state: 'pending',
      headline: 'La surveillance démarre.',
    });
  });

  it('handles a page without services', () => {
    expect(summarizeOverall([]).headline).toBe('Aucun service n’est surveillé.');
  });
});

describe('toServiceState', () => {
  it('maps every monitor status', () => {
    expect(['UP', 'DOWN', 'PENDING', 'PAUSED'].map((s) => toServiceState(s as never))).toEqual([
      'operational',
      'down',
      'pending',
      'paused',
    ]);
  });
});

describe('historyUptime', () => {
  const day = (totalChecks: number, upChecks: number): HistoryDay => ({
    day: '2026-01-01',
    totalChecks,
    upChecks,
    uptime: totalChecks ? upChecks / totalChecks : null,
    health: 'OPERATIONAL',
  });

  it('weights days by their number of checks', () => {
    expect(historyUptime([day(1000, 1000), day(10, 0)])).toBeCloseTo(1000 / 1010, 10);
  });

  it('returns null without any data', () => {
    expect(historyUptime([day(0, 0)])).toBeNull();
  });
});

describe('groupIncidentsByDay', () => {
  const incident = (id: string, startedAt: string): IncidentView => ({
    id,
    serviceName: 'API',
    startedAt: new Date(startedAt),
    resolvedAt: null,
    durationMs: 0,
    cause: null,
  });

  it('groups by UTC day and keeps the order', () => {
    const groups = groupIncidentsByDay([
      incident('c', '2026-01-02T23:30:00Z'),
      incident('b', '2026-01-02T01:00:00Z'),
      incident('a', '2026-01-01T12:00:00Z'),
    ]);
    expect(groups.map(([day, list]) => [day, list.map((i) => i.id)])).toEqual([
      ['2026-01-02', ['c', 'b']],
      ['2026-01-01', ['a']],
    ]);
  });
});
