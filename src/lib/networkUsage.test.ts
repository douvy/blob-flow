import type { BackendAttributionUsageChartResponse } from '@/types';
import { SERIES_CATEGORY_NEUTRALS, SERIES_COLOR_PALETTE } from '@/constants/chartTheme';
import { getAttributionBrandColor } from '@/utils';
import {
  buildNetworkColorMap,
  downsampleBuckets,
  formatAmount,
  formatPerBlob,
  networkColor,
  pickAmountUnit,
  summarizeNetworkUsage,
} from './networkUsage';

function response(): BackendAttributionUsageChartResponse {
  return {
    network_id: 1,
    network_name: 'mainnet',
    range: '1h',
    granularity: 'minute',
    bucket_seconds: 300,
    start_time: '2026-01-01T00:00:00Z',
    end_time: '2026-01-01T00:15:00Z',
    generated_at: '2026-01-01T00:15:00Z',
    series: [],
    points: [
      { timestamp: '2026-01-01T00:00:00Z', values: { base: { blob_count: 2, total_cost_wei: '0', blob_gas_used: 0 } } },
      { timestamp: '2026-01-01T00:05:00Z', values: { base: { blob_count: 1, total_cost_wei: '0', blob_gas_used: 0 }, op_mainnet: { blob_count: 1, total_cost_wei: '0', blob_gas_used: 0 } } },
      { timestamp: '2026-01-01T00:10:00Z', values: {} },
    ],
    summary: {
      total_blobs: 10,
      total_cost_wei: '1000',
      shares: [
        { key: 'unknown', name: 'Unknown', category: 'unknown', blob_count: 5, total_cost_wei: '600', blob_share_percent: 50, spend_share_percent: 60 },
        { key: 'op_mainnet', name: 'OP Mainnet', category: 'rollup', blob_count: 1, total_cost_wei: '50', blob_share_percent: 10, spend_share_percent: 5 },
        { key: 'base', name: 'Base', category: 'rollup', blob_count: 4, total_cost_wei: '350', blob_share_percent: 40, spend_share_percent: 35 },
      ],
    },
  };
}

describe('summarizeNetworkUsage', () => {
  it('ranks networks by spend and keeps non-network buckets last', () => {
    const summary = summarizeNetworkUsage(response());
    expect(summary.rows.map((row) => row.key)).toEqual(['base', 'op_mainnet', 'unknown']);
    expect(summary.rows.map((row) => row.isNetwork)).toEqual([true, true, false]);
  });

  it('computes per-blob cost and its difference from the window average', () => {
    const summary = summarizeNetworkUsage(response());
    expect(summary.avgCostPerBlobWei).toBe(BigInt(100));

    const base = summary.rows[0];
    expect(base.avgCostPerBlobWei).toBe(BigInt(87)); // 350 / 4, truncated
    expect(base.costVsAveragePercent).toBe(-13);

    const op = summary.rows[1];
    expect(op.costVsAveragePercent).toBe(-50);
  });

  it('builds each row its activity series from the buckets', () => {
    const summary = summarizeNetworkUsage(response());
    expect(summary.rows[0].activity).toEqual([2, 1, 0]);
    expect(summary.rows[1].activity).toEqual([0, 1, 0]);
  });

  it('leaves per-blob figures empty for a window with no blobs', () => {
    const empty = response();
    empty.summary = { total_blobs: 0, total_cost_wei: '0', shares: [] };
    const summary = summarizeNetworkUsage(empty);
    expect(summary.avgCostPerBlobWei).toBeNull();
    expect(summary.rows).toEqual([]);
  });
});

describe('downsampleBuckets', () => {
  it('sums groups aligned to the newest bucket', () => {
    expect(downsampleBuckets([1, 2, 3, 4, 5], 2)).toEqual([3, 12]);
    expect(downsampleBuckets([1, 2, 3, 4], 2)).toEqual([3, 7]);
  });

  it('passes short series through', () => {
    expect(downsampleBuckets([1, 2], 5)).toEqual([1, 2]);
  });
});

describe('network colors', () => {
  const ranking = [
    { key: 'base', name: 'Base', category: 'rollup' },
    { key: 'unknown', name: 'Unknown', category: 'unknown' },
    ...Array.from({ length: 8 }, (_, index) => ({
      key: `brandless_${index}`,
      name: `Brandless ${index}`,
      category: 'rollup',
    })),
  ];

  it('uses the brand color sampled from the logo', () => {
    const colors = buildNetworkColorMap(ranking);
    expect(colors.base).toBe(getAttributionBrandColor('Base'));
    expect(colors.base).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('gives only the top brandless networks a distinct palette hue', () => {
    const colors = buildNetworkColorMap(ranking);
    const brandless = ranking.slice(2).map((entry) => colors[entry.key]).filter(Boolean);
    expect(brandless).toHaveLength(SERIES_COLOR_PALETTE.length);
    expect(new Set(brandless).size).toBe(SERIES_COLOR_PALETTE.length);
  });

  it('falls back to neutrals for unattributed and long-tail senders', () => {
    const colors = buildNetworkColorMap(ranking);
    expect(networkColor(colors, '0xabc', false)).toBe(SERIES_CATEGORY_NEUTRALS.unknown);
    expect(networkColor(colors, 'Unknown')).toBe(SERIES_CATEGORY_NEUTRALS.unknown);
    expect(networkColor(colors, 'Brandless 7')).toBe(SERIES_CATEGORY_NEUTRALS.other);
  });

  it('colors a branded network outside the ranking by its brand', () => {
    expect(networkColor({}, 'OP Mainnet')).toBe(getAttributionBrandColor('OP Mainnet'));
  });
});

describe('amount formatting', () => {
  it('picks one unit for a column by its largest value', () => {
    expect(pickAmountUnit([BigInt('714000000000000')])).toBe('gwei');
    expect(pickAmountUnit([BigInt('20000000000000000'), BigInt(1)])).toBe('eth');
  });

  it('formats in the chosen unit', () => {
    expect(formatAmount(BigInt('714000000000000'), 'gwei')).toBe('714,000 Gwei');
    expect(formatAmount(BigInt('20000000000000000'), 'eth')).toBe('0.0200 ETH');
    expect(formatAmount(BigInt('714000000000000'), 'gwei', undefined, false)).toBe('714,000');
    expect(formatAmount(null, 'eth')).toBe('-');
  });

  it('formats per-blob costs with one fixed decimal', () => {
    expect(formatPerBlob(BigInt('819000000000'))).toBe('819.0 Gwei');
    expect(formatPerBlob(BigInt('837250000000'), false)).toBe('837.3');
  });
});
