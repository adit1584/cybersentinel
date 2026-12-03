import { readFileSync } from 'node:fs';
import geoip from 'geoip-lite';

const indicators = JSON.parse(
  readFileSync(new URL('../../../data/threat-indicators.json', import.meta.url), 'utf8'),
);
const badIps = new Set(indicators.ips);

export function enrich(event, config) {
  const tags = new Set(event.tags);
  const network = { ...event.network };
  const target = { ...event.target };

  if (network.srcIp && !network.geo) {
    const hit = geoip.lookup(network.srcIp);
    if (hit?.country) {
      network.geo = {
        country: hit.country,
        ...(hit.city && { city: hit.city }),
        ...(hit.ll?.[0] != null && { lat: hit.ll[0], lon: hit.ll[1] }),
      };
    }
  }
  if ([network.srcIp, network.dstIp].some((ip) => ip && badIps.has(ip))) {
    tags.add('known_bad_ip');
  }
  if (target.sensitive === undefined) {
    const subject = `${target.path ?? ''} ${target.resource ?? ''}`;
    if (config.sensitivePatterns.some((p) => new RegExp(p, 'i').test(subject.trim()))) {
      target.sensitive = true;
    }
  }
  return { ...event, network, target, tags: [...tags] };
}
