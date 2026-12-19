import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_NETWORK } from '@/constants';
import { useNetwork } from '@/hooks/useNetwork';
import { useNetworkColors, useNetworkUsage } from '@/hooks/useNetworkUsage';
import { summarizeNetworkUsage } from '@/lib/networkUsage';
import type { BackendAttributionUsageChartResponse } from '@/types';
import NetworkUsageBoard from './NetworkUsageBoard';
import { TooltipProvider } from './ui/tooltip';

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => React.createElement('img', props),
}));

let searchParams = new URLSearchParams();
const routerReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: routerReplace }),
  usePathname: () => '/users',
  useSearchParams: () => searchParams,
}));

vi.mock('@/hooks/useNetwork', () => ({
  useNetwork: vi.fn(),
}));

vi.mock('@/hooks/useNetworkUsage', () => ({
  useNetworkUsage: vi.fn(),
  useNetworkColors: vi.fn(),
}));

const RESPONSE: BackendAttributionUsageChartResponse = {
  network_id: 1,
  network_name: 'mainnet',
  range: '1h',
  granularity: 'minute',
  bucket_seconds: 300,
  start_time: '2026-01-01T00:00:00Z',
  end_time: '2026-01-01T01:00:00Z',
  generated_at: '2026-01-01T01:00:00Z',
  series: [],
  points: [],
  summary: {
    total_blobs: 100,
    total_cost_wei: '100000000000000',
    shares: [
      // Base posts more and pays more in total, but less per blob than OP.
      { key: 'base', name: 'Base', category: 'rollup', blob_count: 80, total_cost_wei: '72000000000000', blob_share_percent: 80, spend_share_percent: 72 },
      { key: 'unknown', name: 'Unknown', category: 'unknown', blob_count: 10, total_cost_wei: '10000000000000', blob_share_percent: 10, spend_share_percent: 10 },
      { key: 'op_mainnet', name: 'OP Mainnet', category: 'rollup', blob_count: 10, total_cost_wei: '18000000000000', blob_share_percent: 10, spend_share_percent: 18 },
    ],
  },
};

function renderSection() {
  return render(
    <TooltipProvider>
      <NetworkUsageBoard />
    </TooltipProvider>
  );
}

function bodyRowNames(): string[] {
  const table = screen.getByRole('table');
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1].textContent ?? '');
}

describe('NetworkUsageBoard', () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    routerReplace.mockReset();
    vi.mocked(useNetwork).mockReturnValue({
      selectedNetwork: DEFAULT_NETWORK,
      setSelectedNetwork: vi.fn(),
      networkOptions: [DEFAULT_NETWORK],
    });
    vi.mocked(useNetworkColors).mockReturnValue({});
    vi.mocked(useNetworkUsage).mockReset();
    vi.mocked(useNetworkUsage).mockReturnValue({
      summary: summarizeNetworkUsage(RESPONSE),
      isLoading: false,
      error: null,
    });
  });

  it('ranks networks by what they paid and keeps Unknown last', () => {
    renderSection();
    expect(bodyRowNames()).toEqual(['Base', 'OP Mainnet', 'Unknown']);
    expect(screen.getByRole('button', { name: /Paid \(Gwei\)/ })).toBeInTheDocument();
    expect(screen.getByText('72,000')).toBeInTheDocument();
  });

  it('shows each network’s cost per blob against the window average', () => {
    renderSection();
    const table = screen.getByRole('table');
    const [baseRow, opRow] = within(table).getAllByRole('row').slice(1);

    expect(within(baseRow).getByText('900.0')).toBeInTheDocument();
    expect(within(baseRow).getByText('-10%')).toBeInTheDocument();
    expect(within(opRow).getByText('1,800.0')).toBeInTheDocument();
    expect(within(opRow).getByText('+80%')).toBeInTheDocument();
  });

  it('re-sorts by cost per blob without moving Unknown', () => {
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /Per blob/ }));
    expect(bodyRowNames()).toEqual(['OP Mainnet', 'Base', 'Unknown']);
    fireEvent.click(screen.getByRole('button', { name: /Per blob/ }));
    expect(bodyRowNames()).toEqual(['Base', 'OP Mainnet', 'Unknown']);
  });

  it('switches the share bar between spend and blobs', () => {
    renderSection();
    expect(screen.getByRole('img', { name: /Base 72\.0%, OP Mainnet 18\.0%/ })).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Share by' })).getByRole('button', { name: 'Blobs' })
    );
    expect(screen.getByRole('img', { name: /Base 80\.0%, OP Mainnet 10\.0%/ })).toBeInTheDocument();
  });

  it('links networks to their entity page but not the Unknown bucket', () => {
    renderSection();
    expect(screen.getByRole('link', { name: 'Base' })).toHaveAttribute('href', '/entity/base');
    expect(screen.queryByRole('link', { name: 'Unknown' })).not.toBeInTheDocument();
  });

  it('shows all time by default and reads the window from ?range=', () => {
    renderSection();
    expect(vi.mocked(useNetworkUsage).mock.calls.at(-1)?.[0]).toBe('all');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    searchParams = new URLSearchParams('range=7d');
    renderSection();
    expect(vi.mocked(useNetworkUsage).mock.calls.at(-1)?.[0]).toBe('7d');
  });

  it('rewrites ?range= when a window is picked, keeping other params', () => {
    searchParams = new URLSearchParams('network=mainnet');
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: '24h' }));
    expect(routerReplace).toHaveBeenCalledWith('/users?network=mainnet&range=24h', { scroll: false });
  });
});
