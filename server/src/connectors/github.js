import { createHmac, timingSafeEqual } from 'node:crypto';
import { Connector } from './base.js';

const clip = (value, max = 512) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

const defined = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined));

export function signBody(rawBody, secret) {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/** One entry per GitHub event type; each returns zero or more partial events. */
const handlers = {
  push(p) {
    const branch = p.ref?.replace('refs/heads/', '');
    return [
      {
        category: 'repo',
        action: 'code_push',
        target: { resource: clip(p.ref) },
        untrustedText: (p.commits ?? [])
          .slice(0, 20)
          .map((c) => String(c.message ?? '').slice(0, 4000)),
        tags: [
          ...(branch && branch === p.repository?.default_branch ? ['default_branch'] : []),
          ...(p.forced ? ['force_push'] : []),
        ],
      },
    ];
  },
  repository(p) {
    const actions = {
      publicized: 'repo_made_public',
      privatized: 'repo_made_private',
      created: 'repo_created',
      deleted: 'repo_deleted',
    };
    return actions[p.action] ? [{ category: 'repo', action: actions[p.action] }] : [];
  },
  public() {
    return [{ category: 'repo', action: 'repo_made_public' }];
  },
  member(p) {
    const account = clip(p.member?.login);
    if (p.action === 'removed') {
      return [{ category: 'iam', action: 'member_removed', target: { account } }];
    }
    if (!['added', 'edited'].includes(p.action)) return [];
    const role = clip(p.changes?.permission?.to ?? p.changes?.role_name?.to);
    return [{ category: 'iam', action: 'permission_changed', target: { account, role } }];
  },
  team(p) {
    if (!['added_to_repository', 'edited'].includes(p.action)) return [];
    const role = p.repository?.permissions?.admin ? 'admin' : clip(p.team?.permission);
    return [
      {
        category: 'iam',
        action: 'permission_changed',
        target: { resource: clip(p.team?.name), role },
      },
    ];
  },
  organization(p) {
    const actions = {
      member_added: 'user_created',
      member_removed: 'member_removed',
      member_invited: 'member_invited',
    };
    if (!actions[p.action]) return [];
    const account = clip(p.membership?.user?.login ?? p.invitation?.login);
    const role = clip(p.membership?.role);
    return [{ category: 'iam', action: actions[p.action], target: { account, role } }];
  },
  deploy_key(p) {
    if (p.action !== 'created') return [];
    return [
      {
        category: 'iam',
        action: 'key_created',
        target: { resource: clip(p.key?.title) },
        tags: p.key?.read_only === false ? ['write_access'] : [],
      },
    ];
  },
  workflow_run(p) {
    if (p.action !== 'completed') return [];
    return [
      {
        category: 'process',
        action: 'workflow_run',
        outcome: p.workflow_run?.conclusion === 'success' ? 'success' : 'failure',
        target: { resource: clip(p.workflow_run?.name) },
      },
    ];
  },
  branch_protection_rule(p) {
    return [
      {
        category: 'repo',
        action: p.action === 'deleted' ? 'protection_disabled' : 'protection_changed',
        target: { resource: clip(p.rule?.name) },
      },
    ];
  },
  secret_scanning_alert(p) {
    if (p.action !== 'created') return [];
    // Only the secret's type is kept, never its value.
    return [
      {
        category: 'repo',
        action: 'secret_exposed',
        target: { resource: clip(p.alert?.secret_type), sensitive: true },
        raw: { action: p.action, alert: { secret_type: p.alert?.secret_type } },
      },
    ];
  },
};

export class GitHubConnector extends Connector {
  verifyRequest(req, secret) {
    const given = Buffer.from(req.get('x-hub-signature-256') ?? '');
    const expected = Buffer.from(signBody(req.body, secret));
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  supports(event) {
    return Object.hasOwn(handlers, event);
  }

  /**
   * The event time is when we received it: payload times such as commit timestamps are set by
   * the client and could be forged to dodge time windows. GitHub does not send the actor's IP.
   */
  normalize(payload, { event, delivery, connectorId, receivedAt = new Date() }) {
    if (!this.supports(event)) return [];
    const login = clip(payload.sender?.login);
    const isBot = payload.sender?.type === 'Bot' || Boolean(login?.endsWith('[bot]'));
    const userId = payload.sender?.id != null ? String(payload.sender.id) : undefined;
    return handlers[event](payload).map((partial, index) => ({
      source: 'github',
      sourceEventId: `${delivery}:${index}`,
      connectorId,
      timestamp: receivedAt,
      outcome: 'success',
      raw: payload,
      ...partial,
      actor: defined({ username: login, userId, isBot }),
      target: defined({ repo: clip(payload.repository?.full_name), ...partial.target }),
    }));
  }
}

export const github = new GitHubConnector();
