import React from 'react';
import { render, screen } from '@testing-library/react';
import ArchiveHealth from './ArchiveHealth';
import ArchiveUsage from './ArchiveUsage';
import { TooltipProvider } from './ui/tooltip';
import { useArchiveMetrics } from '../hooks/useArchiveMetrics';
import type { ArchiveMetrics } from '../types';

vi.mock('../hooks/useArchiveMetrics', () => ({ useArchiveMetrics: vi.fn() }));

function mockMetrics(data: Partial<ArchiveMetrics>) {
  vi.mocked(useArchiveMetrics).mockReturnValue({
    data: { slotsBehind: null, uptime: null, usage: null, ...data },
    isLoading: false,
  } as ReturnType<typeof useArchiveMetrics>);
}

describe('ArchiveHealth', () => {
  it('shows lag, uptime and each day', () => {
    mockMetrics({
      slotsBehind: 3,
      uptime: {
        week: 0.99999,
        month: 0.999435,
        days: [
          { date: '2026-01-01', downSeconds: null },
          { date: '2026-01-02', downSeconds: 540 },
          { date: '2026-01-03', downSeconds: 0 },
        ],
      },
    });
    render(<TooltipProvider><ArchiveHealth /></TooltipProvider>);

    expect(screen.getByText('3 slots (36 sec)')).toBeInTheDocument();
    expect(screen.getByText('99.99%')).toBeInTheDocument();
    expect(screen.getByText('99.94%')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Server downtime per day' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent('5 min or more down');
    expect(screen.getByRole('button', { name: 'Jan 1: No history' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jan 2: Down 9 min' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jan 3: No downtime' })).toBeInTheDocument();
  });

  it('says so when a source is unavailable', () => {
    mockMetrics({});
    render(<ArchiveHealth />);
    expect(screen.getAllByText('Unavailable')).toHaveLength(3);
  });
});

describe('ArchiveUsage', () => {
  it('totals the week', () => {
    mockMetrics({
      usage: [
        { date: '2026-01-01', requests: 1500, bytes: 1024 ** 3, cachedRequests: 500 },
        { date: '2026-01-02', requests: 500, bytes: 1024 ** 3, cachedRequests: 0 },
      ],
    });
    render(<ArchiveUsage><h2>Usage</h2></ArchiveUsage>);
    expect(screen.getByText('2,000')).toBeInTheDocument();
    expect(screen.getByText('2 GB')).toBeInTheDocument();
    expect(screen.getByText('25.0%')).toBeInTheDocument();
  });

  it('hides its heading when usage is not configured', () => {
    mockMetrics({});
    render(<ArchiveUsage><h2>Usage</h2></ArchiveUsage>);
    expect(screen.queryByText('Usage')).not.toBeInTheDocument();
  });
});
