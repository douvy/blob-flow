/**
 * Public health and usage figures for the blob archive, gathered from three
 * operator-configured sources:
 *
 *   BLOB_ARCHIVE_URL            the follower, for how far it has synced
 *   ARCHIVE_STATUS_URL          a Gatus endpoint, for uptime and outages
 *   CLOUDFLARE_ANALYTICS_TOKEN  with CLOUDFLARE_ZONE_ID, for request counts
 *
 * The sources are independent: one that is unset or failing leaves its own
 * field null and the rest still answer. Results are shared between requests,
 * so page traffic never reaches the sources (Cloudflare limits query rates).
 */

import { BLOB_ARCHIVE_BEACON_URL } from '@/constants';
import {
  cloudflareUsageQuery,
  dailyDowntime,
  parseCloudflareUsage,
  type CloudflareGroup,
  type GatusEvent,
} from '@/lib/archiveMetrics';
import type { ArchiveMetrics } from '@/types';
import { deriveBeaconSlot } from '@/utils';

export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 8_000;
const HEALTH_TTL_MS = 60_000;
const USAGE_TTL_MS = 5 * 60_000;
const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4/graphql';

/**
 * "live" is a view the follower assembles from two heads and has no sync state
 * of its own: finalized blobs come from one, newer ones from the other.
 */
const HEADS_BEHIND_VIEW: Record<string, string[]> = { live: ['all', 'unfinalized'] };

/** Share one result, or one failure (as null), between callers for `ttl` milliseconds. */
function cached<T>(ttl: number, label: string, load: () => Promise<T | null>) {
  let value: Promise<T | null> | null = null;
  let expires = 0;
  return () => {
    if (value === null || Date.now() >= expires) {
      expires = Date.now() + ttl;
      value = load().catch((error: unknown) => {
        console.error(`Archive ${label} unavailable:`, error);
        return null;
      });
    }
    return value;
  };
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

const loadSlotsBehind = cached(HEALTH_TTL_MS, 'sync state', async () => {
  // BLOB_ARCHIVE_URL ends in the head being served; its sync state lives
  // under the follower's own API at the same origin.
  const match = /^(.+)\/([^/]+)$/.exec((process.env.BLOB_ARCHIVE_URL || '').replace(/\/+$/, ''));
  if (!match) return null;

  const [, origin, head] = match;
  const token = process.env.BLOB_ARCHIVE_TOKEN;
  const init = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;
  const synced = await Promise.all(
    (HEADS_BEHIND_VIEW[head] ?? [head]).map((name) =>
      getJson<{ synced_to: number | null }>(`${origin}/bloar/v1/heads/${name}/synced_to`, init)
    )
  );
  // A head that covers nothing yet reports null.
  const slots = synced.map((state) => state.synced_to).filter((slot) => slot !== null);
  const current = deriveBeaconSlot(
    new Date().toISOString(),
    process.env.BLOB_ARCHIVE_NETWORK || 'mainnet'
  );
  if (slots.length === 0 || current === null) return null;
  return Math.max(0, current - Math.max(...slots));
});

const loadUptime = cached(HEALTH_TTL_MS, 'uptime', async () => {
  const base = (process.env.ARCHIVE_STATUS_URL || '').replace(/\/+$/, '');
  if (!base) return null;

  const [week, month, status] = await Promise.all([
    getJson<number>(`${base}/uptimes/7d`),
    getJson<number>(`${base}/uptimes/30d`),
    getJson<{ events: GatusEvent[] }>(`${base}/statuses?page=1&pageSize=1`),
  ]);
  return { week, month, days: dailyDowntime(status.events, Date.now()) };
});

const loadUsage = cached(USAGE_TTL_MS, 'usage', async () => {
  const token = process.env.CLOUDFLARE_ANALYTICS_TOKEN;
  const zone = process.env.CLOUDFLARE_ZONE_ID;
  if (!token || !zone) return null;

  const now = Date.now();
  const body = await getJson<{
    data: { viewer: { zones: Record<string, CloudflareGroup[]>[] } } | null;
    errors: { message: string }[] | null;
  }>(CLOUDFLARE_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: cloudflareUsageQuery(now),
      variables: { zone, host: new URL(BLOB_ARCHIVE_BEACON_URL).host },
    }),
  });
  // GraphQL reports failures in the body of a 200.
  if (body.errors?.length) throw new Error(body.errors[0].message);
  const result = body.data?.viewer.zones[0];
  if (!result) throw new Error('Cloudflare returned no data for the zone');
  return parseCloudflareUsage(result, now);
});

export async function GET(): Promise<Response> {
  const [slotsBehind, uptime, usage] = await Promise.all([
    loadSlotsBehind(),
    loadUptime(),
    loadUsage(),
  ]);
  const data: ArchiveMetrics = { slotsBehind, uptime, usage };
  return Response.json({ success: true, data });
}
