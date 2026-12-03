// Check scenario files without running anything. Usage: npm run scenarios:check
import { loadScenarios, SPLITS } from '../server/src/scenarios/loader.js';

for (const split of SPLITS) {
  const scenarios = await loadScenarios(split);
  console.log(`${split}: ${scenarios.length} valid`);
  for (const s of scenarios) {
    console.log(
      `  ${s.id}: ${s.baseline_events.length} baseline, ${s.events.length} events, ${s.ground_truth.malicious_event_ids.length} malicious, author "${s.author}"`,
    );
  }
}
