import { describe, expect, it } from 'vitest';
import { correlationScores, detectionCounts, detectionScores, sumCounts } from './metrics.js';

const truth = { malicious_event_ids: ['e1', 'e2'], benign_decoys: ['e3'] };
const events = ['e1', 'e2', 'e3', 'e4'];

describe('detection metrics', () => {
  it('scores hits, misses, false positives and baseline alerts', () => {
    const counts = detectionCounts(truth, events, ['e1', 'e3', 'b001']);
    expect(counts).toMatchObject({
      truePositives: 1,
      falsePositives: 1,
      decoysFlagged: 1,
      baselineFlagged: 1,
      benign: 2,
    });
    expect(detectionScores(counts)).toEqual({
      precision: 0.5,
      recall: 0.5,
      falsePositiveRate: 0.5,
      decoyFlagRate: 1,
    });
  });

  it('reports null, not a number, when a ratio has no denominator', () => {
    const quiet = detectionCounts({ malicious_event_ids: [], benign_decoys: [] }, ['e1'], []);
    expect(detectionScores(quiet)).toEqual({
      precision: null,
      recall: null,
      falsePositiveRate: 0,
      decoyFlagRate: null,
    });
  });

  it('micro-averages by summing counts', () => {
    const total = sumCounts([
      detectionCounts(truth, events, ['e1']),
      detectionCounts(truth, events, ['e1', 'e2']),
    ]);
    expect(detectionScores(total).recall).toBe(0.75);
  });
});

describe('correlation metrics', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('scores a perfect grouping as 1', () => {
    const groups = [
      ['a', 'b'],
      ['c', 'd'],
    ];
    expect(correlationScores(ids, groups, groups)).toMatchObject({ f1: 1, ari: 1 });
  });

  it('penalises merging two attacks into one', () => {
    const out = correlationScores(
      ids,
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
      [['a', 'b', 'c', 'd']],
    );
    expect(out.recall).toBe(1);
    expect(out.precision).toBeCloseTo(2 / 6);
    expect(out.ari).toBeLessThan(0.5);
  });

  it('matches a hand-computed ARI', () => {
    // truth {a,b,c}{d,e}; predicted {a,b}{c,d,e}: together 2, truth 4, predicted 4, of 10 pairs.
    const out = correlationScores(
      ids,
      [
        ['a', 'b', 'c'],
        ['d', 'e'],
      ],
      [
        ['a', 'b'],
        ['c', 'd', 'e'],
      ],
    );
    expect(out.ari).toBeCloseTo((2 - 1.6) / (4 - 1.6));
  });

  it('reports null when there is nothing to group', () => {
    expect(correlationScores(ids, [], [])).toMatchObject({ precision: null, ari: null });
  });
});
