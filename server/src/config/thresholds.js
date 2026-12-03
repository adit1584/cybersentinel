// Which detection numbers an admin may change, and within what limits.
import { z } from 'zod';
import defaults from './detection.json' with { type: 'json' };

const int = (min, max) => z.number().int().min(min).max(max).optional();
const rule = (shape) => z.strictObject(shape).optional();

export const overridesSchema = z.strictObject({
  R001: rule({ threshold: int(2, 1000), windowMinutes: int(1, 240) }),
  R002: rule({ failures: int(1, 1000), windowMinutes: int(1, 240) }),
  R006: rule({ windowMinutes: int(1, 240) }),
  R007: rule({
    multiplier: int(2, 1000),
    absoluteBytes: int(1_000_000, 1e12),
    minBytes: int(0, 1e12),
    minSamples: int(1, 1000),
  }),
  R008: rule({ windowMinutes: int(1, 240), elevatedSeverity: int(1, 100) }),
  R011: rule({ toleranceHours: int(0, 11) }),
  R012: rule({ maxKmh: int(100, 100_000), minKm: int(1, 20_000) }),
});

export function withOverrides(overrides = {}) {
  const rules = Object.fromEntries(
    Object.entries(defaults.rules).map(([id, values]) => [id, { ...values, ...overrides[id] }]),
  );
  return { ...defaults, rules };
}
