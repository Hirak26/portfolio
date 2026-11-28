// Keeps the realm smooth on hardware it has never met. The capability check
// at start-up is only a guess from what a device says about itself; this
// watches what the device actually does, and trades resolution for frame rate
// when frames start arriving late (and gives it back when there is headroom).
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
  const floor = options.floor ?? 0.5;
  const size = options.window ?? 50;
  // 60 fps is 16.7 ms a frame. Act when the average is clearly worse than
  // that; restore only when it is clearly better, so the two never chase each other.
  const tooSlow = options.tooSlow ?? 21;
  const comfortable = options.comfortable ?? 12.5;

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
        next = Math.max(floor, scale * Math.max(0.7, Math.sqrt(16.7 / mean)));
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
