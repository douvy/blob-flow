import type { BlobResponse, Block } from '@/types';
import { costToWei } from '@/utils';

/** Beacon chain slot length. Every network the app serves uses 12s slots. */
export const SLOT_SECONDS = 12;

/** One blob transaction inside a block, as the stream draws it. */
export interface StreamTx {
  txHash: string;
  /** Attribution display name, or 'Unknown' for an unattributed sender. */
  name: string;
  attributed: boolean;
  fromAddress: string;
  blobCount: number;
  /** Summed cost of this transaction's blobs in wei; null when no row carried one. */
  costWei: bigint | null;
}

export type StreamColumn =
  | { kind: 'block'; key: string; block: Block; txs: StreamTx[] }
  | { kind: 'missed'; key: string };

function blobCostWei(blob: BlobResponse): bigint | null {
  return costToWei(blob.total_cost_wei ?? blob.total_cost_eth);
}

/**
 * Groups a block's blob rows into transactions, in block order (by tx index,
 * then first appearance), so the stream can stack them the way the builder
 * packed them. The indexer sends one row per blob; a multi-blob transaction
 * arrives as several rows sharing a hash.
 */
export function groupBlockTransactions(blobs: BlobResponse[]): StreamTx[] {
  const byHash = new Map<string, { tx: StreamTx; order: number; costKnown: boolean }>();

  blobs.forEach((blob, index) => {
    const existing = byHash.get(blob.tx_hash);
    const cost = blobCostWei(blob);
    if (existing) {
      existing.tx.blobCount += 1;
      if (cost !== null) {
        existing.tx.costWei = (existing.tx.costWei ?? BigInt(0)) + cost;
      }
      return;
    }

    const name = blob.user_attribution?.trim();
    byHash.set(blob.tx_hash, {
      order: blob.tx_index ?? Number.MAX_SAFE_INTEGER - blobs.length + index,
      costKnown: cost !== null,
      tx: {
        txHash: blob.tx_hash,
        name: name || 'Unknown',
        attributed: Boolean(name),
        fromAddress: blob.from_address,
        blobCount: 1,
        costWei: cost,
      },
    });
  });

  return Array.from(byHash.values())
    .sort((left, right) => left.order - right.order)
    .map((entry) => entry.tx);
}

/**
 * Lays recent blocks out oldest to newest, one column per slot, with an empty
 * column for every slot no block landed in. Keeps the newest `maxColumns`.
 *
 * Missed slots are inferred from timestamps, which on the beacon chain are
 * exactly slot-aligned, so a gap of 24s is one missed slot. The gap is capped
 * so a hole in the indexed window (not a run of missed slots) cannot flood the
 * stream with empty columns.
 */
export function buildStreamColumns(
  blocks: Block[],
  maxColumns: number,
  maxMissedPerGap = 3
): StreamColumn[] {
  const ordered = [...blocks].sort((left, right) => Number(left.number) - Number(right.number));
  const columns: StreamColumn[] = [];

  ordered.forEach((block, index) => {
    const previous = ordered[index - 1];
    if (previous && Number(block.number) === Number(previous.number) + 1) {
      const gapSeconds = (Date.parse(block.timestamp) - Date.parse(previous.timestamp)) / 1000;
      const missed = Math.round(gapSeconds / SLOT_SECONDS) - 1;
      if (Number.isFinite(missed) && missed > 0 && missed <= maxMissedPerGap) {
        for (let slot = 0; slot < missed; slot++) {
          columns.push({ kind: 'missed', key: `missed-${previous.number}-${slot}` });
        }
      }
    }

    columns.push({
      kind: 'block',
      key: block.number,
      block,
      txs: groupBlockTransactions(block.blobs),
    });
  });

  return columns.slice(-maxColumns);
}

/**
 * Seconds until the slot after the newest block opens, given that block's
 * timestamp. Clamped at zero: once the slot is due, the stream shows the next
 * block as imminent rather than counting into negatives while it propagates.
 */
export function secondsUntilNextSlot(latestBlockTimestamp: string, nowMs: number): number | null {
  const latestMs = Date.parse(latestBlockTimestamp);
  if (!Number.isFinite(latestMs)) return null;

  const elapsedSeconds = (nowMs - latestMs) / 1000;
  // A slot or more behind means the next block is due (or late); report due
  // now rather than cycling a countdown that implies everything is fine.
  if (elapsedSeconds >= SLOT_SECONDS) return 0;
  return Math.max(0, Math.ceil(SLOT_SECONDS - elapsedSeconds));
}

/** Sum of a block's known blob costs in wei; null when no blob carried a cost. */
export function blockCostWei(txs: StreamTx[]): bigint | null {
  let total: bigint | null = null;
  for (const tx of txs) {
    if (tx.costWei !== null) total = (total ?? BigInt(0)) + tx.costWei;
  }
  return total;
}

/** Blob gas a single blob consumes (EIP-4844 GAS_PER_BLOB). */
export const BLOB_GAS_PER_BLOB = 131072;

/** A decimal Gwei string as integer wei; null when it is not a plain decimal. */
export function gweiToWei(gwei: string): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(gwei.trim());
  if (!match) return null;
  const fraction = (match[2] ?? '').slice(0, 9).padEnd(9, '0');
  return BigInt(match[1]) * BigInt(1_000_000_000) + BigInt(fraction);
}

/** What one blob costs at a block's blob base fee, in wei; null when the fee is unknown. */
export function blobCostAtBaseFeeWei(baseFeeGwei: string): bigint | null {
  const feeWei = gweiToWei(baseFeeGwei);
  if (feeWei === null || feeWei === BigInt(0)) return null;
  return feeWei * BigInt(BLOB_GAS_PER_BLOB);
}

/**
 * Percent change from the first to the last value; null when either is
 * missing or the start is zero.
 */
export function percentChange(from: number, to: number): number | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0) return null;
  return ((to - from) / from) * 100;
}

/** More new columns than this at once is a reload or a reconnect, not a live arrival. */
export const MAX_ANIMATED_ARRIVALS = 3;

/**
 * Columns that just arrived at the newest end of the stream, given the keys
 * that were on screen before. Returns an empty list (animate nothing) on the
 * first render, when nothing is new, when an arrival landed anywhere but the
 * end (a reorg rewrote history), or when so many arrived at once that the
 * view was effectively replaced: a network switch or a reconnect snapshot
 * should not rain blobs down the whole chart.
 */
export function arrivedColumnKeys(previous: ReadonlySet<string> | null, keys: string[]): string[] {
  if (!previous || previous.size === 0) return [];

  let firstNew = keys.length;
  while (firstNew > 0 && !previous.has(keys[firstNew - 1])) firstNew -= 1;
  const arrived = keys.slice(firstNew);

  if (arrived.length === 0 || arrived.length > MAX_ANIMATED_ARRIVALS) return [];
  if (keys.slice(0, firstNew).some((key) => !previous.has(key))) return [];
  return arrived;
}
