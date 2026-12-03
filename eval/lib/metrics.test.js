import { describe, expect, it } from 'vitest';
import { detectionCounts, detectionScores, sumCounts } from './metrics.js';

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
