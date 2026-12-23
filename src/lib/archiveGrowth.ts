import { SERIES_CATEGORY_NEUTRALS } from '@/constants/chartTheme';
import type { BackendAttributionUsageChartResponse } from '@/types';
import { blobCountToBytes } from '@/utils';

/** 'total' plots everything archived so far; 'daily' plots the amount added per day. */
export type ArchiveGrowthMode = 'total' | 'daily';

/** Networks drawn as their own band. Everything else is folded into Other. */
export const ARCHIVE_GROWTH_NETWORKS = 4;

/** Key of the band holding every network that is not drawn on its own. */
export const ARCHIVE_OTHER_KEY = 'other';

const DAY_MS = 86_400_000;

/** Days per plotted point: a full history of daily points is finer than the pixels. */
const DAYS_PER_POINT = 7;

export interface ArchiveGrowthSeries {
  key: string;
  name: string;
}

export interface ArchiveGrowthPoint {
  /** Start of the point's last day, ISO-8601 in UTC. */
  date: string;
  /** Bytes across every band. */
  total: number;
  /** Bytes per series key. */
  bytes: Record<string, number>;
}

export interface ArchiveGrowth {
  /** Largest network first, with Other last. */
  series: ArchiveGrowthSeries[];
  total: ArchiveGrowthPoint[];
  /** Average bytes per day over each week. Complete days only. */
  daily: ArchiveGrowthPoint[];
  busiestDay: { date: string; bytes: number } | null;
}

/**
 * Restate daily blob counts per network as archive size over time.
 *
 * The archive holds every blob, so its size is the running sum of what was
 * posted. Weeks are counted back from the newest day so the last point is
 * always current. A day still in progress counts toward the total but not
 * the daily view, where it would read as a sudden drop.
 */
export function buildArchiveGrowth(
  response: BackendAttributionUsageChartResponse
): ArchiveGrowth {
  const networks = response.summary.shares
    .filter((share) => !(share.category in SERIES_CATEGORY_NEUTRALS))
    .sort((left, right) => right.blob_count - left.blob_count)
    .slice(0, ARCHIVE_GROWTH_NETWORKS)
    .map(({ key, name }) => ({ key, name }));
  const series = [...networks, { key: ARCHIVE_OTHER_KEY, name: 'Other' }];
  const drawn = new Set(networks.map((network) => network.key));

  const days: ArchiveGrowthPoint[] = response.points.map((point) => {
    const bytes: Record<string, number> = Object.fromEntries(series.map(({ key }) => [key, 0]));
    let total = 0;
    for (const [key, value] of Object.entries(point.values)) {
      const size = blobCountToBytes(value.blob_count);
      bytes[drawn.has(key) ? key : ARCHIVE_OTHER_KEY] += size;
      total += size;
    }
    return { date: point.timestamp, total, bytes };
  });

  const add = (left: ArchiveGrowthPoint, right: ArchiveGrowthPoint): ArchiveGrowthPoint => ({
    date: right.date,
    total: left.total + right.total,
    bytes: Object.fromEntries(series.map(({ key }) => [key, left.bytes[key] + right.bytes[key]])),
  });

  const running: ArchiveGrowthPoint[] = [];
  for (const day of days) {
    const previous = running.at(-1);
    running.push(previous ? add(previous, day) : day);
  }
  const total = running.filter((_, index) => (running.length - 1 - index) % DAYS_PER_POINT === 0);

  const generatedAt = Date.parse(response.generated_at);
  const complete = days.filter((day) => Date.parse(day.date) + DAY_MS <= generatedAt);
  const daily: ArchiveGrowthPoint[] = [];
  for (let end = complete.length; end >= DAYS_PER_POINT; end -= DAYS_PER_POINT) {
    const week = complete.slice(end - DAYS_PER_POINT, end).reduce(add);
    daily.unshift({
      date: week.date,
      total: week.total / DAYS_PER_POINT,
      bytes: Object.fromEntries(
        series.map(({ key }) => [key, week.bytes[key] / DAYS_PER_POINT])
      ),
    });
  }

  const busiest = complete.reduce<ArchiveGrowthPoint | null>(
    (best, day) => (best === null || day.total > best.total ? day : best),
    null
  );

  return {
    series,
    total,
    daily,
    busiestDay: busiest ? { date: busiest.date, bytes: busiest.total } : null,
  };
}
