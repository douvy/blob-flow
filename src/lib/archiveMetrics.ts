import type { ArchiveDayUptime, ArchiveDayUsage } from '@/types';

/** Days in the uptime history. */
export const ARCHIVE_UPTIME_DAYS = 30;

/** Days in the usage history, today included. */
export const ARCHIVE_USAGE_DAYS = 7;

const DAY_MS = 86_400_000;

/** Cloudflare cache statuses answered without the full response coming from the archive. */
const CACHED_STATUSES = new Set(['hit', 'stale', 'updating', 'revalidated']);

export interface GatusEvent {
  type: string;
  timestamp: string;
}

/** The fields used from an entry in the follower's list of heads. */
export interface ArchiveHead {
  name: string;
  synced_to: number | null;
  /** First slot covered. Only set on the bounded head of unfinalized slots. */
  window_start?: number;
}

export interface CloudflareGroup {
  count: number;
  sum: { edgeResponseBytes: number };
  dimensions: { cacheStatus: string };
}

/**
 * The newest slot served under a head name, or null when nothing is synced.
 *
 * A name missing from the list is a live view, which the follower assembles
 * from a finalized head plus a window of unfinalized slots. The window only
 * counts when it joins up with the finalized slots: across a gap, the follower
 * answers that the slots between are not archived yet.
 */
export function archiveSyncedTo(heads: ArchiveHead[], name: string): number | null {
  const named = heads.find((head) => head.name === name);
  if (named) return named.synced_to;

  let finalized: number | null = null;
  for (const head of heads) {
    if (head.window_start === undefined && head.synced_to !== null) {
      finalized = Math.max(finalized ?? 0, head.synced_to);
    }
  }
  if (finalized === null) return null;

  let newest = finalized;
  for (const head of heads) {
    if (head.window_start === undefined || head.synced_to === null) continue;
    if (head.window_start <= finalized + 1) newest = Math.max(newest, head.synced_to);
  }
  return newest;
}

/** Starts of the last `count` UTC days, oldest first, ending with today. */
export function recentDays(now: number, count: number): number[] {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  return Array.from({ length: count }, (_, index) => today - (count - 1 - index) * DAY_MS);
}

function isoDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Seconds of downtime per day, from a monitor's log of state changes.
 *
 * The monitor only keeps its most recent events, so days that end before the
 * oldest one are unknown rather than clean.
 */
export function dailyDowntime(events: GatusEvent[], now: number): ArchiveDayUptime[] {
  const log = events
    .map((event) => ({ type: event.type, time: Date.parse(event.timestamp) }))
    .sort((left, right) => left.time - right.time);

  const outages: { start: number; end: number }[] = [];
  let downSince: number | null = null;
  for (const { type, time } of log) {
    if (type === 'UNHEALTHY') {
      downSince ??= time;
    } else if (type === 'HEALTHY' && downSince !== null) {
      outages.push({ start: downSince, end: time });
      downSince = null;
    }
  }
  if (downSince !== null) outages.push({ start: downSince, end: now });

  const knownSince = log[0]?.time ?? Infinity;
  return recentDays(now, ARCHIVE_UPTIME_DAYS).map((start) => {
    const end = start + DAY_MS;
    if (end <= knownSince) return { date: isoDate(start), downSeconds: null };
    const down = outages.reduce(
      (sum, outage) =>
        sum + Math.max(0, Math.min(outage.end, end) - Math.max(outage.start, start)),
      0
    );
    return { date: isoDate(start), downSeconds: Math.round(down / 1000) };
  });
}

/**
 * One aliased selection per day (d0, d1, ...), because Cloudflare caps how
 * long a time range a single selection may cover. Only blob reads are counted:
 * nodes and uptime checks poll the genesis and spec routes constantly.
 */
export function cloudflareUsageQuery(now: number): string {
  const selections = recentDays(now, ARCHIVE_USAGE_DAYS).map((start, index) => {
    const from = new Date(start).toISOString();
    const to = new Date(Math.min(start + DAY_MS, now)).toISOString();
    return `d${index}: httpRequestsAdaptiveGroups(limit: 50, filter: {
      datetime_geq: "${from}", datetime_lt: "${to}", clientRequestHTTPHost: $host,
      clientRequestPath_like: "%/eth/v1/beacon/blobs/%", requestSource: "eyeball"
    }) { count sum { edgeResponseBytes } dimensions { cacheStatus } }`;
  });
  return `query ArchiveUsage($zone: string, $host: string) {
    viewer { zones(filter: { zoneTag: $zone }) { ${selections.join('\n')} } }
  }`;
}

/** Fold one zone's response to cloudflareUsageQuery into a row per day. */
export function parseCloudflareUsage(
  zone: Record<string, CloudflareGroup[]>,
  now: number
): ArchiveDayUsage[] {
  return recentDays(now, ARCHIVE_USAGE_DAYS).map((start, index) => {
    const usage = { date: isoDate(start), requests: 0, bytes: 0, cachedRequests: 0 };
    for (const group of zone[`d${index}`]) {
      usage.requests += group.count;
      usage.bytes += group.sum.edgeResponseBytes;
      if (CACHED_STATUSES.has(group.dimensions.cacheStatus)) usage.cachedRequests += group.count;
    }
    return usage;
  });
}
