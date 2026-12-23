import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ArchiveStats from './ArchiveStats';
import { api } from '../lib/api';
import { checkRawBlobAvailability } from '../lib/api/rawBlob';

vi.mock('../lib/api', () => ({
  api: { getStats: vi.fn(), getBlobPricing: vi.fn(), getBlockByNumber: vi.fn() },
}));
vi.mock('../lib/api/rawBlob', () => ({ checkRawBlobAvailability: vi.fn() }));

const HASH = `0x01${'ab'.repeat(31)}`;

function renderStats() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ArchiveStats />
    </QueryClientProvider>
  );
}

describe('ArchiveStats', () => {
  beforeEach(() => {
    vi.mocked(api.getStats).mockReset().mockResolvedValue({
      data: { totalConfirmedBlobs: 27_000_000 },
    } as never);
    vi.mocked(api.getBlobPricing).mockReset().mockResolvedValue({
      recentBlocks: [
        { blockNumber: 100, blobCount: 1, blockTimestamp: '2026-12-23T12:00:00Z' },
        { blockNumber: 50, blobCount: 1, blockTimestamp: '2026-12-23T11:50:00Z' },
      ],
    } as never);
    vi.mocked(api.getBlockByNumber).mockReset().mockResolvedValue({
      blobs: [{ slot: 123, versioned_hash: HASH, network_name: 'mainnet' }],
    } as never);
    vi.mocked(checkRawBlobAvailability).mockReset();
  });

  it('reports a healthy archive after probing a settled mainnet blob', async () => {
    vi.mocked(checkRawBlobAvailability).mockResolvedValue('available');
    renderStats();

    expect(await screen.findByText('Available')).toBeInTheDocument();
    expect(await screen.findByText('27,000,000')).toBeInTheDocument();
    expect(api.getBlockByNumber).toHaveBeenCalledWith(50, 'mainnet');
    expect(checkRawBlobAvailability).toHaveBeenCalledWith(123, HASH, 'mainnet');
  });

  it.each([
    ['pending', 'Delayed'],
    ['missing', 'Missing'],
    ['error', 'Unreachable'],
  ] as const)('shows a %s probe as %s', async (availability, label) => {
    vi.mocked(checkRawBlobAvailability).mockResolvedValue(availability);
    renderStats();
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it('does not blame the archive when the indexer is down', async () => {
    vi.mocked(api.getBlobPricing).mockRejectedValue(new Error('down'));
    renderStats();
    expect(await screen.findByText('Unknown')).toBeInTheDocument();
  });
});
