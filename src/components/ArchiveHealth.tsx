"use client";

import React from 'react';
import StatCard from './StatCard';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { CHART_CARD_CLASS } from '@/constants/chartTheme';
import { useArchiveMetrics } from '@/hooks/useArchiveMetrics';
import type { ArchiveDayUptime } from '@/types';
import { formatNumber } from '@/utils';

const SECONDS_PER_SLOT = 12;

/** Downtime past which a day reads as a real outage rather than a blip. */
const OUTAGE_SECONDS = 5 * 60;

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function formatUptime(ratio: number): string {
  // Rounding must not turn a period with an outage into a perfect one.
  return `${(Math.floor(ratio * 10_000) / 100).toFixed(2)}%`;
}

function formatDuration(seconds: number): string {
  return seconds < 120 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`;
}

function describeDay({ downSeconds }: ArchiveDayUptime): string {
  if (downSeconds === null) return 'No history';
  return downSeconds === 0 ? 'No downtime' : `Down ${formatDuration(downSeconds)}`;
}

function dayClass({ downSeconds }: ArchiveDayUptime): string {
  if (downSeconds === null) return 'h-8 bg-[#2a2f37]';
  if (downSeconds === 0) return 'h-8 bg-green';
  // Shorter as well as recolored, so a bad day does not rest on hue alone.
  return downSeconds < OUTAGE_SECONDS ? 'h-6 bg-yellow-400' : 'h-4 bg-red';
}

const LEGEND = [
  { label: 'No downtime', color: 'bg-green' },
  { label: 'Under 5 min down', color: 'bg-yellow-400' },
  { label: '5 min or more down', color: 'bg-red' },
  { label: 'No history', color: 'bg-[#2a2f37]' },
];

/** How current the archive is, and how reliably it has been up. */
export default function ArchiveHealth() {
  const { data, isLoading } = useArchiveMetrics();
  const placeholder = isLoading ? 'Checking' : 'Unavailable';
  const slots = data?.slotsBehind ?? null;
  const uptime = data?.uptime ?? null;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Behind the chain"
          value={
            slots === null
              ? placeholder
              : `${formatNumber(slots)} ${slots === 1 ? 'slot' : 'slots'} (${formatDuration(slots * SECONDS_PER_SLOT)})`
          }
          title="Slots between the current beacon slot and the newest one the archive holds"
        />
        <StatCard
          label="Uptime, 7 days"
          value={uptime ? formatUptime(uptime.week) : placeholder}
          title="Share of once-a-minute checks in which the archive was ready to serve"
        />
        <StatCard
          label="Uptime, 30 days"
          value={uptime ? formatUptime(uptime.month) : placeholder}
          title="Share of once-a-minute checks in which the archive was ready to serve"
        />
      </div>
      {uptime && (
        <div className={CHART_CARD_CLASS}>
          <h3 className="mb-3 text-sm text-white">Server downtime per day</h3>
          <ul className="flex h-8 items-end gap-0.5" aria-label="Downtime per day">
            {uptime.days.map((day) => {
              const label = `${DAY_FORMAT.format(new Date(day.date))}: ${describeDay(day)}`;
              return (
                <li key={day.date} className="h-full flex-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={label}
                        className="flex h-full w-full items-end rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                      >
                        <span className={`w-full rounded-sm ${dayClass(day)}`} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{label}</TooltipContent>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex justify-between text-xs text-[#b8bdc7]">
            <span>{DAY_FORMAT.format(new Date(uptime.days[0].date))}</span>
            <span>Today</span>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#b8bdc7]" aria-label="Legend">
            {LEGEND.map(({ label, color }) => (
              <li key={label} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-sm ${color}`} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
