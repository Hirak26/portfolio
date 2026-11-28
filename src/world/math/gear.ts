// Gear geometry as plain numbers, so the mechanism can be reasoned about and
// tested without a renderer. A gear is described by its tooth count and module
// (pitch diameter divided by tooth count); two gears mesh when they share a
// module and their centres sit one pitch radius plus the other apart.

export interface GearSpec {
  teeth: number;
  /** Pitch diameter / teeth. Gears only mesh with gears of the same module. */
  module: number;
  /** Radius of the central bore. */
  bore?: number;
}

export interface GearDims {
  pitchRadius: number;
  /** Tooth tips. */
  outerRadius: number;
  /** Bottom of the gaps between teeth. */
  rootRadius: number;
}

export function gearDims({ teeth, module }: GearSpec): GearDims {
  const pitchRadius = (teeth * module) / 2;
  return {
    pitchRadius,
    outerRadius: pitchRadius + module,
    rootRadius: pitchRadius - 1.25 * module,
  };
}

/**
 * Outline of a gear as a flat list of [x, y] points, counter-clockwise, with
 * a tooth centred on angle 0. Teeth are trapezoids: straight flanks read
 * clearly at the size these are seen, where true involute curves would not.
 */
export function gearOutline(spec: GearSpec): [number, number][] {
  const { teeth } = spec;
  const { outerRadius, rootRadius } = gearDims(spec);
  const pitch = (Math.PI * 2) / teeth;
  // Fractions of one tooth pitch: half-width of the tooth at its tip and at its root.
  const tipHalf = pitch * 0.14;
  const rootHalf = pitch * 0.27;
  const points: [number, number][] = [];
  for (let i = 0; i < teeth; i++) {
    const centre = i * pitch;
    for (const [angle, radius] of [
      [centre - rootHalf, rootRadius],
      [centre - tipHalf, outerRadius],
      [centre + tipHalf, outerRadius],
      [centre + rootHalf, rootRadius],
    ] as const) {
      points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
  }
  return points;
}

/** Distance between the centres of two meshed gears. */
export function centreDistance(a: GearSpec, b: GearSpec): number {
  return gearDims(a).pitchRadius + gearDims(b).pitchRadius;
}

/**
 * Rotation of a driven gear so its teeth stay engaged with the driver's.
 *
 * `bearing` is the direction from the driver's centre to the driven gear's
 * centre. Both gears are built with a tooth centred on their own angle 0.
 * At the point of contact a driver tooth must face a driven gap, and the two
 * surfaces must move together, which fixes both the ratio and the phase.
 */
export function drivenAngle(driver: GearSpec, driverAngle: number, driven: GearSpec, bearing: number): number {
  const ratio = driver.teeth / driven.teeth;
  const halfTooth = Math.PI / driven.teeth;
  return bearing + Math.PI + halfTooth - (driverAngle - bearing) * ratio;
}
