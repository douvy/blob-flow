"use client";

import React from 'react';
import StatCard from './StatCard';
import { DEFAULT_NETWORK } from '@/constants';
import { useApiData } from '@/hooks/useApiData';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/api/core';
import type { ArchiveAudit } from '@/types';
import { formatNumber } from '@/utils';

const REFRESH_MS = 60_000;
const MISSING_SHOWN = 10;

/** Rounded down, so an unfinished check never reads as 100%. */
function formatShare(checked: number, total: number): string {
  if (total <= 0) return '0%';
  return `${(Math.floor(Math.min(checked / total, 1) * 1000) / 10).toFixed(1)}%`;
}

/** Whether any mainnet blob is missing from the archive. */
export default function ArchiveCompleteness() {
  const { data, isLoading } = useApiData<ArchiveAudit>(
    () => api.getArchiveAudit(DEFAULT_NETWORK.apiParam),
    ['archive-audit', DEFAULT_NETWORK.apiParam],
    { refetchInterval: REFRESH_MS }
  );

  if (!data) {
    return (
      <p className="rounded-lg border border-divider p-4 text-sm text-[#b8bdc7]">
        {isLoading ? 'Loading results' : 'Results are not available right now.'}
      </p>
    );
  }

  const checkable = data.total_blobs - data.unverifiable_blobs;
  const unlisted = data.missing_blobs - MISSING_SHOWN;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Missing blobs"
          value={
            <span className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${data.missing_blobs > 0 ? 'bg-red' : 'bg-green'}`}
                aria-hidden="true"
              />
              {data.missing_blobs > 0 ? formatNumber(data.missing_blobs) : 'None found'}
            </span>
          }
        />
        <StatCard
          label="Checked so far"
          value={`${formatShare(data.checked_blobs, checkable)} of blobs`}
        />
        <StatCard label="Last check" value={formatRelativeTime(data.updated_at)} />
      </div>
      <p className="text-sm leading-6 text-[#b8bdc7]">
        {formatNumber(data.checked_blobs)} of {formatNumber(checkable)} blobs checked.
        {data.unverifiable_blobs > 0 &&
          ` Another ${formatNumber(data.unverifiable_blobs)} early blobs cannot be checked, because our index has no hash for them.`}
      </p>
      {data.missing.length > 0 && (
        <div className="rounded-lg border border-divider p-4 text-sm text-[#b8bdc7]">
          <h3 className="mb-2 text-white">Missing from the archive</h3>
          <ul className="space-y-1">
            {data.missing.slice(0, MISSING_SHOWN).map((blob) => (
              <li key={`${blob.slot}-${blob.versioned_hash}`}>
                Slot {formatNumber(blob.slot)}:{' '}
                <code className="break-all text-white">{blob.versioned_hash}</code>
              </li>
            ))}
          </ul>
          {unlisted > 0 && <p className="mt-2">And {formatNumber(unlisted)} more.</p>}
        </div>
      )}
    </div>
  );
}
