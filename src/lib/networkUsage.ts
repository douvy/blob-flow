import type { BackendAttributionUsageChartResponse } from '@/types';
import { SERIES_CATEGORY_NEUTRALS, SERIES_COLOR_PALETTE } from '@/constants/chartTheme';
import { assignSeriesColors, attributionColorKey, getAttributionBrandColor } from '@/utils';

/** Brandless networks that get a palette hue; the rest share the "other" neutral. */
export const COLORED_NETWORK_COUNT = SERIES_COLOR_PALETTE.length;

/** Entities requested from attribution-usage: enough for a useful table. */
export const NETWORK_USAGE_SERIES_LIMIT = 20;

export interface NetworkUsageRow {
  key: string;
  name: string;
  category: string;
  /** False for the "Other" and "Unknown" buckets, which are not one network. */
  isNetwork: boolean;
  blobCount: number;
  costWei: bigint;
  blobSharePercent: number;
  spendSharePercent: number;
  /** Average paid per blob in wei; null when the row posted no blobs. */
  avgCostPerBlobWei: bigint | null;
  /**
   * How much more (positive) or less (negative) this row paid per blob than
   * the average across every blob in the window, in percent. Null when either
   * side has no blobs.
   */
  costVsAveragePercent: number | null;
  /** Blobs per bar, oldest first, for the activity sparkline. */
  activity: number[];
}

export interface NetworkUsageSummary {
  totalBlobs: number;
  totalCostWei: bigint;
  avgCostPerBlobWei: bigint | null;
  bucketSeconds: number;
  startTime: string;
  endTime: string;
  /** Networks first (by spend), then the Unknown and Other buckets. */
  rows: NetworkUsageRow[];
}

function parseWei(value: string | undefined): bigint {
  if (!value || !/^\d+$/.test(value)) return BigInt(0);
  return BigInt(value);
}

function isNeutralCategory(category: string, key: string): boolean {
  return category in SERIES_CATEGORY_NEUTRALS || key in SERIES_CATEGORY_NEUTRALS;
}

/**
 * Sums consecutive buckets so a long series fits a fixed number of bars,
 * keeping the newest bucket in the last bar. Short series pass through.
 */
export function downsampleBuckets(values: number[], bars: number): number[] {
  if (bars <= 0) return [];
  if (values.length <= bars) return values;

  const size = Math.ceil(values.length / bars);
  const result: number[] = [];
  // Align groups to the end, so a partial group is the oldest one.
  for (let end = values.length; end > 0; end -= size) {
    const start = Math.max(0, end - size);
    let sum = 0;
    for (let index = start; index < end; index++) sum += values[index];
    result.unshift(sum);
  }
  return result;
}

/**
 * Ratio of two wei amounts as a percent difference, computed in bigint with
 * basis-point precision so tiny per-blob costs never lose their digits to
 * floating point.
 */
function percentDifference(value: bigint, reference: bigint): number | null {
  if (reference <= BigInt(0)) return null;
  const basisPoints = ((value - reference) * BigInt(10000)) / reference;
  return Number(basisPoints) / 100;
}

/**
 * Restates an attribution-usage response as per-network rows: who posted
 * blobs, what they paid, what a blob cost them on average, and how that
 * compares to the window's average blob. The cost comparison is the pricing
 * story the share alone hides: a network posting at busy, expensive moments
 * pays more per blob than one that batches into quiet blocks.
 */
export function summarizeNetworkUsage(
  response: BackendAttributionUsageChartResponse,
  bars = 48
): NetworkUsageSummary {
  const totalBlobs = response.summary.total_blobs;
  const totalCostWei = parseWei(response.summary.total_cost_wei);
  const avgCostPerBlobWei = totalBlobs > 0 ? totalCostWei / BigInt(totalBlobs) : null;

  const rows: NetworkUsageRow[] = response.summary.shares.map((share) => {
    const costWei = parseWei(share.total_cost_wei);
    const avgCost = share.blob_count > 0 ? costWei / BigInt(share.blob_count) : null;
    const activity = downsampleBuckets(
      response.points.map((point) => point.values[share.key]?.blob_count ?? 0),
      bars
    );

    return {
      key: share.key,
      name: share.name,
      category: share.category,
      isNetwork: !isNeutralCategory(share.category, share.key),
      blobCount: share.blob_count,
      costWei,
      blobSharePercent: share.blob_share_percent,
      spendSharePercent: share.spend_share_percent,
      avgCostPerBlobWei: avgCost,
      costVsAveragePercent:
        avgCost !== null && avgCostPerBlobWei !== null
          ? percentDifference(avgCost, avgCostPerBlobWei)
          : null,
      activity,
    };
  });

  rows.sort((left, right) => {
    if (left.isNetwork !== right.isNetwork) return left.isNetwork ? -1 : 1;
    if (left.costWei === right.costWei) return right.blobCount - left.blobCount;
    return left.costWei > right.costWei ? -1 : 1;
  });

  return {
    totalBlobs,
    totalCostWei,
    avgCostPerBlobWei,
    bucketSeconds: response.bucket_seconds,
    startTime: response.start_time,
    endTime: response.end_time,
    rows,
  };
}

