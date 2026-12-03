// Phase 1 skeleton: there is no detection engine yet, so nothing is ever flagged.
// Phase 2 replaces this with a replay through the real ingest pipeline.
export const ENGINE = 'none (Phase 1 skeleton)';

export async function runDetection(_scenario) {
  return { alerts: [], flagged: [] };
}

export async function closeDetection() {}
