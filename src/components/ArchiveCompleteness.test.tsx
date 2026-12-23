import React from 'react';
import { render, screen } from '@testing-library/react';
import ArchiveCompleteness from './ArchiveCompleteness';
import { api } from '../lib/api';
import { createQueryWrapper } from '../test/queryClient';
import type { ArchiveAudit } from '../types';

vi.mock('../lib/api', () => ({ api: { getArchiveAudit: vi.fn() } }));

function renderAudit(audit: Partial<ArchiveAudit>) {
  vi.mocked(api.getArchiveAudit).mockResolvedValue({
    total_blobs: 1000,
    checked_blobs: 1000,
    unverifiable_blobs: 0,
    missing_blobs: 0,
    missing: [],
    updated_at: new Date().toISOString(),
    ...audit,
  });
  render(<ArchiveCompleteness />, { wrapper: createQueryWrapper() });
}

describe('ArchiveCompleteness', () => {
  beforeEach(() => {
    vi.mocked(api.getArchiveAudit).mockReset();
  });

  it('always asks about mainnet, and does not round an unfinished check up', async () => {
    renderAudit({ total_blobs: 100_010, checked_blobs: 99_999, unverifiable_blobs: 10 });
    expect(await screen.findByText('None found')).toBeInTheDocument();
    expect(screen.getByText('99.9% of blobs')).toBeInTheDocument();
    expect(screen.getByText(/99,999 of 100,000 blobs checked/)).toHaveTextContent('Another 10 early blobs');
    expect(api.getArchiveAudit).toHaveBeenCalledWith('mainnet');
  });

  it('names missing blobs', async () => {
    const missing = Array.from({ length: 12 }, (_, index) => ({
      block_number: index,
      slot: index,
      versioned_hash: `0x01${index}`,
    }));
    renderAudit({ missing_blobs: 12, missing });
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(screen.getByText('And 2 more.')).toBeInTheDocument();
  });

  it('does not claim completeness when the audit is unavailable', async () => {
    vi.mocked(api.getArchiveAudit).mockRejectedValue(new Error('404'));
    render(<ArchiveCompleteness />, { wrapper: createQueryWrapper() });
    expect(await screen.findByText('Results are not available right now.')).toBeInTheDocument();
    expect(screen.queryByText('None found')).not.toBeInTheDocument();
  });
});
