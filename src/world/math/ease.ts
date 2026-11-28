// Timing. Every moving part of the realm is a pure function of one clock: no
// tweens are started or stopped, nothing remembers the last frame. Ask for any
// moment and the whole machine can be posed at it, which is what makes the
// opening scrub-able, testable and identical on every run.

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Progress, 0 to 1, of a motion that starts at `start` and lasts `duration` seconds. */
export const span = (time: number, start: number, duration: number) =>
  duration <= 0 ? (time >= start ? 1 : 0) : clamp01((time - start) / duration);

export const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/**
 * Overshoots its target and settles back: a heavy part driven home and
 * seating itself. `overshoot` is how far past the target it travels, as a
 * fraction of the whole move.
 */
export const easeOutBack = (t: number, overshoot = 0.1) => {
  // Solve the classic "back" curve's constant for the requested overshoot.
  const c = overshootConstant(overshoot);
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

const overshootCache = new Map<number, number>();
function overshootConstant(overshoot: number): number {
  const cached = overshootCache.get(overshoot);
  if (cached !== undefined) return cached;
  // Peak of 1 + (c+1)u³ + cu² on u ∈ [-1, 0] is 1 + 4c³ / (27 (c+1)²). Bisect for c.
  const peak = (c: number) => (4 * c ** 3) / (27 * (c + 1) ** 2);
  let lo = 0;
  let hi = 10;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (peak(mid) < overshoot) lo = mid;
    else hi = mid;
  }
  const c = (lo + hi) / 2;
  overshootCache.set(overshoot, c);
  return c;
}

/**
 * Angle of a wheel that is spun up hard and coasts down to a steady idle.
 * Returns radians turned by `time`. The spin-down is the integral of a
 * decaying speed, so position and speed are both continuous: no snap when the
 * flourish ends.
 */
export function spinDown(time: number, start: number, duration: number, extraTurns: number, idleSpeed: number): number {
  const u = span(time, start, duration);
  return idleSpeed * Math.max(0, time) + extraTurns * Math.PI * 2 * easeOutCubic(u);
}
