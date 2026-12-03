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

const pairs = (n) => (n * (n - 1)) / 2;

/**
 * Pairwise precision/recall/F1 and the Adjusted Rand Index for event grouping.
 * An event in no group counts as a group of its own, on both sides.
 */
export function correlationScores(eventIds, truthGroups, predictedGroups) {
  const labeller = (groups) => {
    const label = new Map();
    groups.forEach((group, i) => group.forEach((id) => label.set(id, `g${i}`)));
    return (id) => label.get(id) ?? `solo:${id}`;
  };
  const truth = labeller(truthGroups);
  const predicted = labeller(predictedGroups);
  const tally = (keyOf) => {
    const counts = new Map();
    for (const id of eventIds) counts.set(keyOf(id), (counts.get(keyOf(id)) ?? 0) + 1);
    return [...counts.values()].reduce((sum, n) => sum + pairs(n), 0);
  };

  const together = tally((id) => `${truth(id)}|${predicted(id)}`);
  const inTruth = tally(truth);
  const inPredicted = tally(predicted);
  const precision = ratio(together, inPredicted);
  const recall = ratio(together, inTruth);
  const expected = ratio(inTruth * inPredicted, pairs(eventIds.length)) ?? 0;
  const maximum = (inTruth + inPredicted) / 2;

  return {
    truePairs: together,
    truthPairs: inTruth,
    predictedPairs: inPredicted,
    precision,
    recall,
    f1:
      precision === null || recall === null
        ? null
        : ratio(2 * precision * recall, precision + recall),
    ari: maximum === expected ? null : (together - expected) / (maximum - expected),
  };
}

/** Stage coverage and band accuracy over the incidents that contain a truly malicious event. */
export function incidentScores(truth, incidents) {
  const malicious = new Set(truth.malicious_event_ids);
  const real = incidents.filter((i) => i.eventIds.some((id) => malicious.has(id)));
  const found = new Set(real.flatMap((i) => i.stages));
  const top = [...real].sort((a, b) => b.riskScore - a.riskScore)[0];
  return {
    stageCoverage: ratio(
      truth.expected_stages.filter((s) => found.has(s)).length,
      truth.expected_stages.length,
    ),
    predictedBand: top?.riskBand ?? null,
    expectedBand: truth.expected_band,
    bandCorrect: truth.expected_band === null ? null : top?.riskBand === truth.expected_band,
    incidents: incidents.length,
    incidentsWithoutAttack: incidents.length - real.length,
  };
}
