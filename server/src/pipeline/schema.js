// The one normalized event shape every connector must produce.
import { z } from 'zod';
import { CATEGORIES, OUTCOMES, SOURCES } from '../models/constants.js';

const text = z.string().trim().min(1).max(512);
// Account names are matched case-insensitively across sources.
const account = text.transform((v) => v.toLowerCase());
const ip = z.union([z.ipv4(), z.ipv6()]);
const timestamp = z
  .union([z.date(), z.iso.datetime({ offset: true })])
  .transform((v) => new Date(v));

export const eventFields = {
  timestamp,
  category: z.enum(CATEGORIES).default('other'),
  action: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,63}$/, 'action must be snake_case, e.g. login_failed'),
  outcome: z.enum(OUTCOMES).default('unknown'),
  actor: z
    .strictObject({
      username: account.optional(),
      userId: text.optional(),
      email: text.optional(),
      isBot: z.boolean().default(false),
    })
    .prefault({}),
  target: z
    .strictObject({
      resource: text.optional(),
      path: text.optional(),
      repo: text.optional(),
      account: account.optional(),
      role: account.optional(),
      sensitive: z.boolean().optional(),
    })
    .prefault({}),
  network: z
    .strictObject({
      srcIp: ip.optional(),
      dstIp: ip.optional(),
      geo: z
        .strictObject({
          country: text.optional(),
          city: text.optional(),
          lat: z.number().min(-90).max(90).optional(),
          lon: z.number().min(-180).max(180).optional(),
        })
        .optional(),
      userAgent: text.optional(),
      bytesOut: z.number().nonnegative().optional(),
    })
    .prefault({}),
  device: z.strictObject({ hostname: account.optional(), os: text.optional() }).prefault({}),
  raw: z.unknown().optional(),
  // Free text controlled by outside parties. Always treated as data, never instructions.
  untrustedText: z.array(z.string().max(4000)).max(50).default([]),
  tags: z.array(text).max(30).default([]),
};

export const normalizedEventSchema = z.strictObject({
  source: z.enum(SOURCES),
  sourceEventId: text.optional(),
  connectorId: z.string().optional(),
  scenarioId: text.optional(),
  ...eventFields,
});
