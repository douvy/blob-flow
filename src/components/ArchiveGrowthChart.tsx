"use client";

import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DataStateWrapper from './DataStateWrapper';
import { ChartTooltipFrame, ChartTooltipRow } from './charts/ChartTooltip';
import { useApiData } from '@/hooks/useApiData';
import { useNetworkColors } from '@/hooks/useNetworkUsage';
import { api } from '@/lib/api';
import {
  buildArchiveGrowth,
  type ArchiveGrowthMode,
  type ArchiveGrowthPoint,
} from '@/lib/archiveGrowth';
import { networkColor } from '@/lib/networkUsage';
import { DEFAULT_NETWORK } from '@/constants';
import {
  AXIS_LINE,
  AXIS_STROKE,
  AXIS_TICK,
  CHART_CARD_CLASS,
  GRID_STROKE,
} from '@/constants/chartTheme';
import type { BackendAttributionUsageChartResponse } from '@/types';
import { formatDataVolume } from '@/utils';

/** Networks requested. Comfortably more than are drawn, since the backend ranks by its own measure. */
const SERIES_LIMIT = 12;

/** History only gains one bucket a day, and the response is large. */
const STALE_MS = 10 * 60_000;

const MODES: { value: ArchiveGrowthMode; label: string }[] = [
  { value: 'total', label: 'Total' },
  { value: 'daily', label: 'Per day' },
];

/** Bytes per axis unit, so ticks land on round terabytes and gigabytes. */
const AXIS_UNIT: Record<ArchiveGrowthMode, { bytes: number; label: string }> = {
  total: { bytes: 1024 ** 4, label: 'TB' },
  daily: { bytes: 1024 ** 3, label: 'GB' },
};

const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const DAY_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/** Round axis ticks from zero to just past the largest value. */
function axisTicks(max: number): number[] {
  const magnitude = 10 ** Math.floor(Math.log10(max || 1));
  const step = [0.2, 0.5, 1, 2].map((factor) => factor * magnitude).find((size) => max / size <= 5);
  const size = step ?? 2 * magnitude;
  const count = Math.ceil(max / size);
  return Array.from({ length: count + 1 }, (_, index) => Number((index * size).toPrecision(6)));
}

/** Size of the archive over time, stacked by the network that posted the blobs. */
export default function ArchiveGrowthChart() {
  const network = DEFAULT_NETWORK.apiParam;
  const [mode, setMode] = React.useState<ArchiveGrowthMode>('total');
  const { data, isLoading, error } = useApiData<BackendAttributionUsageChartResponse>(
    () => api.getAttributionUsageChart('all', network, 'day', SERIES_LIMIT),
    ['archive-growth', network],
    { staleTime: STALE_MS }
  );
  const colors = useNetworkColors(network);
  const growth = React.useMemo(() => (data ? buildArchiveGrowth(data) : null), [data]);

  const unit = AXIS_UNIT[mode];
  const points = growth?.[mode] ?? [];
  const series = growth?.series ?? [];
  const latest = points.at(-1);
  const ticks = axisTicks(Math.max(0, ...points.map((point) => point.total)) / unit.bytes);

  const summary = latest
    ? mode === 'total'
      ? `${formatDataVolume(latest.total)} archived so far.`
      : `${formatDataVolume(latest.total)} added per day over the last full week.` +
        (growth?.busiestDay
          ? ` The busiest day was ${DAY_FORMAT.format(new Date(growth.busiestDay.date))}, with ${formatDataVolume(growth.busiestDay.bytes)}.`
          : '')
    : '';

  return (
    <div className={CHART_CARD_CLASS}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <p className="min-h-5 text-sm text-[#b8bdc7]">{summary}</p>
        <div
          role="group"
          aria-label="Chart view"
          className="flex rounded-md border border-divider p-0.5 text-xs"
        >
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => setMode(option.value)}
              className={`rounded px-2.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B55E6] ${
                mode === option.value ? 'bg-[#23252a] text-white' : 'text-[#b8bdc7] hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <DataStateWrapper
        isLoading={isLoading && !data}
        error={data ? null : error}
        loadingComponent={<div className="h-80 animate-pulse rounded bg-[#1b1d22]" />}
      >
        {points.length === 0 ? (
          <div className="flex h-80 items-center justify-center text-sm text-[#b8bdc7]">
            No archive history available.
          </div>
        ) : (
          <>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} opacity={0.4} />
                  <XAxis
                    dataKey="date"
                    stroke={AXIS_STROKE}
                    tick={AXIS_TICK}
                    axisLine={AXIS_LINE}
                    tickLine={AXIS_LINE}
                    tickFormatter={(date: string) => MONTH_FORMAT.format(new Date(date))}
                    minTickGap={48}
                  />
                  <YAxis
                    stroke={AXIS_STROKE}
                    tick={AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    ticks={ticks}
                    domain={[0, ticks[ticks.length - 1]]}
                    tickFormatter={(value: number) => `${value} ${unit.label}`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      const point = payload?.[0]?.payload as ArchiveGrowthPoint | undefined;
                      if (!active || !point) return null;
                      const day = DAY_FORMAT.format(new Date(point.date));
                      return (
                        <ChartTooltipFrame label={mode === 'total' ? day : `Week ending ${day}`}>
                          <ChartTooltipRow
                            label={mode === 'total' ? 'Total' : 'Average per day'}
                            value={formatDataVolume(point.total)}
                          />
                          {/* Top band first, matching the stack. */}
                          {[...series]
                            .reverse()
                            .filter(({ key }) => point.bytes[key] > 0)
                            .map(({ key, name }) => (
                              <ChartTooltipRow
                                key={key}
                                swatchColor={networkColor(colors, name)}
                                label={name}
                                value={formatDataVolume(point.bytes[key])}
                              />
                            ))}
                        </ChartTooltipFrame>
                      );
                    }}
                  />
                  {series.map(({ key, name }) => (
                    <Area
                      key={key}
                      type="linear"
                      dataKey={(point: ArchiveGrowthPoint) => point.bytes[key] / unit.bytes}
                      name={name}
                      stackId="archive"
                      // The surface-colored edge keeps neighboring bands apart.
                      stroke="#14161a"
                      strokeWidth={1}
                      fill={networkColor(colors, name)}
                      fillOpacity={0.85}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#b8bdc7]">
              {series.map(({ key, name }) => (
                <li key={key} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: networkColor(colors, name) }}
                    aria-hidden="true"
                  />
                  {name}
                </li>
              ))}
            </ul>
          </>
        )}
      </DataStateWrapper>
    </div>
  );
}
