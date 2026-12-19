import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_NETWORK } from '@/constants';
import { useLiveBlockList } from '@/hooks/useLiveBlockList';
import { useNetwork } from '@/hooks/useNetwork';
import { useNetworkColors } from '@/hooks/useNetworkUsage';
import type { BlobResponse, Block } from '@/types';
import BlobStream from './BlobStream';

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => React.createElement('img', props),
}));

vi.mock('@/hooks/useNetwork', () => ({
  useNetwork: vi.fn(),
}));

vi.mock('@/hooks/useLiveBlockList', () => ({
  useLiveBlockList: vi.fn(),
}));

vi.mock('@/hooks/useNetworkUsage', () => ({
  useNetworkColors: vi.fn(),
}));

function blob(txHash: string, name: string | undefined, costWei: string, txIndex: number): BlobResponse {
  return {
    network_id: 1,
    network_name: 'mainnet',
    block_number: 100,
    blob_index: 0,
    tx_hash: txHash,
    tx_index: txIndex,
    from_address: '0x1111',
    blob_size_bytes: 131072,
    base_fee_per_blob_gas: '10000000',
    tip_per_blob_gas: '0',
    total_cost_wei: costWei,
    total_cost_eth: '0',
    timestamp: '2026-01-01T00:00:00.000Z',
    confirmed: true,
    user_attribution: name,
  };
}

function block(number: number, seconds: number, baseFeeGwei: string, blobs: BlobResponse[]): Block {
  return {
    id: number,
    number: String(number),
    blobCount: blobs.length,
    blobGasUsed: blobs.length * 131072,
    blobGasTarget: 14 * 131072,
    blobGasLimit: 21 * 131072,
    targetBlobs: 14,
    maxBlobs: 21,
    availableBlobs: 21 - blobs.length,
    baseFeeGwei,
    utilizationPercent: 0,
    isFull: false,
    isAboveTarget: false,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString(),
    attribution: [],
    blobs,
  };
}

const BLOCKS: Block[] = [
  block(101, 12, '0.02', [
    blob('0xb1', 'Base', '2000000000000', 0),
    blob('0xb1', 'Base', '2000000000000', 0),
    blob('0xc1', undefined, '1000000000000', 1),
  ]),
  block(100, 0, '0.01', [
    blob('0xa1', 'OP Mainnet', '1500000000000', 0),
  ]),
];

describe('BlobStream', () => {
  beforeEach(() => {
    vi.mocked(useNetwork).mockReturnValue({
      selectedNetwork: DEFAULT_NETWORK,
      setSelectedNetwork: vi.fn(),
      networkOptions: [DEFAULT_NETWORK],
    });
    vi.mocked(useNetworkColors).mockReturnValue({});
    vi.mocked(useLiveBlockList).mockReset();
    vi.mocked(useLiveBlockList).mockReturnValue({ blocks: BLOCKS, isLoading: false, error: null });
  });

  it('draws one link per blob transaction, labelled with what it paid', () => {
    render(<BlobStream />);

    expect(screen.getByRole('link', { name: 'Base: 2 blobs, paid 4,000 Gwei, in block 101' })).toHaveAttribute(
      'href',
      '/tx/0xb1'
    );
    expect(screen.getByRole('link', { name: 'Unknown: 1 blob, paid 1,000 Gwei, in block 101' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'OP Mainnet: 1 blob, paid 1,500 Gwei, in block 100' })).toBeInTheDocument();
  });

  it('leads with pricing: the latest base fee, its change, and the cost of a blob', () => {
    render(<BlobStream />);

    expect(screen.getByText('0.02 Gwei')).toBeInTheDocument();
    expect(screen.getByText('+100.0% over 2 blocks')).toBeInTheDocument();
    // 0.02 Gwei x 131072 blob gas
    expect(screen.getByText('2,621.4 Gwei')).toBeInTheDocument();
  });

  it('describes the latest block until something is hovered', () => {
    render(<BlobStream />);

    const readout = screen.getByRole('link', { name: 'Block 101' }).closest('p') as HTMLElement;
    expect(within(readout).getByText('3/21 blobs')).toBeInTheDocument();
    expect(within(readout).getByText('· paid 5,000 Gwei')).toBeInTheDocument();
  });

  it('dims every other network while one is highlighted in the legend', () => {
    render(<BlobStream />);

    const legend = screen.getByRole('list', { name: 'Networks in view' });
    fireEvent.mouseEnter(within(legend).getByRole('button', { name: /OP Mainnet/ }));

    expect(screen.getByRole('link', { name: /^OP Mainnet:/ })).not.toHaveClass('opacity-20');
    expect(screen.getByRole('link', { name: /^Base:/ })).toHaveClass('opacity-20');
    expect(screen.getByText('1 blob in view')).toBeInTheDocument();
  });

  it('shows the transaction under the pointer', () => {
    render(<BlobStream />);

    fireEvent.mouseEnter(screen.getByRole('link', { name: /^Base:/ }));
    expect(screen.getByText('· block 101')).toBeInTheDocument();
    expect(screen.getByText('2 blobs')).toBeInTheDocument();
  });

  it('shows a skeleton until the first blocks arrive', () => {
    vi.mocked(useLiveBlockList).mockReturnValue({ blocks: [], isLoading: true, error: null });
    render(<BlobStream />);

    expect(screen.queryByRole('list', { name: 'Networks in view' })).not.toBeInTheDocument();
    expect(screen.queryByText('Blob base fee')).not.toBeInTheDocument();
  });

  describe('new block animation', () => {
    const animate = vi.fn();
    const originalAnimate = Element.prototype.animate;

    beforeEach(() => {
      animate.mockReset();
      Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;
    });

    afterEach(() => {
      Element.prototype.animate = originalAnimate;
    });

    function animatedElements() {
      return animate.mock.contexts as Element[];
    }

    it('does not animate the blocks already there on first render', () => {
      render(<BlobStream />);
      expect(animate).not.toHaveBeenCalled();
    });

    it('drops a new block in, then slides the stream', () => {
      const { rerender } = render(<BlobStream />);

      const next = block(102, 24, '0.02', [
        blob('0xd1', 'Ink', '1000000000000', 0),
        blob('0xd2', 'Base', '1000000000000', 1),
      ]);
      vi.mocked(useLiveBlockList).mockReturnValue({ blocks: [next, ...BLOCKS], isLoading: false, error: null });
      rerender(<BlobStream />);

      const animated = animatedElements();
      const dropped = animated.filter((element) => element.hasAttribute('data-tx-stack'));
      expect(dropped.map((element) => element.getAttribute('href'))).toEqual(['/tx/0xd1', '/tx/0xd2']);

      const slide = animated.find((element) => element.classList.contains('grid'));
      expect(slide).toBeDefined();
      const slideCall = animate.mock.calls[animated.indexOf(slide as Element)];
      // The slide waits for the drop to land.
      expect(slideCall[1].delay).toBeGreaterThan(0);
    });
  });
});