/**
 * One color per network, shared by every blob-usage surface on the page.
 *
 * A network whose logo has a brand color (sampled at icon sync time) is drawn
 * in it, so Base reads as Base blue anywhere it appears. Networks without one
 * fall back to the validated series palette, which only has six hues, so
 * only the top-ranked of them get a hue; the long tail shares the "other"
 * neutral and is told apart by its logo and name. Picking from one shared
 * ranking (rather than from whatever each surface happens to show) is what
 * keeps a network the same color in the stream, the share bar and the table.
 */
export function buildNetworkColorMap(
  ranking: ReadonlyArray<{ key: string; name: string; category: string }>
): Record<string, string> {
  const colors: Record<string, string> = {};
  const unbranded: { key: string }[] = [];

  for (const entry of ranking) {
    if (isNeutralCategory(entry.category, entry.key)) continue;
    const brand = getAttributionBrandColor(entry.name);
    if (brand) {
      colors[entry.key] = brand;
    } else if (unbranded.length < COLORED_NETWORK_COUNT) {
      unbranded.push({ key: entry.key });
    }
  }

  return { ...assignSeriesColors(unbranded), ...colors };
}

/**
 * Color for an attribution display name under a map from buildNetworkColorMap.
 * A network outside the ranking still gets its brand color when it has one.
 */
export function networkColor(
  colors: Record<string, string>,
  name: string,
  attributed = true
): string {
  if (!attributed) return SERIES_CATEGORY_NEUTRALS.unknown;
  const key = attributionColorKey(name);
  if (key in SERIES_CATEGORY_NEUTRALS) return SERIES_CATEGORY_NEUTRALS[key];
  return colors[key] ?? getAttributionBrandColor(name) ?? SERIES_CATEGORY_NEUTRALS.other;
}

const WEI_PER_GWEI = 1e9;
const WEI_PER_ETH = 1e18;

/** Below this, a column of amounts reads better in Gwei than as ETH with many zeros. */
const ETH_UNIT_THRESHOLD_WEI = BigInt('10000000000000000'); // 0.01 ETH

export type AmountUnit = 'eth' | 'gwei';

/**
 * One unit for a whole column of amounts, chosen by its largest value, so the
 * rows compare at a glance instead of switching between ETH and Gwei.
 */
export function pickAmountUnit(values: bigint[]): AmountUnit {
  return values.some((value) => value >= ETH_UNIT_THRESHOLD_WEI) ? 'eth' : 'gwei';
}

/**
 * A wei amount for display in the given unit. Precision is display-only
 * (converted through a float), which is fine at these magnitudes.
 */
export function formatAmount(
  wei: bigint | null,
  unit: AmountUnit,
  fractionDigits?: number,
  withUnit = true
): string {
  if (wei === null) return '-';
  const value = Number(wei) / (unit === 'eth' ? WEI_PER_ETH : WEI_PER_GWEI);
  const digits = fractionDigits ?? (unit === 'eth' ? 4 : 0);
  return `${value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${withUnit ? ` ${unitLabel(unit)}` : ''}`;
}

export function unitLabel(unit: AmountUnit): string {
  return unit === 'eth' ? 'ETH' : 'Gwei';
}

/** A per-blob cost: Gwei with one decimal, the unit blob prices are quoted in. */
export function formatPerBlob(wei: bigint | null, withUnit = true): string {
  return formatAmount(wei, 'gwei', 1, withUnit);
}
