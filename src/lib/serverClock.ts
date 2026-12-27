/**
 * Shared server clock. A sample is always late by its delivery time (or by much
 * more when Convex replays a cached query), so the highest offset seen is the
 * most accurate one. Anchored to performance.now() so device clock changes
 * cannot move it.
 */
let offset: number | null = null;

export function observeServerNow(serverNow: number): void {
  const sample = serverNow - performance.now();
  if (offset === null || sample > offset) offset = sample;
}

/** A match played alone may run ahead of the world; the next room must not inherit that. */
export function forgetServerNow(): void {
  offset = null;
}

export function getServerNow(): number {
  return offset === null ? Date.now() : performance.now() + offset;
}
