"use client";

import React, { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from '@/components/NetworkLink';
import { ArrowDown, ArrowUp, CircleHelp } from 'lucide-react';
import AttributionBadge from './AttributionBadge';
import DataStateWrapper from './DataStateWrapper';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { useNetwork } from '@/hooks/useNetwork';
import { useNetworkColors, useNetworkUsage } from '@/hooks/useNetworkUsage';
import { trackEvent } from '@/lib/analytics';
import { entityPagePath } from '@/lib/entityLink';
import {
  formatAmount,
  formatPerBlob,
  networkColor,
  pickAmountUnit,
  unitLabel,
  type NetworkUsageRow,
} from '@/lib/networkUsage';
import type { BackendUsersRange } from '@/types';

const RANGE_OPTIONS: ReadonlyArray<{ value: BackendUsersRange; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'All' },
];

// All time is the default: the dashboard covers the recent windows, while
// this page is the only place the full history is visible.
const DEFAULT_RANGE: BackendUsersRange = 'all';

/** Networks requested; the backend caps the list below this. */
const BOARD_SERIES_LIMIT = 50;

function isUsersRange(value: string | null): value is BackendUsersRange {
  return RANGE_OPTIONS.some((option) => option.value === value);
}

/** Share-bar legend entries before folding the rest into "+N more". */
const SHARE_LEGEND_LIMIT = 5;

/** Bars in each row's activity sparkline. */
const ACTIVITY_BARS = 48;

type ShareMode = 'spend' | 'blobs';
type SortKey = 'cost' | 'blobs' | 'avg' | 'vsAvg';

function formatShare(percent: number): string {
  if (percent > 0 && percent < 0.1) return '<0.1%';
  return `${percent.toFixed(1)}%`;
}

function formatVsAverage(percent: number | null): string {
  if (percent === null) return '-';
  if (Math.abs(percent) < 0.5) return 'avg';
  return `${percent > 0 ? '+' : ''}${percent.toFixed(0)}%`;
}

function vsAverageClass(percent: number | null): string {
  if (percent === null || Math.abs(percent) < 0.5) return 'text-[#8a93a5]';
  return percent > 0 ? 'text-amber-200' : 'text-green-200';
}

