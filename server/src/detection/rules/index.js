// Each rule is a pure function of the event and window/baseline context.
// evaluate() returns null, { tag }, or { key, evidence, severity? }.
const minutes = (n) => n * 60_000;

const userKey = (e) => e.actor?.username && `user:${e.actor.username}`;
const ipKey = (e) => e.network?.srcIp && `ip:${e.network.srcIp}`;
const failedLogins = (events) => events.filter((e) => e.action === 'login_failed');
const isAdminRole = (event, config) => config.adminRoles.includes(event.target?.role);

const ACCESS_ACTIONS = new Set([
  'resource_access',
  'file_read',
  'file_download',
  'repo_clone',
  'secret_read',
]);

const R001 = {
  id: 'R001',
  name: 'Brute force: repeated failed logins',
  severity: 40,
  stage: 'credential_access',
  mitre: ['T1110'],
  mergeMinutes: 5,
  evaluate(event, ctx) {
    if (event.action !== 'login_failed') return null;
    const { threshold, windowMinutes } = ctx.config.rules.R001;
    for (const key of [userKey(event), ipKey(event)].filter(Boolean)) {
      const failures = failedLogins(ctx.recent(key, minutes(windowMinutes)));
      if (failures.length >= threshold) return { key, evidence: failures };
    }
    return null;
  },
};

const R002 = {
  id: 'R002',
  name: 'Successful login after repeated failures',
  severity: 70,
  stage: 'initial_access',
  mitre: ['T1110', 'T1078'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    if (event.action !== 'login_success') return null;
    const { failures: needed, windowMinutes } = ctx.config.rules.R002;
    for (const key of [userKey(event), ipKey(event)].filter(Boolean)) {
      const failures = failedLogins(ctx.recent(key, minutes(windowMinutes)));
      if (failures.length >= needed) {
        return { key: userKey(event) ?? key, evidence: [...failures, event] };
      }
    }
    return null;
  },
};

const R003 = {
  id: 'R003',
  name: 'Login from a new IP or country',
  severity: 35,
  stage: 'initial_access',
  mitre: ['T1078'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    if (event.action !== 'login_success' || !event.actor?.username) return null;
    if (!ctx.baseline?.baselineReady) return { tag: 'baseline_cold' };
    const { srcIp, geo } = event.network ?? {};
    const newIp = srcIp && !ctx.baseline.knownIps.includes(srcIp);
    const newCountry = geo?.country && !ctx.baseline.knownCountries.includes(geo.country);
    if (!newIp && !newCountry) return null;
    return { key: `${userKey(event)}:${ipKey(event) ?? geo.country}`, evidence: [event] };
  },
};

const R004 = {
  id: 'R004',
  name: 'New privileged account created',
  severity: 60,
  stage: 'persistence',
  mitre: ['T1136'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    const created =
      event.action === 'admin_created' ||
      (event.action === 'user_created' && isAdminRole(event, ctx.config));
    if (!created || event.outcome === 'failure') return null;
    return { key: `account:${event.target?.account ?? userKey(event)}`, evidence: [event] };
  },
};

const R005 = {
  id: 'R005',
  name: 'Admin permission granted',
  severity: 65,
  stage: 'privilege_escalation',
  mitre: ['T1098'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    if (!['permission_changed', 'role_assigned'].includes(event.action)) return null;
    if (!isAdminRole(event, ctx.config) || event.outcome === 'failure') return null;
    return { key: `account:${event.target?.account ?? userKey(event)}`, evidence: [event] };
  },
};

const R006 = {
  id: 'R006',
  name: 'Sensitive resource accessed after a suspicious login',
  severity: 55,
  stage: 'collection',
  mitre: ['T1213'],
  mergeMinutes: 15,
  evaluate(event, ctx) {
    if (!event.target?.sensitive || !ACCESS_ACTIONS.has(event.action)) return null;
    const logins = ctx.suspiciousLogins(minutes(ctx.config.rules.R006.windowMinutes));
    if (logins.length === 0) return null;
    return { key: userKey(event), evidence: [...logins, event] };
  },
};

