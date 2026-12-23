import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ArchiveGrowthChart from './ArchiveGrowthChart';
import { api } from '../lib/api';

vi.mock('../lib/api', () => ({ api: { getAttributionUsageChart: vi.fn() } }));

const GIB_IN_BLOBS = 8192;

function renderChart() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ArchiveGrowthChart />
    </QueryClientProvider>
  );
}

describe('ArchiveGrowthChart', () => {
  beforeEach(() => {
    vi.mocked(api.getAttributionUsageChart).mockReset();
  });

  it('switches between the archive total and the daily average', async () => {
    vi.mocked(api.getAttributionUsageChart).mockResolvedValue({
      generated_at: '2026-01-08T00:00:00Z',
      points: Array.from({ length: 7 }, (_, index) => ({
        timestamp: `2026-01-0${index + 1}T00:00:00Z`,
        values: { base: { blob_count: index === 2 ? 8 * GIB_IN_BLOBS : GIB_IN_BLOBS } },
      })),
      summary: {
        shares: [
          { key: 'base', name: 'Base', category: 'rollup', blob_count: 1, total_cost_wei: '1' },
        ],
      },
    } as never);
    renderChart();

    expect(await screen.findByText('14 GB archived so far.')).toBeInTheDocument();
    expect(screen.getByText('Base')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Per day' }));
    expect(
      screen.getByText(
        '2 GB added per day over the last full week. The busiest day was Jan 3, 2026, with 8 GB.'
      )
    ).toBeInTheDocument();
  });

  it('shows an error when the history cannot be loaded', async () => {
    vi.mocked(api.getAttributionUsageChart).mockRejectedValue(new Error('indexer down'));
    renderChart();
    expect(await screen.findByText('indexer down')).toBeInTheDocument();
  });
});
