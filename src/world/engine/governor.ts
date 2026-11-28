// Keeps the realm usable on hardware it has never met. The capability check
// at start-up is only a guess from what a device says about itself; this
// watches what the device actually does, and trades a little resolution for
// frame rate when frames arrive badly late (and gives it back when there is
// headroom).
//
// It is deliberately reluctant. This is a model to be looked at closely, and
// a sharp picture at 40 frames a second serves that better than a soft one at
// 60; and when a laptop is thermally throttled, lowering resolution was
// measured to buy almost nothing. So it acts only below about 35 frames a
// second, and never gives up more than a fifth of the resolution.
//
// Pure arithmetic over frame times, so the policy can be tested without a GPU.

export interface GovernorOptions {
  /** Lowest fraction of full resolution it will fall to. */
  floor?: number;
  /** Frames to average before deciding anything. */
  window?: number;
  /** Mean frame time, in ms, above which resolution is reduced. */
  tooSlow?: number;
  /** Mean frame time, in ms, below which resolution may be restored. */
  comfortable?: number;
}

export interface Governor {
  /** Fraction of full resolution currently in force, from `floor` to 1. */
  readonly scale: number;
  /**
   * Report how long the last frame took. Returns the new scale when it has
   * just changed, otherwise null.
   */
  frame(milliseconds: number): number | null;
}

export function createGovernor(options: GovernorOptions = {}): Governor {
  const floor = options.floor ?? 0.8;
  const size = options.window ?? 50;
  // Act when the average is clearly too slow; restore only when it is clearly
  // comfortable, so the two never chase each other.
  const tooSlow = options.tooSlow ?? 28;
  const comfortable = options.comfortable ?? 15;

  let scale = 1;
  let sum = 0;
  let count = 0;
  // After any change, let a window pass unmeasured: the first frames at a new
  // resolution include the cost of reallocating buffers.
  let settling = 0;

  return {
    get scale() {
      return scale;
    },
    frame(ms) {
      // A frame this late is a background tab or a hitch, not a slow GPU.
      if (ms > 250 || ms <= 0) return null;
      if (settling > 0) {
        settling--;
        return null;
      }
      sum += ms;
      count++;
      if (count < size) return null;

      const mean = sum / count;
      sum = 0;
      count = 0;

      let next = scale;
      if (mean > tooSlow) {
        // Pixel work scales with area, so aim the area at the frame budget
        // rather than creeping down a step at a time.
        next = Math.max(floor, scale * Math.max(0.85, Math.sqrt(22 / mean)));
      } else if (mean < comfortable && scale < 1) {
        next = Math.min(1, scale * 1.1);
      }
      if (Math.abs(next - scale) < 0.01) return null;

      scale = next;
      settling = Math.ceil(size / 2);
      return scale;
    },
  };
}