const R007 = {
  id: 'R007',
  name: 'Unusual outbound data transfer',
  severity: 60,
  stage: 'exfiltration',
  mitre: ['T1048'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    const bytes = event.network?.bytesOut;
    if (bytes === undefined || bytes === null) return null;
    const { multiplier, absoluteBytes, minBytes, minSamples } = ctx.config.rules.R007;
    const base = ctx.baseline;
    const unusual =
      base?.baselineReady &&
      base.bytesOutCount >= minSamples &&
      bytes >= minBytes &&
      bytes > (base.bytesOutSum / base.bytesOutCount) * multiplier;
    if (bytes <= absoluteBytes && !unusual) return null;
    const key = userKey(event) ?? ipKey(event) ?? `source:${event.source}`;
    return { key, evidence: [event] };
  },
};

const R008 = {
  id: 'R008',
  name: 'Access key or token created',
  severity: 50,
  stage: 'persistence',
  mitre: ['T1098.001'],
  mergeMinutes: 10,
  evaluate(event, ctx) {
    if (!['key_created', 'token_created'].includes(event.action)) return null;
    if (event.outcome === 'failure') return null;
    const { windowMinutes, elevatedSeverity } = ctx.config.rules.R008;
    const logins = ctx.suspiciousLogins(minutes(windowMinutes));
    const key = userKey(event) ?? `account:${event.target?.account ?? 'unknown'}`;
    return logins.length
      ? { key, evidence: [...logins, event], severity: elevatedSeverity }
      : { key, evidence: [event] };
  },
};

const R009 = {
  id: 'R009',
  name: 'Repository made public or branch protection disabled',
  severity: 60,
  stage: 'exfiltration',
  mitre: ['T1567', 'T1562'],
  mergeMinutes: 10,
  evaluate(event) {
    if (!['repo_made_public', 'protection_disabled'].includes(event.action)) return null;
    if (event.outcome === 'failure') return null;
    return {
      key: userKey(event) ?? `repo:${event.target?.repo ?? 'unknown'}`,
      evidence: [event],
      ...(event.action === 'protection_disabled' && { stage: 'defense_evasion' }),
    };
  },
};

const STAGE_OF_ACTION = {
  login_failed: 'credential_access',
  data_transfer: 'exfiltration',
  resource_access: 'collection',
  repo_clone: 'collection',
  key_created: 'persistence',
  token_created: 'persistence',
};

const R010 = {
  id: 'R010',
  name: 'Known bad address',
  severity: 85,
  stage: 'initial_access',
  mitre: ['T1078'],
  mergeMinutes: 10,
  evaluate(event) {
    if (!event.tags?.includes('known_bad_ip')) return null;
    return {
      key: ipKey(event) ?? userKey(event) ?? `source:${event.source}`,
      evidence: [event],
      stage: STAGE_OF_ACTION[event.action] ?? 'initial_access',
    };
  },
};

const R011 = {
  id: 'R011',
  name: "Activity outside the user's usual hours",
  severity: 25,
  stage: 'initial_access',
  mitre: ['T1078'],
  mergeMinutes: 60,
  evaluate(event, ctx) {
    if (event.actor?.isBot || !event.actor?.username || !ctx.baseline?.baselineReady) return null;
    const hour = event.timestamp.getUTCHours();
    const { toleranceHours } = ctx.config.rules.R011;
    for (let d = -toleranceHours; d <= toleranceHours; d += 1) {
      if (ctx.baseline.hourHistogram[(hour + d + 24) % 24] > 0) return null;
    }
    return { key: userKey(event), evidence: [event], stage: STAGE_OF_ACTION[event.action] };
  },
};

function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const R012 = {
  id: 'R012',
  name: 'Impossible travel between logins',
  severity: 75,
  stage: 'initial_access',
  mitre: ['T1078'],
  mergeMinutes: 60,
  evaluate(event, ctx) {
    const geo = event.network?.geo;
    const last = ctx.baseline?.lastGeo;
    if (event.action !== 'login_success' || geo?.lat == null || last?.lat == null) return null;
    const hours = (event.timestamp - last.at) / 3_600_000;
    const km = distanceKm(last, geo);
    const { maxKmh, minKm } = ctx.config.rules.R012;
    if (hours <= 0 || km < minKm || km / hours <= maxKmh) return null;
    return { key: userKey(event), evidence: [event] };
  },
};

// Order matters: login rules run before the rules that depend on a suspicious login.
export const rules = [R001, R002, R003, R012, R004, R005, R006, R007, R008, R009, R010, R011];
export const SUSPICIOUS_LOGIN_RULES = new Set(['R002', 'R003', 'R012']);