function compareRows(left: NetworkUsageRow, right: NetworkUsageRow, key: SortKey): number {
  switch (key) {
    case 'blobs':
      return left.blobCount - right.blobCount;
    case 'avg': {
      const a = left.avgCostPerBlobWei ?? BigInt(-1);
      const b = right.avgCostPerBlobWei ?? BigInt(-1);
      return a === b ? 0 : a > b ? 1 : -1;
    }
    case 'vsAvg':
      return (left.costVsAveragePercent ?? -Infinity) - (right.costVsAveragePercent ?? -Infinity);
    case 'cost':
    default:
      return left.costWei === right.costWei ? 0 : left.costWei > right.costWei ? 1 : -1;
  }
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const peak = Math.max(1, ...values);
  const width = values.length * 3;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} 24`}
      preserveAspectRatio="none"
      className="h-6 w-28"
    >
      {values.map((value, index) => {
        const height = value > 0 ? Math.max(2, (value / peak) * 24) : 0.75;
        return (
          <rect
            key={index}
            x={index * 3}
            y={24 - height}
            width={2}
            height={height}
            fill={value > 0 ? color : '#2a2f37'}
          />
        );
      })}
    </svg>
  );
}

function HeaderHint({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="hidden rounded-sm text-[#6e7787] hover:text-bodyText focus:outline-none focus:ring-2 focus:ring-blue sm:inline-flex"
          aria-label={label}
        >
          <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{children}</TooltipContent>
    </Tooltip>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className = '',
  hint,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; desc: boolean };
  onSort: (key: SortKey) => void;
  className?: string;
  hint?: React.ReactNode;
}) {
  const active = sort.key === sortKey;
  const Icon = sort.desc ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}
      className={`px-2 py-2.5 text-right font-medium sm:px-3 ${className}`}
    >
      <span className="inline-flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          className={`inline-flex items-center gap-1 text-right sm:whitespace-nowrap ${active ? 'text-white' : ''}`}
        >
          {label}
          {active && <Icon className="h-3 w-3" aria-hidden="true" />}
        </button>
        {hint && <HeaderHint label={`About ${label}`}>{hint}</HeaderHint>}
      </span>
    </th>
  );
}

function NetworkName({ row }: { row: NetworkUsageRow }) {
  const path = row.isNetwork ? entityPagePath(row.name) : null;
  const label = (
    <span className={`truncate ${path ? 'text-blue hover:underline' : 'text-[#b4bccb]'}`}>{row.name}</span>
  );
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {row.isNetwork ? (
        <AttributionBadge user={row.name} sizeClass="h-5 w-5" textClass="text-[10px]" />
      ) : (
        <span className="h-5 w-5 shrink-0 rounded-full border border-dashed border-[#4b505b]" aria-hidden="true" />
      )}
      {path ? <Link href={path} className="min-w-0 truncate">{label}</Link> : label}
    </span>
  );
}

function SectionSkeleton() {
  return (
    <article className="rounded-lg border border-divider bg-[#14161a] p-4 sm:p-5">
      <div className="grid grid-cols-3 gap-4">
        {[0, 1, 2].map((index) => (
          <div key={index} className="space-y-2">
            <div className="h-3 w-20 rounded bg-[#26282e] animate-pulse" />
            <div className="h-6 w-28 rounded bg-[#26282e] animate-pulse" />
          </div>
        ))}
      </div>
      <div className="mt-6 h-4 rounded-full bg-[#26282e] animate-pulse" />
      <div className="mt-6 space-y-3">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="h-8 rounded bg-[#1b1d22] animate-pulse" />
        ))}
      </div>
    </article>
  );
}

function BoardInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { selectedNetwork } = useNetwork();
  const network = selectedNetwork.apiParam;

  // The URL is the only range state: pills rewrite ?range=, so a shared link
  // opens on the window it was captured at and back/forward restore it.
  const rangeParam = searchParams.get('range');
  const range: BackendUsersRange = isUsersRange(rangeParam) ? rangeParam : DEFAULT_RANGE;

  const handleRangeChange = (next: BackendUsersRange) => {
    if (next === range) return;
    trackEvent('time-range-change', { range: next, previous: range });
    // Replace rather than push: a filter change is not a navigation worth a
    // history entry. Unrelated query params survive the rewrite.
    const params = new URLSearchParams(searchParams.toString());
    params.set('range', next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const { summary, isLoading, error } = useNetworkUsage(
    range,
    network,
    ACTIVITY_BARS,
    BOARD_SERIES_LIMIT
  );
  const colors = useNetworkColors(network);
  const [shareMode, setShareMode] = React.useState<ShareMode>('spend');
  const [sort, setSort] = React.useState<{ key: SortKey; desc: boolean }>({ key: 'cost', desc: true });

  const onSort = (key: SortKey) =>
    setSort((current) => (current.key === key ? { key, desc: !current.desc } : { key, desc: true }));

  const rows = React.useMemo(() => {
    if (!summary) return [];
    // Unknown and Other are not one network each: they stay at the bottom,
    // unranked, whatever the sort.
    const networks = summary.rows.filter((row) => row.isNetwork);
    const buckets = summary.rows.filter((row) => !row.isNetwork);
    const sorted = [...networks].sort((left, right) => {
      const order = compareRows(left, right, sort.key);
      return sort.desc ? -order : order;
    });
    return [...sorted, ...buckets];
  }, [summary, sort]);

  const paidUnit = React.useMemo(
    () => pickAmountUnit(summary ? summary.rows.map((row) => row.costWei) : []),
    [summary]
  );

  const shareRows = React.useMemo(() => {
    if (!summary) return [];
    const shareOf = (row: NetworkUsageRow) =>
      shareMode === 'spend' ? row.spendSharePercent : row.blobSharePercent;
    const networks = summary.rows.filter((row) => row.isNetwork).sort((a, b) => shareOf(b) - shareOf(a));
    const buckets = summary.rows.filter((row) => !row.isNetwork);
    return [...networks, ...buckets]
      .map((row) => ({ row, share: shareOf(row), color: networkColor(colors, row.name, row.category !== 'unknown') }))
      .filter((entry) => entry.share > 0);
  }, [summary, shareMode, colors]);

  return (
    <div>
      <div
        className="mb-4 inline-flex items-center space-x-1 rounded-md bg-background/30 p-0.5"
        role="group"
        aria-label="Time window"
      >
        {RANGE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => handleRangeChange(option.value)}
            aria-pressed={option.value === range}
            className={`px-3 py-1 text-sm rounded-md transition-none ${
              option.value === range
                ? 'bg-[#1d1f23] text-white border border-divider border-b-[#282a2f] border-b-2'
                : 'text-white hover:text-white/90 border border-transparent'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <DataStateWrapper
        isLoading={isLoading && !summary}
        error={summary ? null : error}
        loadingComponent={<SectionSkeleton />}
      >
        {summary && (
          <article className="rounded-lg border border-divider bg-[#14161a] p-4 sm:p-5">
            <div className="grid grid-cols-3 gap-4">
              <div className="min-w-0">
                <div className="text-xs text-[#6e7687]">Total paid</div>
                <div className="truncate text-lg font-medium tabular-nums text-white sm:text-xl">
                  {formatAmount(summary.totalCostWei, 'eth')}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#6e7687]">Blobs posted</div>
                <div className="truncate text-lg font-medium tabular-nums text-white sm:text-xl">
                  {summary.totalBlobs.toLocaleString()}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#6e7687]">Average per blob</div>
                <div className="truncate text-lg font-medium tabular-nums text-white sm:text-xl">
                  {formatPerBlob(summary.avgCostPerBlobWei)}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#8a93a5]">
                Share of {shareMode === 'spend' ? 'blob spend' : 'blobs posted'}, by network
              </span>
              <div
                role="group"
                aria-label="Share by"
                className="inline-flex rounded-md border border-divider bg-[#17181b] p-0.5 text-xs"
              >
                {(['spend', 'blobs'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={shareMode === mode}
                    onClick={() => setShareMode(mode)}
                    className={`rounded px-2.5 py-1 transition-colors ${
                      shareMode === mode ? 'bg-[#2a2e37] text-white' : 'text-[#8a93a5] hover:text-white'
                    }`}
                  >
                    {mode === 'spend' ? 'Spend' : 'Blobs'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2 flex h-4 w-full overflow-hidden rounded-full bg-[#26282e]" role="img" aria-label={
              shareRows
                .slice(0, SHARE_LEGEND_LIMIT)
                .map((entry) => `${entry.row.name} ${formatShare(entry.share)}`)
                .join(', ')
            }>
              {shareRows.map((entry) => (
                <div
                  key={entry.row.key}
                  title={`${entry.row.name}: ${formatShare(entry.share)}`}
                  className="h-full border-r border-[#14161a] last:border-r-0"
                  style={{ width: `${entry.share}%`, backgroundColor: entry.color }}
                />
              ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#b4bccb]">
              {shareRows.slice(0, SHARE_LEGEND_LIMIT).map((entry) => (
                <li key={entry.row.key} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                  {entry.row.name}
                  <span className="tabular-nums text-[#6e7687]">{formatShare(entry.share)}</span>
                </li>
              ))}
              {shareRows.length > SHARE_LEGEND_LIMIT && (
                <li className="text-[#6e7687]">+{shareRows.length - SHARE_LEGEND_LIMIT} more</li>
              )}
            </ul>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-sm sm:min-w-[34rem]">
                <thead className="border-b border-divider text-xs text-[#8a93a5]">
                  <tr>
                    <th scope="col" className="hidden w-8 px-2 py-2.5 text-left font-medium sm:table-cell">#</th>
                    <th scope="col" className="px-2 py-2.5 text-left font-medium sm:px-3">Network</th>
                    <th scope="col" className="hidden px-3 py-2.5 text-left font-medium md:table-cell">
                      Activity
                    </th>
                    <SortHeader label="Blobs" sortKey="blobs" sort={sort} onSort={onSort} className="hidden sm:table-cell" />
                    <SortHeader label={`Paid (${unitLabel(paidUnit)})`} sortKey="cost" sort={sort} onSort={onSort} />
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-medium md:table-cell">
                      Spend share
                    </th>
                    <SortHeader label="Per blob (Gwei)" sortKey="avg" sort={sort} onSort={onSort} />
                    <SortHeader
                      label="vs avg"
                      sortKey="vsAvg"
                      sort={sort}
                      onSort={onSort}
                      className="hidden sm:table-cell"
                      hint="What this network paid per blob compared with the average blob in the window. Posting into busy, expensive blocks costs more; waiting for quiet blocks costs less."
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {rows.map((row, index) => {
                    const color = networkColor(colors, row.name, row.category !== 'unknown');
                    return (
                      <tr key={row.key} className={row.isNetwork ? '' : 'text-[#8a93a5]'}>
                        <td className="hidden px-2 py-2.5 tabular-nums text-[#6e7687] sm:table-cell">
                          {row.isNetwork ? index + 1 : ''}
                        </td>
                        <td className="max-w-[8.5rem] px-2 py-2.5 sm:max-w-[12rem] sm:px-3">
                          <NetworkName row={row} />
                        </td>
                        <td className="hidden px-3 py-2.5 md:table-cell">
                          <Sparkline values={row.activity} color={color} />
                        </td>
                        <td className="hidden px-3 py-2.5 text-right tabular-nums text-white sm:table-cell">
                          {row.blobCount.toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-white sm:px-3">
                          {formatAmount(row.costWei, paidUnit, undefined, false)}
                        </td>
                        <td className="hidden px-3 py-2.5 text-right md:table-cell">
                          <span className="inline-flex items-center justify-end gap-2">
                            <span className="tabular-nums">{formatShare(row.spendSharePercent)}</span>
                            <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-[#2a2f37] lg:block">
                              <span
                                className="block h-full rounded-full"
                                style={{ width: `${Math.min(100, row.spendSharePercent)}%`, backgroundColor: color }}
                              />
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums sm:px-3">
                          {formatPerBlob(row.avgCostPerBlobWei, false)}
                        </td>
                        <td
                          className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${vsAverageClass(row.costVsAveragePercent)}`}
                        >
                          {formatVsAverage(row.costVsAveragePercent)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        )}
      </DataStateWrapper>
    </div>
  );
}

/**
 * Who posted blobs over the chosen window and what it cost them, ranked by
 * spend. The per-blob cost against the window average is the pricing read a
 * share chart hides: two networks posting the same blobs can pay very
 * different amounts depending on when they post.
 *
 * The Suspense boundary is required: the inner component reads
 * useSearchParams for the ?range= deep link, which opts its subtree into
 * client rendering on the statically prerendered page.
 */
export default function NetworkUsageBoard() {
  return (
    <Suspense fallback={<SectionSkeleton />}>
      <BoardInner />
    </Suspense>
  );
}
