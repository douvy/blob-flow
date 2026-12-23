import { BLOB_ARCHIVE_BEACON_URL } from '@/constants';
import type { BlobPricingRecentBlock } from '@/types';

/**
 * How far behind the newest indexed block the health probe looks. The archive
 * normally trails the chain by a few minutes, so probing the tip would report
 * a healthy archive as behind.
 */
export const ARCHIVE_PROBE_AGE_MS = 10 * 60 * 1000;

/** Blocks to scan for a probe target: 15 minutes of slots, past the age above. */
export const ARCHIVE_PROBE_BLOCKS = 75;

/**
 * The newest blob-carrying block old enough that the archive should have it.
 * Age is measured against the newest block in the list rather than the
 * visitor's clock, which may be wrong.
 */
export function selectProbeBlock(
  blocks: Pick<BlobPricingRecentBlock, 'blockNumber' | 'blockTimestamp' | 'blobCount'>[]
): number | null {
  const times = blocks.map((block) => Date.parse(block.blockTimestamp));
  const newest = Math.max(...times);

  let selected: number | null = null;
  blocks.forEach((block, index) => {
    if (block.blobCount <= 0 || !(newest - times[index] >= ARCHIVE_PROBE_AGE_MS)) return;
    if (selected === null || block.blockNumber > selected) selected = block.blockNumber;
  });
  return selected;
}

/** A real Arbitrum One blob from July 2026, long expired from beacon nodes. */
const EXAMPLE_SLOT = 14736343;
const EXAMPLE_HASH = '0x01d94a76ca7e09b5d9f7d82eb108b18eec61a0cd43baf24ae0aef21bae1b7f33';
const EXAMPLE_BLOCK = 25500000;

/** Nitro flags for an operator who runs a beacon node: the archive fills in expired blobs. */
export const NITRO_FALLBACK_FLAGS = `--parent-chain.blob-client.beacon-url=http://localhost:3500 \\
--parent-chain.blob-client.secondary-beacon-url=${BLOB_ARCHIVE_BEACON_URL}`;

/** Nitro flags for an operator with no beacon node of their own. */
export const NITRO_ONLY_FLAGS = `--parent-chain.blob-client.beacon-url=${BLOB_ARCHIVE_BEACON_URL}`;

/** The same kind of request Nitro makes for a batch. */
export const BEACON_REQUEST = `curl -fsS -o blobs.json \\
  "${BLOB_ARCHIVE_BEACON_URL}/eth/v1/beacon/blobs/${EXAMPLE_SLOT}?versioned_hashes=${EXAMPLE_HASH}"`;

/** Download one blob knowing only its versioned hash. Needs curl and jq. */
export function singleBlobScript(siteUrl: string, apiUrl: string): string {
  return `HASH=${EXAMPLE_HASH}

# Look up the slot the blob landed in
SLOT=$(curl -fsS "${apiUrl}/blob/by-hash/$HASH?network=mainnet" | jq -r .data.slot)

# Save the raw 131,072 bytes
curl -fsS -o "$HASH.bin" "${siteUrl}/api/raw-blob?slot=$SLOT&versioned_hash=$HASH"`;
}

/** Download every blob in a block. Needs curl and jq. */
export function blockBlobsScript(siteUrl: string, apiUrl: string): string {
  return `BLOCK=${EXAMPLE_BLOCK}

curl -fsS "${apiUrl}/block/$BLOCK?network=mainnet" |
  jq -r '.data.blobs[] | "\\(.slot) \\(.versioned_hash)"' |
  while read -r SLOT HASH; do
    curl -fsS --retry 5 -o "$HASH.bin" \\
      "${siteUrl}/api/raw-blob?slot=$SLOT&versioned_hash=$HASH"
  done`;
}
