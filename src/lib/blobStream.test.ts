import type { BlobResponse, Block } from '@/types';
import {
  arrivedColumnKeys,
  blobCostAtBaseFeeWei,
  blockCostWei,
  buildStreamColumns,
  gweiToWei,
  groupBlockTransactions,
  percentChange,
  secondsUntilNextSlot,
} from './blobStream';

function blob(overrides: Partial<BlobResponse>): BlobResponse {
  return {
    network_id: 1,
    network_name: 'mainnet',
    block_number: 100,
    blob_index: 0,
    tx_hash: '0xaa',
    from_address: '0x1111',
    blob_size_bytes: 131072,
    base_fee_per_blob_gas: '1',
    tip_per_blob_gas: '0',
    total_cost_wei: '1000',
    total_cost_eth: '0.000000000000001',
    timestamp: '2026-01-01T00:00:00.000Z',
    confirmed: true,
    user_attribution: 'Base',
    ...overrides,
  };
}

function block(number: number, timestamp: string, blobs: BlobResponse[] = []): Block {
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
    baseFeeGwei: '0.01',
    utilizationPercent: 0,
    isFull: false,
    isAboveTarget: false,
    timestamp,
    attribution: [],
    blobs,
  };
}

describe('groupBlockTransactions', () => {
  it('groups blob rows by transaction, summing blobs and cost', () => {
    const txs = groupBlockTransactions([
      blob({ tx_hash: '0xaa', tx_index: 3, total_cost_wei: '100' }),
      blob({ tx_hash: '0xaa', tx_index: 3, blob_index: 1, total_cost_wei: '150' }),
      blob({ tx_hash: '0xbb', tx_index: 1, user_attribution: 'OP Mainnet', total_cost_wei: '70' }),
    ]);

    expect(txs.map((tx) => [tx.txHash, tx.name, tx.blobCount, tx.costWei])).toEqual([
      ['0xbb', 'OP Mainnet', 1, BigInt(70)],
      ['0xaa', 'Base', 2, BigInt(250)],
    ]);
  });

  it('marks senders without attribution as Unknown', () => {
    const [tx] = groupBlockTransactions([blob({ user_attribution: undefined })]);
    expect(tx).toMatchObject({ name: 'Unknown', attributed: false });
  });

  it('keeps feed order for rows indexed before tx_index was stored', () => {
    const txs = groupBlockTransactions([
      blob({ tx_hash: '0x01', tx_index: undefined }),
      blob({ tx_hash: '0x02', tx_index: undefined }),
    ]);
    expect(txs.map((tx) => tx.txHash)).toEqual(['0x01', '0x02']);
  });

  it('reports a null cost when no row carries one', () => {
    const [tx] = groupBlockTransactions([
      blob({ total_cost_wei: undefined, total_cost_eth: '' }),
    ]);
    expect(tx.costWei).toBeNull();
    expect(blockCostWei([tx])).toBeNull();
  });
});

describe('buildStreamColumns', () => {
  it('orders blocks oldest first and inserts missed slots from timestamp gaps', () => {
    const columns = buildStreamColumns(
      [
        block(102, '2026-01-01T00:00:36.000Z'),
        block(101, '2026-01-01T00:00:12.000Z'),
        block(100, '2026-01-01T00:00:00.000Z'),
      ],
      10
    );

    expect(columns.map((column) => (column.kind === 'block' ? column.key : 'missed'))).toEqual([
      '100',
      '101',
      'missed',
      '102',
    ]);
  });

  it('does not invent missed slots across a gap in block numbers', () => {
    const columns = buildStreamColumns(
      [block(100, '2026-01-01T00:00:00.000Z'), block(105, '2026-01-01T00:01:00.000Z')],
      10
    );
    expect(columns.every((column) => column.kind === 'block')).toBe(true);
  });

  it('caps the missed slots one gap can add', () => {
    const columns = buildStreamColumns(
      [block(100, '2026-01-01T00:00:00.000Z'), block(101, '2026-01-01T00:10:00.000Z')],
      100
    );
    expect(columns.filter((column) => column.kind === 'missed')).toHaveLength(0);
  });

  it('keeps only the newest columns', () => {
    const blocks = Array.from({ length: 5 }, (_, index) =>
      block(100 + index, new Date(Date.UTC(2026, 0, 1, 0, 0, index * 12)).toISOString())
    );
    const columns = buildStreamColumns(blocks, 2);
    expect(columns.map((column) => column.key)).toEqual(['103', '104']);
  });
});

describe('secondsUntilNextSlot', () => {
  const latest = '2026-01-01T00:00:00.000Z';
  const at = (seconds: number) => Date.parse(latest) + seconds * 1000;

  it('counts down to the next slot', () => {
    expect(secondsUntilNextSlot(latest, at(0))).toBe(12);
    expect(secondsUntilNextSlot(latest, at(4.5))).toBe(8);
  });

  it('reports the next block as due once a slot has passed', () => {
    expect(secondsUntilNextSlot(latest, at(12))).toBe(0);
    expect(secondsUntilNextSlot(latest, at(40))).toBe(0);
  });

  it('returns null for an unparseable timestamp', () => {
    expect(secondsUntilNextSlot('not a date', at(0))).toBeNull();
  });
});

describe('fee helpers', () => {
  it('converts decimal Gwei to wei', () => {
    expect(gweiToWei('0.013389')).toBe(BigInt(13389000));
    expect(gweiToWei('2')).toBe(BigInt(2000000000));
    expect(gweiToWei('1.0000000019')).toBe(BigInt(1000000001));
    expect(gweiToWei('1e-3')).toBeNull();
  });

  it('prices one blob at a base fee', () => {
    expect(blobCostAtBaseFeeWei('0.01')).toBe(BigInt(10000000) * BigInt(131072));
    expect(blobCostAtBaseFeeWei('0')).toBeNull();
  });

  it('computes percent change', () => {
    expect(percentChange(10, 15)).toBe(50);
    expect(percentChange(0, 15)).toBeNull();
  });
});

describe('arrivedColumnKeys', () => {
  it('animates nothing on the first render', () => {
    expect(arrivedColumnKeys(null, ['1', '2'])).toEqual([]);
  });

  it('returns blocks that arrived at the newest end', () => {
    expect(arrivedColumnKeys(new Set(['1', '2', '3']), ['2', '3', '4'])).toEqual(['4']);
    expect(arrivedColumnKeys(new Set(['1', '2']), ['2', 'missed-2-0', '4'])).toEqual(['missed-2-0', '4']);
  });

  it('ignores updates that add nothing', () => {
    expect(arrivedColumnKeys(new Set(['1', '2']), ['1', '2'])).toEqual([]);
  });

  it('ignores a replaced view, such as a network switch or a reconnect snapshot', () => {
    expect(arrivedColumnKeys(new Set(['1', '2']), ['7', '8', '9', '10'])).toEqual([]);
  });

  it('ignores changes to history behind the newest block', () => {
    expect(arrivedColumnKeys(new Set(['1', '2', '3']), ['1', '2b', '3', '4'])).toEqual([]);
  });
});
