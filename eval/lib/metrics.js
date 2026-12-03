// Pure scoring functions. A ratio with a zero denominator is null ("not applicable"), never 0 or 1.
export const ratio = (num, den) => (den === 0 ? null : num / den);

/**
 * @param truth   scenario ground_truth
 * @param eventIds ids of the attack-day events (not baseline history)
 * @param flagged  ids of any events that appear in at least one alert
 */
export function detectionCounts(truth, eventIds, flagged) {
  const malicious = new Set(truth.malicious_event_ids);
  const attackDay = new Set(eventIds);
  const hits = new Set(flagged);
  const count = (predicate) => eventIds.filter(predicate).length;

  return {
    events: eventIds.length,
    malicious: malicious.size,
    benign: count((id) => !malicious.has(id)),
    decoys: truth.benign_decoys.length,
    truePositives: count((id) => malicious.has(id) && hits.has(id)),
    falsePositives: count((id) => !malicious.has(id) && hits.has(id)),
    decoysFlagged: truth.benign_decoys.filter((id) => hits.has(id)).length,
    baselineFlagged: [...hits].filter((id) => !attackDay.has(id)).length,
  };
}

export function detectionScores(c) {
  return {
    precision: ratio(c.truePositives, c.truePositives + c.falsePositives),
    recall: ratio(c.truePositives, c.malicious),
    falsePositiveRate: ratio(c.falsePositives, c.benign),
    decoyFlagRate: ratio(c.decoysFlagged, c.decoys),
  };
}

/** Micro-average: add the counts, then divide, so empty scenarios don't distort the result. */
export function sumCounts(list) {
  const total = {};
  for (const counts of list) {
    for (const [key, value] of Object.entries(counts)) total[key] = (total[key] ?? 0) + value;
  }
  return total;
}
