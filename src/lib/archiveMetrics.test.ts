import { archiveSyncedTo, dailyDowntime, parseCloudflareUsage, type CloudflareGroup } from './archiveMetrics';

const NOW = Date.parse('2026-01-31T12:00:00Z');
const event = (type: string, timestamp: string) => ({ type, timestamp });
const byDate = (events: { type: string; timestamp: string }[]) =>
  Object.fromEntries(dailyDowntime(events, NOW).map((day) => [day.date, day.downSeconds]));

describe('archiveSyncedTo', () => {
  const all = { name: 'all', synced_to: 100 };

  it('uses the head itself when it is listed', () => {
    const window = { name: 'unfinalized', synced_to: 150, window_start: 90 };
    expect(archiveSyncedTo([all, window], 'all')).toBe(100);
  });

  it('extends a live view through a window that joins the finalized slots', () => {
    const window = { name: 'unfinalized', synced_to: 150, window_start: 101 };
    expect(archiveSyncedTo([all, window], 'live')).toBe(150);
  });

  it('ignores a window with a gap before it', () => {
    const window = { name: 'unfinalized', synced_to: 150, window_start: 102 };
    expect(archiveSyncedTo([all, window], 'live')).toBe(100);
  });

  it('is null when nothing is synced', () => {
    expect(archiveSyncedTo([{ name: 'all', synced_to: null }], 'live')).toBeNull();
    expect(archiveSyncedTo([], 'live')).toBeNull();
  });
});

describe('dailyDowntime', () => {
  it('splits an outage across midnight', () => {
    const days = byDate([
      event('HEALTHY', '2025-12-01T00:00:00Z'),
      event('UNHEALTHY', '2026-01-10T23:59:00Z'),
      event('HEALTHY', '2026-01-11T00:02:00Z'),
    ]);
    expect(Object.keys(days)).toHaveLength(30);
    expect(days['2026-01-10']).toBe(60);
    expect(days['2026-01-11']).toBe(120);
    expect(days['2026-01-12']).toBe(0);
  });

  it('counts an outage that has not ended', () => {
    const days = byDate([event('UNHEALTHY', '2026-01-31T11:50:00Z')]);
    expect(days['2026-01-31']).toBe(600);
  });

  it('reports days older than the event log as unknown', () => {
    const days = byDate([event('HEALTHY', '2026-01-20T06:00:00Z')]);
    expect(days['2026-01-19']).toBeNull();
    expect(days['2026-01-20']).toBe(0);
    expect(byDate([])['2026-01-31']).toBeNull();
  });
});

describe('parseCloudflareUsage', () => {
  it('sums cache statuses into one row per day', () => {
    const group = (cacheStatus: string, count: number): CloudflareGroup => ({
      count,
      sum: { edgeResponseBytes: count * 10 },
      dimensions: { cacheStatus },
    });
    const zone = Object.fromEntries(
      Array.from({ length: 7 }, (_, index) => [
        `d${index}`,
        index === 6 ? [group('hit', 3), group('miss', 1), group('dynamic', 1)] : [],
      ])
    );
    const usage = parseCloudflareUsage(zone, NOW);
    expect(usage[0]).toEqual({ date: '2026-01-25', requests: 0, bytes: 0, cachedRequests: 0 });
    expect(usage[6]).toEqual({ date: '2026-01-31', requests: 5, bytes: 50, cachedRequests: 3 });
  });
});
