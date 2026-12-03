// "How bad is this if it is real?" Computed only from stored facts; no model involved (spec §11.1).
//   score = base + (100 - base) * context, so it is never below the worst alert.
import defaultConfig from '../config/risk.json' with { type: 'json' };

export function bandFor(score, config = defaultConfig) {
  const { Medium, High, Critical } = config.bands;
  if (score >= Critical) return 'Critical';
  if (score >= High) return 'High';
  return score >= Medium ? 'Medium' : 'Low';
}

export function riskScore(
  { maxSeverity, stages, assetCritical, indicatorHit, eventsPerMinute, baselinePerMinute = 0 },
  config = defaultConfig,
) {
  const base = Math.min(100, Math.max(0, maxSeverity));
  // The floor stops a very quiet user from making any activity look like a burst.
  const normal = Math.max(baselinePerMinute, config.minBaselinePerMinute);
  const values = {
    stageCoverage: Math.min(1, new Set(stages).size / config.stagesForFullCoverage),
    assetCriticality: assetCritical ? 1 : 0,
    indicatorMatch: indicatorHit ? 1 : 0,
    velocity: Math.min(1, eventsPerMinute / (normal * config.velocityMultiple)),
  };
  const context = Object.entries(config.weights).reduce(
    (sum, [name, weight]) => sum + weight * values[name],
    0,
  );
  const headroom = 100 - base;
  // The epsilon keeps exact halves from rounding down through floating point error.
  const score = Math.min(100, Math.round(base + headroom * context + 1e-9));
  const factors = Object.entries(config.weights).map(([name, weight]) => ({
    name,
    value: Number(values[name].toFixed(3)),
    weight,
    points: Number((headroom * weight * values[name]).toFixed(1)),
  }));
  return { score, band: bandFor(score, config), breakdown: { base, factors } };
}
