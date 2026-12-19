import React from 'react';
import type { Metadata } from 'next';
import BlobFeeHero from '@/components/BlobFeeHero';
import DeepLinkedTimeRange from '@/components/DeepLinkedTimeRange';
import LiveMetrics from '@/components/LiveMetrics';
import RelatableStats from '@/components/RelatableStats';
import MetricsCharts from '@/components/MetricsCharts';
import BlobStream from '@/components/BlobStream';
import TopUsersTable from '@/components/TopUsersTable';
import MempoolSummary from '@/components/MempoolSummary';
import FlippeningSummary from '@/components/FlippeningSummary';
import ExplainerSection from '@/components/ExplainerSection';
import { homeMetadata } from '@/lib/pageMetadata';

/**
 * The dashboard's share card reports over the header's range, which the URL
 * carries as ?range=. Only pages receive searchParams, never layouts, which
 * is why this is generateMetadata rather than a static export. The page's own
 * content is client-fetched, so nothing else changes.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const range = Array.isArray(query.range) ? query.range[0] : query.range;

  return homeMetadata(undefined, range);
}

export default function Home() {
  return (
    <>
      <DeepLinkedTimeRange />
      <div className="container mx-auto px-4 py-12 max-w-7xl">
        <h1 className="sr-only">Real-time Ethereum blob analytics</h1>
        <BlobFeeHero />
      </div>

      <div className="border-t border-frameLine" />

      <div className="container mx-auto px-4 py-12 max-w-7xl">
        <LiveMetrics />
      </div>

      <div className="border-t border-frameLine" />

      <div className="container mx-auto px-4 py-12 max-w-7xl">
        <BlobStream />
      </div>

      <div className="border-t border-frameLine" />

      {/* Rows pair blocks of similar height so neither column runs on
          alone: the strips, then the users table beside the explainer, then
          the charts across the full width. */}
      <div className="container mx-auto px-4 py-12 max-w-7xl space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          <MempoolSummary />
          <FlippeningSummary />
        </div>
        {/* Stretched so the explainer card ends level with the users table. */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <TopUsersTable />
          <section className="flex flex-col">
            <h2 className="text-2xl font-windsor-bold text-white mb-4">What are blobs?</h2>
            <ExplainerSection className="flex-1" />
          </section>
        </div>
        <MetricsCharts />
      </div>

      <div className="border-t border-frameLine" />

      <div className="container mx-auto px-4 py-12 max-w-7xl">
        <RelatableStats />
      </div>
    </>
  );
}
