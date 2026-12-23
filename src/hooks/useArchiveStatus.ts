"use client";

import { useApiData } from './useApiData';
import { api } from '../lib/api';
import { checkRawBlobAvailability, type RawBlobAvailability } from '../lib/api/rawBlob';
import { ARCHIVE_PROBE_BLOCKS, selectProbeBlock } from '../lib/archive';
import { DEFAULT_NETWORK } from '../constants';
import { beaconSlotForBlob } from '../utils';

const ARCHIVE_STATUS_REFRESH_MS = 60_000;

/**
 * Whether the archive is keeping up, judged by asking it for a real mainnet
 * blob from about ten minutes ago. Always mainnet, whichever network the page
 * is viewed under, because that is all the archive holds.
 */
export function useArchiveStatus() {
  return useApiData<RawBlobAvailability>(
    async () => {
      const network = DEFAULT_NETWORK.apiParam;
      const pricing = await api.getBlobPricing(network, ARCHIVE_PROBE_BLOCKS);
      const blockNumber = selectProbeBlock(pricing.recentBlocks);
      if (blockNumber === null) throw new Error('No recent blob to check the archive with.');

      const block = await api.getBlockByNumber(blockNumber, network);
      const blob = block?.blobs.find((candidate) => candidate.versioned_hash);
      const slot = blob ? beaconSlotForBlob(blob) : null;
      if (!blob?.versioned_hash || slot === null) {
        throw new Error('No recent blob to check the archive with.');
      }

      return checkRawBlobAvailability(slot, blob.versioned_hash, network);
    },
    ['archive-status'],
    { refetchInterval: ARCHIVE_STATUS_REFRESH_MS }
  );
}
