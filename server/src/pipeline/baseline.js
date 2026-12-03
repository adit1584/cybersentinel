// What is "normal" for a user. Pure functions; persistence is the ingestor's job.
const DAY = 24 * 60 * 60 * 1000;
const CAP = 200;

export function emptyBaseline(key, type = 'user') {
  return {
    type,
    key,
    knownIps: [],
    knownCountries: [],
    hourHistogram: Array(24).fill(0),
    firstSeen: null,
    lastSeen: null,
    eventCount: 0,
    bytesOutSum: 0,
    bytesOutCount: 0,
    baselineReady: false,
    lastGeo: null,
  };
}

const remember = (list, value) => {
  if (value && !list.includes(value) && list.length < CAP) list.push(value);
};

/**
 * Learn from one event, AFTER detection has looked at it. `flagged` means an actionable alert
 * (blockLearningAtSeverity or higher) includes it: those are never learned, so a detected
 * attacker's address does not become "normal". Informational alerts alone (R003) are learned,
 * otherwise a legitimate new address would alert for ever.
 */
export function learn(baseline, event, config, { flagged }) {
  if (flagged) return baseline;
  const at = event.timestamp;
  baseline.eventCount += 1;
  baseline.hourHistogram[at.getUTCHours()] += 1;
  if (!baseline.firstSeen || at < baseline.firstSeen) baseline.firstSeen = at;
  if (!baseline.lastSeen || at > baseline.lastSeen) baseline.lastSeen = at;

  // Failed attempts must not teach us an address.
  if (event.outcome === 'success') {
    remember(baseline.knownIps, event.network?.srcIp);
    remember(baseline.knownCountries, event.network?.geo?.country);
  }
  const geo = event.network?.geo;
  if (event.action === 'login_success' && geo?.lat != null) {
    if (!baseline.lastGeo || at > baseline.lastGeo.at) {
      baseline.lastGeo = { lat: geo.lat, lon: geo.lon, at };
    }
  }
  if (event.network?.bytesOut !== undefined && event.network?.bytesOut !== null) {
    baseline.bytesOutSum += event.network.bytesOut;
    baseline.bytesOutCount += 1;
  }
  baseline.baselineReady =
    baseline.eventCount >= config.baseline.minEvents &&
    baseline.lastSeen - baseline.firstSeen >= config.baseline.minSpanDays * DAY;
  return baseline;
}
