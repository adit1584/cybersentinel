// Per-key sliding windows ordered by EVENT time, never by arrival time.
const MAX_KEYS = 50_000;
// Bounds the work per event during a flood. Far above every rule threshold.
const MAX_PER_KEY = 1000;

export class WindowStore {
  #keys = new Map();

  constructor(retentionMs) {
    this.retentionMs = retentionMs;
  }

  add(key, event) {
    const list = this.#keys.get(key) ?? [];
    // Re-inserting keeps the Map in least-recently-used order.
    this.#keys.delete(key);
    this.#keys.set(key, list);

    let i = list.length;
    while (i > 0 && list[i - 1].timestamp > event.timestamp) i -= 1;
    list.splice(i, 0, event);

    // Prune relative to the event being processed, so replaying older data still works.
    const cutoff = event.timestamp - this.retentionMs;
    while (list.length && list[0].timestamp < cutoff) list.shift();
    if (list.length > MAX_PER_KEY) list.splice(0, list.length - MAX_PER_KEY);

    if (this.#keys.size > MAX_KEYS) this.#keys.delete(this.#keys.keys().next().value);
  }

  /** Events for `key` with time in [at - spanMs, at]. */
  between(key, at, spanMs) {
    const from = at - spanMs;
    return (this.#keys.get(key) ?? []).filter((e) => e.timestamp >= from && e.timestamp <= at);
  }
}
