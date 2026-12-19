"use client";

import React, { useRef } from 'react';
import ChartViewLink from './ChartViewLink';
import { Maximize2 } from 'lucide-react';
import { useChartData } from '../hooks/useChartData';
import DataStateWrapper from './DataStateWrapper';
import { CHART_VIEWS, ChartView } from './charts/chartViews';
import ChartCardActions from './charts/ChartCardActions';
import { CHART_CARD_CLASS } from '../constants/chartTheme';
import type { ChartDataset } from '../types';

// The base fee trend already leads the hero, so it's omitted here to avoid a
// duplicate graph. Its enlarged view stays reachable at /charts/base-fee.
const DATA_TRENDS_VIEWS = CHART_VIEWS.filter((view) => view.id !== 'base-fee');

const CHART_GRID_CLASS = 'grid grid-cols-1 gap-6 lg:grid-cols-2';

// With an odd number of cards the last one spans both columns, so the grid
// never ends on a hole.
function spanClass(index: number): string {
  const isOddLast = DATA_TRENDS_VIEWS.length % 2 === 1 && index === DATA_TRENDS_VIEWS.length - 1;
  return isOddLast ? 'lg:col-span-2' : '';
}

function DashboardChartCard({
  view,
  chartData,
  className = '',
}: {
  view: ChartView;
  chartData: ChartDataset;
  className?: string;
}) {
  const captureRef = useRef<HTMLDivElement>(null);
  const title = view.getTitle(chartData);

  return (
    <div className={`${CHART_CARD_CLASS} ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <h3 className="text-md font-medium text-white">{title}</h3>
        <div className="flex flex-none items-center gap-2">
          <ChartCardActions
            chartId={view.id}
            chartTitle={title}
            headlineStat={view.getHeadlineStat(chartData)}
            rangeLabel={chartData.chartRangeLabel}
            captureRef={captureRef}
          />
          <ChartViewLink
            href={`/charts/${view.id}`}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-md border border-divider bg-[#1d1f23] text-blue transition-colors hover:bg-[#252936] hover:text-lightBlue focus:outline-none focus:ring-2 focus:ring-blue/60"
            aria-label={`Open ${title} enlarged`}
            title="Enlarge graph"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </ChartViewLink>
        </div>
      </div>
      <div ref={captureRef} className={view.dashboardFrameClassName}>
        {view.render(chartData)}
      </div>
    </div>
  );
}

export default function MetricsCharts() {
  const { chartData, isLoading, error } = useChartData();

  const loadingComponent = (
    <div className={CHART_GRID_CLASS}>
      {DATA_TRENDS_VIEWS.map((view, index) => (
        <div key={view.id} className={`bg-[#14161a] rounded-lg p-3 border border-divider ${spanClass(index)}`}>
          <div className="h-5 bg-[#26282e] rounded w-1/2 mb-3 animate-pulse" />
          <div className="h-56 bg-[#26282e] rounded animate-pulse" />
        </div>
      ))}
    </div>
  );

  return (
    <section id="data-trends" className="scroll-mt-20">
      <h2 className="text-2xl font-windsor-bold text-white mb-4">Data Trends</h2>
      <DataStateWrapper isLoading={isLoading} error={error} loadingComponent={loadingComponent}>
        {chartData && (
          <div className={CHART_GRID_CLASS}>
            {DATA_TRENDS_VIEWS.map((view, index) => (
              <DashboardChartCard
                key={view.id}
                view={view}
                chartData={chartData}
                className={spanClass(index)}
              />
            ))}

            {/* Data coverage note */}
            <p className="text-xs text-[#6e7687] text-center lg:col-span-2">
              {chartData.coverageLabel}
            </p>
          </div>
        )}
      </DataStateWrapper>
    </section>
  );
}
