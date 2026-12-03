export const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Sample standard deviation. */
export function sd(values) {
  if (values.length < 2) return null;
  const m = mean(values);
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1));
}

/** Nearest-rank percentile. */
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

/** Cohen's kappa for two raters' labels of the same items. Null when it is undefined. */
export function cohensKappa(a, b) {
  if (a.length !== b.length || a.length === 0) return null;
  const labels = [...new Set([...a, ...b])];
  const observed = a.filter((x, i) => x === b[i]).length / a.length;
  const expected = labels.reduce(
    (sum, l) =>
      sum +
      (a.filter((x) => x === l).length / a.length) * (b.filter((x) => x === l).length / b.length),
    0,
  );
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}
