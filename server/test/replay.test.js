// Phase 2 exit criterion: delivery speed (that is, batching) must not change detection.
import { afterAll, describe, expect, it } from 'vitest';
import { closeDetection, runDetection } from '../../eval/lib/runDetection.js';
import { loadScenarios } from '../src/scenarios/loader.js';

describe('replay invariance', () => {
  afterAll(closeDetection);

  it('raises identical alerts whether events arrive one by one or all at once', async () => {
    for (const scenario of await loadScenarios('dev')) {
      const together = await runDetection(scenario, { db: 'test_replay' });
      const trickled = await runDetection(scenario, { db: 'test_replay', batchSize: 3 });
      expect(trickled, scenario.id).toEqual(together);
    }
  }, 120_000);
});
