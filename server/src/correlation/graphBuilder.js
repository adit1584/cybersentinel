// Timeline and attack graph from an incident's events (spec §10.5). Pure functions.

/** Actions that plausibly lead to others when the same user does both. A hint, not proof. */
const CAUSES = {
  login_failed: ['login_success'],
  login_success: [
    'user_created',
    'permission_changed',
    'key_created',
    'token_created',
    'resource_access',
    'repo_clone',
    'protection_disabled',
    'repo_made_public',
    'data_transfer',
  ],
  user_created: ['permission_changed'],
  resource_access: ['data_transfer'],
  repo_clone: ['data_transfer'],
};

const subject = (t = {}) => t.path ?? t.account ?? t.repo ?? t.resource ?? '';

const signature = (e) =>
  [e.action, e.outcome, e.actor?.username, e.network?.srcIp, subject(e.target)].join('|');

/**
 * Consecutive repeats collapse into one step ("login_failed ×14"), which keeps the graph
 * readable and model prompts small without dropping any event id.
 */
export function groupEvents(events) {
  const sorted = [...events].sort(
    (a, b) => a.timestamp - b.timestamp || a.eventId.localeCompare(b.eventId),
  );
  const groups = [];
  let previous = null;
  for (const event of sorted) {
    const key = signature(event);
    if (key !== previous) {
      groups.push({
        id: `g${groups.length + 1}`,
        action: event.action,
        outcome: event.outcome,
        source: event.source,
        user: event.actor?.username ?? null,
        ip: event.network?.srcIp ?? null,
        country: event.network?.geo?.country ?? null,
        host: event.device?.hostname ?? null,
        target: { ...(event.target ?? {}) },
        bytesOut: 0,
        severity: 0,
        count: 0,
        first: event.timestamp,
        last: event.timestamp,
        eventIds: [],
      });
      previous = key;
    }
    const group = groups.at(-1);
    group.count += 1;
    group.last = event.timestamp;
    group.eventIds.push(event.eventId);
    group.bytesOut += event.network?.bytesOut ?? 0;
    group.severity = Math.max(group.severity, event.severity ?? 0);
  }
  return groups;
}

export function buildGraph(groups) {
  const nodes = new Map();
  const edges = [];
  const edge = (source, target, type) =>
    edges.push({ id: `${type}:${source}>${target}`, source, target, type });
  const entity = (type, value) => {
    const id = `${type}:${value}`;
    if (!nodes.has(id)) nodes.set(id, { id, type, label: value });
    return id;
  };

  groups.forEach((group, index) => {
    nodes.set(group.id, {
      id: group.id,
      type: 'event',
      label: group.count > 1 ? `${group.action} ×${group.count}` : group.action,
      severity: group.severity,
      time: group.first,
      eventIds: group.eventIds,
    });
    if (group.user) edge(entity('user', group.user), group.id, 'same_actor');
    if (group.ip) edge(entity('ip', group.ip), group.id, 'same_ip');
    if (group.host) edge(entity('host', group.host), group.id, 'same_host');
    if (group.target.account && group.target.account !== group.user) {
      edge(group.id, entity('user', group.target.account), 'targets');
    }
    if (index > 0) edge(groups[index - 1].id, group.id, 'temporal_next');

    const cause = groups
      .slice(0, index)
      .reverse()
      .find((g) => g.user === group.user && CAUSES[g.action]?.includes(group.action));
    if (cause) edge(cause.id, group.id, 'causal_hint');
  });

  return { nodes: [...nodes.values()], edges };
}
