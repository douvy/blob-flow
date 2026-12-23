"use client";

import { useApiData } from './useApiData';
import type { ArchiveMetrics } from '@/types';

const REFRESH_MS = 60_000;

async function fetchArchiveMetrics(): Promise<ArchiveMetrics> {
  const response = await fetch('/api/archive/metrics');
  if (!response.ok) throw new Error(`Archive metrics request failed (${response.status}).`);
  const body: { data: ArchiveMetrics } = await response.json();
  return body.data;
}

/** Archive health and usage, from this app's own origin. */
export function useArchiveMetrics() {
  return useApiData<ArchiveMetrics>(fetchArchiveMetrics, ['archive-metrics'], {
    refetchInterval: REFRESH_MS,
  });
}
