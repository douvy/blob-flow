"use client";

import React from 'react';
import Link from '@/components/NetworkLink';
import { ArrowRight } from 'lucide-react';
import AttributionBadge from './AttributionBadge';
import DataStateWrapper from './DataStateWrapper';
import { useBlockDropAnimation } from '@/hooks/useBlockDropAnimation';
import { useLiveBlockList } from '@/hooks/useLiveBlockList';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNetwork } from '@/hooks/useNetwork';
import { useNetworkColors } from '@/hooks/useNetworkUsage';
import { useNow } from '@/hooks/useNow';
import {
  blobCostAtBaseFeeWei,
  blockCostWei,
  buildStreamColumns,
  percentChange,
  secondsUntilNextSlot,
  type StreamColumn,
  type StreamTx,
} from '@/lib/blobStream';
import { formatAmount, formatPerBlob, networkColor, pickAmountUnit } from '@/lib/networkUsage';
import { LATEST_BLOCKS_SAMPLE } from '@/constants';
import { attributionColorKey, formatBlobFee, truncateTxHash } from '@/utils';
import type { Block } from '@/types';

/** Columns on phones, where 30 would leave each one a few pixels wide. */
const COMPACT_COLUMNS = 14;

/** Height of one blob cell and the gap between cells, in px. */
const CELL_PX = 16;
const GAP_PX = 2;
const PITCH_PX = CELL_PX + GAP_PX;

/** Logo on the top cell of each batch, in px. */
const LOGO_PX = 14;

/** Height of the per-block fee step line above the columns, in px. */
const FEE_STRIP_PX = 52;

/** Rows a column is drawn with when no block reports its capacity. */
const FALLBACK_MAX_BLOBS = 21;

/** Legend entries shown before folding the rest into "+N more". */
const LEGEND_LIMIT = 10;

const RISING = '#f5b544';
const FALLING = '#4ade80';
const FLAT = '#8ea2ff';

type Focus =
  | { kind: 'tx'; tx: StreamTx; block: Block }
  | { kind: 'block'; block: Block; txs: StreamTx[] }
  | { kind: 'network'; key: string };

interface LegendEntry {
  key: string;
  name: string;
  attributed: boolean;
  blobs: number;
  costWei: bigint;
  color: string;
}

