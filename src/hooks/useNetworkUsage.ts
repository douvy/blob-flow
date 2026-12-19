"use client";

import React from 'react';
import { api } from '@/lib/api';
import { useApiData } from './useApiData';
import {
  NETWORK_USAGE_SERIES_LIMIT,
  buildNetworkColorMap,
  summarizeNetworkUsage,
  type NetworkUsageSummary,
} from '@/lib/networkUsage';
import type { BackendAttributionUsageChartResponse, BackendChartRange } from '@/types';

/** Attribution buckets only close every few minutes; a minute is plenty. */
const NETWORK_USAGE_REFRESH_MS = 60_000;

/** Range the shared color ranking is computed over, independent of the page's range. */
const COLOR_RANKING_RANGE: BackendChartRange = '24h';

function useAttributionUsage(
  range: BackendChartRange,
  network?: string,
  limit = NETWORK_USAGE_SERIES_LIMIT
) {
  const fetchUsage = React.useCallback(
    () => api.getAttributionUsageChart(range, network, 'auto', limit),
    [range, network, limit]
  );
  return useApiData<BackendAttributionUsageChartResponse>(
    fetchUsage,
    ['chart-attribution-networks', network, range, limit],
    { refetchInterval: NETWORK_USAGE_REFRESH_MS }
  );
}

/** Per-network blob usage and spend over a range, ranked by spend. */
export function useNetworkUsage(
  range: BackendChartRange,
  network?: string,
  bars = 48,
  limit = NETWORK_USAGE_SERIES_LIMIT
) {
  const { data, isLoading, error } = useAttributionUsage(range, network, limit);
  const summary = React.useMemo<NetworkUsageSummary | null>(
    () => (data ? summarizeNetworkUsage(data, bars) : null),
    [data, bars]
  );
  return { summary, isLoading, error };
}

/**
 * Network color map shared by every blob-usage surface. Ranked over a fixed
 * 24h window so switching the page's range never recolors the stream, and so
 * the stream and the table agree. Shares its cache entry with useNetworkUsage
 * whenever the page itself shows 24h.
 */
export function useNetworkColors(network?: string): Record<string, string> {
  const { data } = useAttributionUsage(COLOR_RANKING_RANGE, network);
  return React.useMemo(() => {
    if (!data) return {};
    const ranking = [...data.summary.shares].sort((left, right) => {
      const leftCost = BigInt(/^\d+$/.test(left.total_cost_wei) ? left.total_cost_wei : '0');
      const rightCost = BigInt(/^\d+$/.test(right.total_cost_wei) ? right.total_cost_wei : '0');
      if (leftCost === rightCost) return right.blob_count - left.blob_count;
      return leftCost > rightCost ? -1 : 1;
    });
    return buildNetworkColorMap(ranking);
  }, [data]);
}
