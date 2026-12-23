import React from 'react';
import { render, screen } from '@testing-library/react';
import ArchiveNetworkNotice from './ArchiveNetworkNotice';
import { useNetwork } from '../hooks/useNetwork';

vi.mock('../hooks/useNetwork', () => ({ useNetwork: vi.fn() }));

function viewing(name: string) {
  vi.mocked(useNetwork).mockReturnValue({
    selectedNetwork: { name, apiParam: name.toLowerCase() },
  } as ReturnType<typeof useNetwork>);
}

describe('ArchiveNetworkNotice', () => {
  it('warns that a testnet is not archived', () => {
    viewing('Hoodi');
    render(<ArchiveNetworkNotice />);
    expect(screen.getByRole('note')).toHaveTextContent('Hoodi blobs are not archived.');
  });

  it('stays out of the way on mainnet', () => {
    viewing('Mainnet');
    render(<ArchiveNetworkNotice />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
