/** Connector interface (spec §7). Connectors are read-only: they only receive data. */
export class Connector {
  validateConfig(_config) {
    return true;
  }

  verifyRequest(_req, _secret) {
    return false;
  }

  /** @returns normalized event candidates; the ingest pipeline validates them. */
  normalize(_payload, _context) {
    throw new Error('normalize() not implemented');
  }
}
