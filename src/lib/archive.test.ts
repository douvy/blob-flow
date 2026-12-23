import { selectProbeBlock } from './archive';

const NEWEST = Date.parse('2026-12-23T12:00:00Z');

function block(blockNumber: number, minutesOld: number, blobCount = 3) {
  return {
    blockNumber,
    blobCount,
    blockTimestamp: new Date(NEWEST - minutesOld * 60_000).toISOString(),
  };
}

describe('selectProbeBlock', () => {
  it('picks the newest block old enough to be archived, in any order', () => {
    expect(selectProbeBlock([block(80, 14), block(100, 0), block(90, 10), block(95, 9)])).toBe(90);
  });

  it('skips blocks without blobs', () => {
    expect(selectProbeBlock([block(100, 0), block(90, 10, 0), block(85, 11)])).toBe(85);
  });

  it('returns null when nothing qualifies', () => {
    expect(selectProbeBlock([])).toBeNull();
    expect(selectProbeBlock([block(100, 0), block(99, 1)])).toBeNull();
  });
});
