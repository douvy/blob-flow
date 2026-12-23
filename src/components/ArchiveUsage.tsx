"use client";

import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import StatCard from './StatCard';
import { ChartTooltipFrame, ChartTooltipRow } from './charts/ChartTooltip';
import {
  AXIS_LINE,
  AXIS_STROKE,
  AXIS_TICK,
  CHART_CARD_CLASS,
  COLORS,
  GRID_STROKE,
} from '@/constants/chartTheme';
import { useArchiveMetrics } from '@/hooks/useArchiveMetrics';
import type { ArchiveDayUsage } from '@/types';
import { formatDataVolume, formatNumber } from '@/utils';

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const COUNT_FORMAT = new Intl.NumberFormat('en-US', { notation: 'compact' });

function formatHitRate(cached: number, requests: number): string {
  return requests > 0 ? `${((cached / requests) * 100).toFixed(1)}%` : '-';
}

/**
 * Traffic through the public beacon host. Renders nothing, heading included,
 * on a deployment with no analytics source.
 */
export default function ArchiveUsage({ children }: { children: React.ReactNode }) {
  const { data } = useArchiveMetrics();
  const days = data?.usage;
  if (!days) return null;

  const total = days.reduce(
    (sum, day) => ({
      requests: sum.requests + day.requests,
      bytes: sum.bytes + day.bytes,
      cached: sum.cached + day.cachedRequests,
    }),
    { requests: 0, bytes: 0, cached: 0 }
  );

  return (
    <>
      {children}
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Blob requests" value={formatNumber(total.requests)} />
          <StatCard label="Data served" value={formatDataVolume(total.bytes)} />
          <StatCard
            label="Cache hit rate"
            value={formatHitRate(total.cached, total.requests)}
            title="Share of blob requests answered by Cloudflare without reaching the archive"
          />
        </div>
        <div className={CHART_CARD_CLASS}>
          <p className="mb-3 text-sm text-[#b8bdc7]">Blob requests per day</p>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID_STROKE} opacity={0.4} />
                <XAxis
                  dataKey="date"
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  axisLine={AXIS_LINE}
                  tickLine={false}
                  tickFormatter={(date: string) => DAY_FORMAT.format(new Date(date))}
                />
                <YAxis
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  allowDecimals={false}
                  tickFormatter={(value: number) => COUNT_FORMAT.format(value)}
                />
                <Tooltip
                  cursor={{ fill: '#ffffff', opacity: 0.05 }}
                  content={({ active, payload }) => {
                    const day = payload?.[0]?.payload as ArchiveDayUsage | undefined;
                    if (!active || !day) return null;
                    const label = DAY_FORMAT.format(new Date(day.date));
                    return (
                      <ChartTooltipFrame
                        label={day === days.at(-1) ? `${label}, so far` : label}
                      >
                        <ChartTooltipRow label="Requests" value={formatNumber(day.requests)} />
                        <ChartTooltipRow label="Data served" value={formatDataVolume(day.bytes)} />
                        <ChartTooltipRow
                          label="Cache hit rate"
                          value={formatHitRate(day.cachedRequests, day.requests)}
                        />
                      </ChartTooltipFrame>
                    );
                  }}
                />
                <Bar
                  dataKey="requests"
                  fill={COLORS.blue}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </>
  );
}
