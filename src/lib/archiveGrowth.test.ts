import type { BackendAttributionUsageChartResponse } from '@/types';
import { buildArchiveGrowth } from './archiveGrowth';

const BLOB = 131072;
const START = Date.parse('2026-01-01T00:00:00Z');
const DAY = 86_400_000;

type Counts = Record<string, number>;

const NAMES = ['a', 'b', 'c', 'd', 'e'];

/** One daily bucket per entry; the response is generated midway through the last day. */
function response(days: Counts[]): BackendAttributionUsageChartResponse {
  const keys = [...NAMES, 'unknown', 'other'];
  const sum = (key: string) => days.reduce((total, day) => total + (day[key] ?? 0), 0);
  return {
    generated_at: new Date(START + (days.length - 0.5) * DAY).toISOString(),
    points: days.map((day, index) => ({
      timestamp: new Date(START + index * DAY).toISOString(),
      values: Object.fromEntries(keys.map((key) => [key, { blob_count: day[key] ?? 0 }])),
    })),
    summary: {
      shares: keys.map((key) => ({
        key,
        name: key.toUpperCase(),
        category: NAMES.includes(key) ? 'rollup' : key,
        blob_count: sum(key),
      })),
    },
  } as unknown as BackendAttributionUsageChartResponse;
}

describe('buildArchiveGrowth', () => {
  it('draws the four largest networks and folds the rest into Other', () => {
    const growth = buildArchiveGrowth(
      response([{ a: 1, b: 5, c: 4, d: 3, e: 2, unknown: 50, other: 60 }])
    );

    expect(growth.series.map((series) => series.key)).toEqual(['b', 'c', 'd', 'e', 'other']);
    expect(growth.total[0].bytes.other).toBe((1 + 50 + 60) * BLOB);
    expect(growth.total[0].total).toBe(125 * BLOB);
  });

  it('accumulates every day and ends on the newest one', () => {
    const growth = buildArchiveGrowth(response(Array.from({ length: 10 }, () => ({ a: 2 }))));

    expect(growth.total.map((point) => point.total / BLOB)).toEqual([6, 20]);
    expect(growth.total.at(-1)?.date).toBe('2026-01-10T00:00:00.000Z');
  });

  it('averages complete weeks and leaves out the day in progress', () => {
    const days = [...Array.from({ length: 7 }, (_, i) => ({ a: i === 3 ? 14 : 7 })), { a: 999 }];
    const growth = buildArchiveGrowth(response(days));

    expect(growth.daily).toHaveLength(1);
    expect(growth.daily[0].total / BLOB).toBe(8);
    expect(growth.daily[0].date).toBe('2026-01-07T00:00:00.000Z');
    expect(growth.busiestDay).toEqual({ date: '2026-01-04T00:00:00.000Z', bytes: 14 * BLOB });
  });

  it('handles an empty history', () => {
    expect(buildArchiveGrowth(response([]))).toMatchObject({
      total: [],
      daily: [],
      busiestDay: null,
    });
  });
});
