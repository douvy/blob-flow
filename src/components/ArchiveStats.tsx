"use client";

import React from 'react';
import StatCard from './StatCard';
import { useApiData } from '../hooks/useApiData';
import { useArchiveStatus } from '../hooks/useArchiveStatus';
import { api } from '../lib/api';
import type { RawBlobAvailability } from '../lib/api/rawBlob';
import { BLOB_ARCHIVE_FIRST_SLOT, DEFAULT_NETWORK } from '../constants';
import { blobCountToBytes, formatDataVolume, formatNumber } from '../utils';

const STATUS_DISPLAY: Record<RawBlobAvailability, { label: string; dot: string }> = {
  available: { label: 'Available', dot: 'bg-green' },
  pending: { label: 'Delayed', dot: 'bg-yellow-400' },
  missing: { label: 'Missing', dot: 'bg-red' },
  error: { label: 'Unreachable', dot: 'bg-red' },
};

/** Headline archive figures. Always mainnet, the only network archived. */
export default function ArchiveStats() {
  const { data: stats } = useApiData(
    () => api.getStats(DEFAULT_NETWORK.apiParam),
    ['stats', DEFAULT_NETWORK.apiParam]
  );
  const { data: availability, error, isLoading } = useArchiveStatus();

  const blobs = stats?.data.totalConfirmedBlobs;
  const status = availability ? STATUS_DISPLAY[availability] : null;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        label="Recent blobs"
        title="Whether the archive has a mainnet blob from about ten minutes ago, checked every minute"
        value={
          status ? (
            <span className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
              {status.label}
            </span>
          ) : isLoading && !error ? (
            'Checking'
          ) : (
            'Unknown'
          )
        }
      />
      <StatCard
        label="Covers since"
        value="Mar 13, 2024"
        title={`Slot ${formatNumber(BLOB_ARCHIVE_FIRST_SLOT)}, the Dencun fork`}
      />
      <StatCard
        label="Mainnet blobs onchain"
        value={blobs ? formatNumber(blobs) : '-'}
        title="Confirmed blobs since Dencun, as counted by our indexer rather than the archive"
      />
      <StatCard
        label="Onchain blob data"
        value={blobs ? formatDataVolume(blobCountToBytes(blobs)) : '-'}
        title="128 KiB per blob, before any compression"
      />
    </div>
  );
}