function parseFee(block: Block): number | null {
  const value = Number(block.baseFeeGwei);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function txKey(tx: StreamTx): string {
  return tx.attributed ? attributionColorKey(tx.name) : 'unknown';
}

/** Amounts in the stream are single transactions and blocks: Gwei reads best. */
function formatWei(value: bigint | null): string {
  return formatAmount(value, 'gwei');
}

function formatSignedPercent(value: number | null): string {
  if (value === null) return '-';
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

/**
 * Fee for every column: blocks carry their own, missed slots carry the fee
 * forward (no block, so the excess blob gas did not move).
 */
function columnFees(columns: StreamColumn[]): (number | null)[] {
  let last: number | null = null;
  return columns.map((column) => {
    if (column.kind === 'block') {
      const fee = parseFee(column.block);
      if (fee !== null) last = fee;
      return fee ?? last;
    }
    return last;
  });
}

function FeeSegment({
  previous,
  current,
  min,
  max,
}: {
  previous: number | null;
  current: number | null;
  min: number;
  max: number;
}) {
  if (current === null) return <div style={{ height: FEE_STRIP_PX }} />;

  const span = max - min;
  const toY = (fee: number) => (span > 0 ? 88 - ((fee - min) / span) * 76 : 50);
  const y = toY(current);
  const previousY = previous === null ? null : toY(previous);
  const color =
    previous === null || previous === current ? FLAT : current > previous ? RISING : FALLING;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 100"
      preserveAspectRatio="none"
      data-fee-segment
      className="block w-full overflow-visible"
      style={{ height: FEE_STRIP_PX }}
    >
      <path d={`M0 ${y} L10 ${y} L10 100 L0 100 Z`} fill={color} fillOpacity={0.08} />
      {previousY !== null && previousY !== y && (
        <path
          d={`M0 ${previousY} L0 ${y}`}
          stroke={color}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <path d={`M0 ${y} L10 ${y}`} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function TxStack({
  tx,
  block,
  colors,
  highlightKey,
  onFocus,
}: {
  tx: StreamTx;
  block: Block;
  colors: Record<string, string>;
  highlightKey: string | null;
  onFocus: (focus: Focus | null) => void;
}) {
  const color = networkColor(colors, tx.name, tx.attributed);
  const height = tx.blobCount * PITCH_PX - GAP_PX;
  const dimmed = highlightKey !== null && highlightKey !== txKey(tx);
  const blobWord = tx.blobCount === 1 ? 'blob' : 'blobs';

  return (
    <Link
      data-tx-stack
      href={`/tx/${tx.txHash}`}
      aria-label={`${tx.name}: ${tx.blobCount} ${blobWord}, paid ${formatWei(tx.costWei)}, in block ${block.number}`}
      onMouseEnter={() => onFocus({ kind: 'tx', tx, block })}
      onFocus={() => onFocus({ kind: 'tx', tx, block })}
      className={`relative block shrink-0 rounded-[3px] transition-[opacity,box-shadow] duration-150 hover:ring-2 hover:ring-white/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${dimmed ? 'opacity-20' : ''}`}
      style={{
        height,
        // One element per transaction, with hairlines between its blobs: the
        // rounded outline groups a batch while every blob stays countable.
        background: `repeating-linear-gradient(to bottom, ${color} 0 ${CELL_PX}px, rgba(10,11,14,0.55) ${CELL_PX}px ${PITCH_PX}px)`,
      }}
    >
      {tx.attributed && (
        // Sized to nearly fill the batch's top cell, so the logo reads as the
        // label for the whole stack beneath it. The wrapper is a flex box of
        // exactly the logo's size: as an inline box it would take a text
        // line's height and float the logo off center. The dark ring sits on
        // the badge itself and separates a logo from a batch drawn in its own
        // brand color (Base blue on Base blue).
        <span
          className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center justify-center"
          style={{ top: (CELL_PX - LOGO_PX) / 2, width: LOGO_PX, height: LOGO_PX }}
        >
          <AttributionBadge
            user={tx.name}
            sizeClass="h-full w-full"
            className="h-full w-full rounded-full ring-1 ring-black/70"
            px={LOGO_PX * 2}
            showTestnetLabel={false}
          />
        </span>
      )}
    </Link>
  );
}

function BlockColumn({
  column,
  rows,
  colors,
  highlightKey,
  onFocus,
}: {
  column: Extract<StreamColumn, { kind: 'block' }>;
  rows: number;
  colors: Record<string, string>;
  highlightKey: string | null;
  onFocus: (focus: Focus | null) => void;
}) {
  return (
    <div
      className="flex flex-col-reverse gap-[2px] rounded-[3px]"
      style={{
        height: rows * PITCH_PX - GAP_PX,
        background: `repeating-linear-gradient(to top, #1b1d22 0 ${CELL_PX}px, transparent ${CELL_PX}px ${PITCH_PX}px)`,
      }}
      onMouseEnter={() => onFocus({ kind: 'block', block: column.block, txs: column.txs })}
    >
      {column.txs.map((tx) => (
        <TxStack
          key={tx.txHash}
          tx={tx}
          block={column.block}
          colors={colors}
          highlightKey={highlightKey}
          onFocus={onFocus}
        />
      ))}
    </div>
  );
}

function Readout({
  focus,
  latest,
  legend,
}: {
  focus: Focus | null;
  latest: { block: Block; txs: StreamTx[] } | null;
  legend: LegendEntry[];
}) {
  const active = focus ?? (latest ? { kind: 'block' as const, ...latest } : null);
  if (!active) return null;

  if (active.kind === 'network') {
    const entry = legend.find((item) => item.key === active.key);
    if (!entry) return null;
    return (
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {entry.attributed && <AttributionBadge user={entry.name} sizeClass="h-4 w-4" px={16} />}
        <span className="font-medium text-white">{entry.name}</span>
        <span>
          {entry.blobs} {entry.blobs === 1 ? 'blob' : 'blobs'} in view
        </span>
        <span>· paid {formatWei(entry.costWei)}</span>
        <span>· {formatPerBlob(entry.blobs > 0 ? entry.costWei / BigInt(entry.blobs) : null)} per blob</span>
      </p>
    );
  }

  if (active.kind === 'tx') {
    const { tx, block } = active;
    return (
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {tx.attributed && <AttributionBadge user={tx.name} sizeClass="h-4 w-4" px={16} />}
        <span className="font-medium text-white">{tx.name}</span>
        <span>
          {tx.blobCount} {tx.blobCount === 1 ? 'blob' : 'blobs'}
        </span>
        <span>· paid {formatWei(tx.costWei)}</span>
        <span>· block {Number(block.number).toLocaleString()}</span>
        <span className="font-mono text-[#6e7687]">{truncateTxHash(tx.txHash)}</span>
      </p>
    );
  }

  const { block, txs } = active;
  const aboveTarget = block.targetBlobs > 0 && block.blobCount > block.targetBlobs;
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Link href={`/block/${block.number}`} className="font-medium text-blue hover:underline">
        Block {Number(block.number).toLocaleString()}
      </Link>
      <span>
        {block.blobCount}
        {block.maxBlobs > 0 ? `/${block.maxBlobs}` : ''} blobs
      </span>
      {block.targetBlobs > 0 && (
        <span className={aboveTarget ? 'text-amber-200' : 'text-green-200'}>
          · {aboveTarget ? 'above' : 'at or under'} target
        </span>
      )}
      <span>· base fee {formatBlobFee(block.baseFeeGwei)}</span>
      <span>· paid {formatWei(blockCostWei(txs))}</span>
      <span>
        · {txs.length} {txs.length === 1 ? 'tx' : 'txs'}
      </span>
    </p>
  );
}

function StreamStat({
  label,
  value,
  detail,
  detailClass = 'text-[#8a93a5]',
}: {
  label: string;
  value: string;
  detail?: string;
  detailClass?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-[#6e7687]">{label}</div>
      <div className="truncate text-lg font-medium tabular-nums text-white sm:text-xl">{value}</div>
      {detail && <div className={`truncate text-xs tabular-nums ${detailClass}`}>{detail}</div>}
    </div>
  );
}

function StreamSkeleton() {
  return (
    <article className="rounded-lg border border-divider bg-[#14161a] p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="space-y-2">
            <div className="h-3 w-20 rounded bg-[#26282e] animate-pulse" />
            <div className="h-6 w-28 rounded bg-[#26282e] animate-pulse" />
          </div>
        ))}
      </div>
      <div className="mt-6 h-[400px] rounded bg-[#1b1d22] animate-pulse" />
    </article>
  );
}

/**
 * Every blob in the most recent blocks, one column per slot and one cell per
 * blob, colored by the network that paid for it. The fee line above the
 * columns steps with each block's blob base fee, so a run of full columns and
 * the price it moved sit on the same axis.
 */
export default function BlobStream() {
  const { selectedNetwork } = useNetwork();
  const network = selectedNetwork.apiParam;
  // Shares the hero's ['latest-blocks', network, 30] cache entry and live fold.
  const { blocks, isLoading, error } = useLiveBlockList(LATEST_BLOCKS_SAMPLE);
  const colors = useNetworkColors(network);
  const compact = useMediaQuery('(max-width: 639px)');
  const now = useNow();
  const [focus, setFocus] = React.useState<Focus | null>(null);

  const columns = React.useMemo(
    () => buildStreamColumns(blocks, compact ? COMPACT_COLUMNS : LATEST_BLOCKS_SAMPLE),
    [blocks, compact]
  );

  const blockColumns = React.useMemo(
    () => columns.filter((column): column is Extract<StreamColumn, { kind: 'block' }> => column.kind === 'block'),
    [columns]
  );
  const latest = blockColumns.length > 0 ? blockColumns[blockColumns.length - 1] : null;
  const oldest = blockColumns.length > 0 ? blockColumns[0] : null;

  const rows = Math.max(
    FALLBACK_MAX_BLOBS,
    ...blockColumns.map((column) => Math.max(column.block.maxBlobs, column.block.blobCount))
  );
  const target = latest?.block.targetBlobs ?? 0;
  const max = latest?.block.maxBlobs ?? 0;

  const fees = React.useMemo(() => columnFees(columns), [columns]);
  const knownFees = fees.filter((fee): fee is number => fee !== null);
  const feeMin = knownFees.length > 0 ? Math.min(...knownFees) : 0;
  const feeMax = knownFees.length > 0 ? Math.max(...knownFees) : 0;

  const legend = React.useMemo<LegendEntry[]>(() => {
    const entries = new Map<string, LegendEntry>();
    for (const column of blockColumns) {
      for (const tx of column.txs) {
        const key = txKey(tx);
        const entry = entries.get(key) ?? {
          key,
          name: tx.attributed ? tx.name : 'Unknown',
          attributed: tx.attributed,
          blobs: 0,
          costWei: BigInt(0),
          color: networkColor(colors, tx.name, tx.attributed),
        };
        entry.blobs += tx.blobCount;
        entry.costWei += tx.costWei ?? BigInt(0);
        entries.set(key, entry);
      }
    }
    return Array.from(entries.values()).sort((left, right) => right.blobs - left.blobs);
  }, [blockColumns, colors]);

  const windowBlobs = legend.reduce((sum, entry) => sum + entry.blobs, 0);
  const windowCost = legend.reduce((sum, entry) => sum + entry.costWei, BigInt(0));
  const latestFee = latest ? parseFee(latest.block) : null;
  const oldestFee = oldest ? parseFee(oldest.block) : null;
  const feeChange =
    latestFee !== null && oldestFee !== null ? percentChange(oldestFee, latestFee) : null;
  const perBlobWei = latest ? blobCostAtBaseFeeWei(latest.block.baseFeeGwei) : null;
  const avgBlobs = blockColumns.length > 0 ? windowBlobs / blockColumns.length : 0;
  const countdown = latest ? secondsUntilNextSlot(latest.block.timestamp, now) : null;
  const highlightKey = focus?.kind === 'network' ? focus.key : focus?.kind === 'tx' ? txKey(focus.tx) : null;

  const gridRef = React.useRef<HTMLDivElement>(null);
  const columnKeys = React.useMemo(() => columns.map((column) => column.key), [columns]);
  useBlockDropAnimation(gridRef, columnKeys);

  const gridTemplate = { gridTemplateColumns: `repeat(${columns.length + 1}, minmax(0, 1fr))` };
  const chartHeight = rows * PITCH_PX - GAP_PX;
  const lineTop = (blobs: number) => FEE_STRIP_PX + (rows - blobs) * PITCH_PX - GAP_PX / 2;

  return (
    <section aria-labelledby="blob-stream-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="blob-stream-heading" className="text-2xl font-windsor-bold text-white">
            Blob Stream
          </h2>
          <p className="mt-1 text-sm text-[#8a93a5]">
            Every blob in the latest blocks, stacked by who paid for it.
          </p>
        </div>
        <Link
          href="/blocks"
          className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-blue hover:underline"
        >
          View all blocks <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <DataStateWrapper
        isLoading={isLoading && blocks.length === 0}
        error={blocks.length === 0 ? error : null}
        loadingComponent={<StreamSkeleton />}
      >
        <article className="rounded-lg border border-divider bg-[#14161a] p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StreamStat
              label="Blob base fee"
              value={latest ? formatBlobFee(latest.block.baseFeeGwei) : '-'}
              detail={
                feeChange === null
                  ? undefined
                  : `${formatSignedPercent(feeChange)} over ${blockColumns.length} blocks`
              }
              detailClass={
                feeChange === null || Math.abs(feeChange) < 0.05
                  ? 'text-[#8a93a5]'
                  : feeChange > 0
                    ? 'text-amber-200'
                    : 'text-green-200'
              }
            />
            <StreamStat
              label="Cost per blob now"
              value={formatPerBlob(perBlobWei)}
              detail="at the latest base fee"
            />
            <StreamStat
              label="Paid in view"
              value={windowBlobs > 0 ? formatAmount(windowCost, pickAmountUnit([windowCost])) : '-'}
              detail={`${windowBlobs.toLocaleString()} blobs`}
            />
            <StreamStat
              label="Blobs per block"
              value={avgBlobs.toFixed(1)}
              detail={target > 0 ? `target ${target}, max ${max}` : undefined}
            />
          </div>

          <div
            className="relative mt-5 pr-0 sm:pr-16"
            onMouseLeave={() => setFocus(null)}
          >
            {/* Target and max guides span every column. Above target is where
                blocks push the excess blob gas, and with it the fee, upward. */}
            {target > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 sm:right-16 rounded-sm bg-amber-300/[0.05]"
                style={{ top: lineTop(max > 0 ? max : rows), height: (Math.min(max || rows, rows) - target) * PITCH_PX }}
              />
            )}
            {target > 0 && (
              <div aria-hidden="true" className="pointer-events-none absolute left-0 right-0 z-10" style={{ top: lineTop(target) }}>
                <div className="border-t border-dashed border-white/40 sm:mr-16" />
                <span className="absolute -top-2 right-0 hidden text-[11px] text-[#8a93a5] sm:block">
                  Target {target}
                </span>
              </div>
            )}
            {max > 0 && (
              <div aria-hidden="true" className="pointer-events-none absolute left-0 right-0" style={{ top: lineTop(max) }}>
                <div className="border-t border-white/15 sm:mr-16" />
                <span className="absolute -top-2 right-0 hidden text-[11px] text-[#6e7687] sm:block">
                  Max {max}
                </span>
              </div>
            )}
            {latestFee !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 hidden w-16 pl-2 text-[11px] leading-tight text-[#8a93a5] sm:block"
              >
                <div>Base fee</div>
                <div className="text-[#8ea2ff]">{feeMax === feeMin ? 'flat' : `${formatSignedPercent(feeChange)}`}</div>
              </div>
            )}

            {/* Clips the stream while it slides: arriving blocks land in the
                slot-being-built position, then everything shifts left. */}
            <div className="overflow-hidden">
              <div ref={gridRef} className="grid" style={gridTemplate}>
                {columns.map((column, index) => (
                  <div key={column.key} data-column-key={column.key} className="min-w-0">
                    <FeeSegment
                      previous={index > 0 ? fees[index - 1] : null}
                      current={fees[index]}
                      min={feeMin}
                      max={feeMax}
                    />
                    <div className="px-[1.5px] sm:px-[2px]">
                      {column.kind === 'block' ? (
                        <BlockColumn
                          column={column}
                          rows={rows}
                          colors={colors}
                          highlightKey={highlightKey}
                          onFocus={setFocus}
                        />
                      ) : (
                        <div
                          title="Missed slot: no block was proposed"
                          className="rounded-[3px] border border-[#2a2d34]"
                          style={{
                            height: chartHeight,
                            background:
                              'repeating-linear-gradient(135deg, transparent 0 4px, rgba(255,255,255,0.05) 4px 6px)',
                          }}
                        />
                      )}
                    </div>
                    <div
                      data-column-label
                      className={`mt-1 text-center text-[10px] tabular-nums ${
                        column.kind === 'missed'
                          ? 'text-[#4b505b]'
                          : column.block.targetBlobs > 0 && column.block.blobCount > column.block.targetBlobs
                            ? 'text-amber-200'
                            : 'text-[#6e7687]'
                      }`}
                    >
                      {column.kind === 'block' ? column.block.blobCount : '–'}
                    </div>
                  </div>
                ))}

                {/* The slot being built now. */}
                <div className="min-w-0" aria-live="off">
                  <div style={{ height: FEE_STRIP_PX }} />
                  <div className="px-[1.5px] sm:px-[2px]">
                    <div
                      className="rounded-[3px] border border-dashed border-blue/50 bg-blue/[0.04] motion-safe:animate-pulse"
                      style={{ height: chartHeight }}
                    />
                  </div>
                  <div className="mt-1 text-center text-[10px] tabular-nums text-blue">
                    {countdown === null ? 'next' : countdown === 0 ? 'now' : `${countdown}s`}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-[#6e7687]">
            <span>1 square = 1 blob · 1 column = 1 slot · hatched = missed slot</span>
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 rounded" style={{ backgroundColor: RISING }} /> fee rose
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 rounded" style={{ backgroundColor: FALLING }} /> fee fell
              </span>
            </span>
          </div>

          <div className="mt-4 min-h-[2.5rem] rounded-md border border-[#292e35] bg-[#17181b] px-3 py-2 text-sm text-[#b4bccb]">
            <Readout focus={focus} latest={latest} legend={legend} />
          </div>

          {legend.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#b4bccb]" aria-label="Networks in view">
              {legend.slice(0, LEGEND_LIMIT).map((entry) => (
                <li key={entry.key}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-white/5 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
                    onMouseEnter={() => setFocus({ kind: 'network', key: entry.key })}
                    onMouseLeave={() => setFocus(null)}
                    onFocus={() => setFocus({ kind: 'network', key: entry.key })}
                    onBlur={() => setFocus(null)}
                  >
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                    <span>{entry.name}</span>
                    <span className="tabular-nums text-[#6e7687]">{entry.blobs}</span>
                  </button>
                </li>
              ))}
              {legend.length > LEGEND_LIMIT && (
                <li className="px-1 py-0.5 text-[#6e7687]">+{legend.length - LEGEND_LIMIT} more</li>
              )}
            </ul>
          )}
        </article>
      </DataStateWrapper>
    </section>
  );
}
