// Textures painted at start-up with the 2D canvas. Nothing is downloaded: the
// oak of the table and the ink on the map are drawn here, from a seed.

import * as THREE from 'three/webgpu';
import { BOUNDS, KINGSROAD, RIVERS, type Point } from '../map/geography';
import { between, mulberry32 } from '../math/rng';

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  return [canvas, ctx];
}

/** Dark, straight-grained oak. Tiles in both directions; the grain runs along v. */
export function oakTexture(size = 1024): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(size, size);
  const rng = mulberry32(1837);

  ctx.fillStyle = '#2b1b10';
  ctx.fillRect(0, 0, size, size);

  // Broad bands of lighter and darker growth.
  for (let i = 0; i < 46; i++) {
    const x = rng() * size;
    const w = between(rng, 8, 70);
    const light = rng() > 0.5;
    ctx.fillStyle = light ? `rgba(120, 78, 40, ${between(rng, 0.04, 0.12)})` : `rgba(8, 4, 2, ${between(rng, 0.05, 0.16)})`;
    for (const offset of [-size, 0, size]) ctx.fillRect(x + offset, 0, w, size);
  }

  // The grain itself: many fine, slightly wandering lines.
  for (let i = 0; i < 520; i++) {
    const x0 = rng() * size;
    const wobble = between(rng, 1, 7);
    const phase = rng() * Math.PI * 2;
    const period = between(rng, 0.6, 2.2);
    ctx.strokeStyle = rng() > 0.45 ? `rgba(160, 108, 58, ${between(rng, 0.03, 0.1)})` : `rgba(6, 3, 1, ${between(rng, 0.05, 0.2)})`;
    ctx.lineWidth = between(rng, 0.6, 2.2);
    // Only lines near an edge need a wrapped twin to keep the texture tileable.
    const offsets = x0 < 12 ? [0, size] : x0 > size - 12 ? [0, -size] : [0];
    for (const offset of offsets) {
      ctx.beginPath();
      for (let y = 0; y <= size; y += 64) {
        // A whole number of waves over the height keeps the texture tileable.
        const x = x0 + offset + Math.sin(phase + (y / size) * Math.PI * 2 * Math.round(period)) * wobble;
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Pores: short dark flecks along the grain.
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(4, 2, 1, ${between(rng, 0.1, 0.35)})`;
    ctx.fillRect(rng() * size, rng() * size, between(rng, 0.6, 1.4), between(rng, 3, 14));
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Round the corners of an open path by corner-cutting, keeping its two ends where they are. */
function smoothOpen(path: readonly Point[], rounds: number): Point[] {
  let current = path.slice();
  for (let r = 0; r < rounds; r++) {
    const next: Point[] = [current[0] as Point];
    for (let i = 0; i < current.length - 1; i++) {
      const [ax, az] = current[i] as Point;
      const [bx, bz] = current[i + 1] as Point;
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    next.push(current[current.length - 1] as Point);
    current = next;
  }
  return current;
}

/** A region's name and where it is lettered across the land. */
interface Lettering {
  text: string;
  at: Point;
  /** Letter height in table units. */
  size: number;
  /** Rotation in radians; 0 reads west to east. */
  turn?: number;
  /** Extra space between letters, in ems. */
  spread?: number;
}

const REGIONS: Lettering[] = [
  { text: 'BEYOND THE WALL', at: [0.6, -10.25], size: 0.24, spread: 0.3 },
  { text: 'THE NORTH', at: [0.55, -4.75], size: 0.5, spread: 0.4, turn: -0.12 },
  { text: 'THE VALE', at: [2.45, -1.75], size: 0.2, spread: 0.25, turn: 0.5 },
  { text: 'THE RIVERLANDS', at: [-0.5, 0.75], size: 0.22, spread: 0.3, turn: -0.08 },
  { text: 'THE WESTERLANDS', at: [-2.9, 1.75], size: 0.17, spread: 0.2, turn: 1.25 },
  { text: 'THE REACH', at: [-1.7, 5.9], size: 0.42, spread: 0.45, turn: -0.2 },
  { text: 'THE STORMLANDS', at: [2.65, 5.0], size: 0.15, spread: 0.15, turn: 1.0 },
  { text: 'DORNE', at: [0.8, 8.45], size: 0.42, spread: 0.6, turn: 0.1 },
];

/**
 * The cartographer's lettering: region names, inked on top of the painted
 * land. Mostly transparent; the terrain shader lays it over its own colours.
 * Call only after the display typeface has loaded.
 */
export function inkTexture(pixelsPerUnit = 84): THREE.CanvasTexture {
  const width = Math.round((BOUNDS.maxX - BOUNDS.minX) * pixelsPerUnit);
  const height = Math.round((BOUNDS.maxZ - BOUNDS.minZ) * pixelsPerUnit);
  const [canvas, ctx] = canvasOf(width, height);

  // Work in table units from here on.
  ctx.scale(pixelsPerUnit, pixelsPerUnit);
  ctx.translate(-BOUNDS.minX, -BOUNDS.minZ);

  // Region names, lettered in iron-gall ink.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const region of REGIONS) {
    ctx.save();
    ctx.translate(region.at[0], region.at[1]);
    ctx.rotate(region.turn ?? 0);
    ctx.font = `700 ${region.size}px Cinzel, serif`;
    // letterSpacing is recent; where it is missing the names simply sit tighter.
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(region.spread ?? 0) * region.size}px`;
    ctx.fillStyle = 'rgba(34, 22, 12, 0.5)';
    ctx.fillText(region.text, 0, 0);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** How far from a line its distance is still recorded, in table units. Beyond this the field is flat. */
const FIELD_REACH = 0.3;

/** The Kingsroad's course, with each corner eased by curving through the midpoints of its legs. */
function roadCourse(path: readonly Point[], steps = 8): Point[] {
  const course: Point[] = [path[0] as Point];
  let from = path[0] as Point;
  for (let i = 1; i < path.length; i++) {
    const control = path[i - 1] as Point;
    const here = path[i] as Point;
    const to: Point = i === path.length - 1 ? here : [(control[0] + here[0]) / 2, (control[1] + here[1]) / 2];
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = 1 - t;
      course.push([u * u * from[0] + 2 * u * t * control[0] + t * t * to[0], u * u * from[1] + 2 * u * t * control[1] + t * t * to[1]]);
    }
    from = to;
  }
  return course;
}

/** Rivers and the Kingsroad as fields the terrain shader draws lines from. */
export interface InkLines {
  /** Per texel: the step to the nearest river (red, green), the distance to it (blue), and how far down its course that is, 0 to 1 (alpha). */
  rivers: THREE.DataTexture;
  /** The same for the Kingsroad, with alpha the distance travelled along it in table units. */
  road: THREE.DataTexture;
  dispose(): void;
}

/**
 * Rivers and the Kingsroad, not as a picture but as measurements: for every
 * point on the map, the step from it to the nearest point of the line. The
 * terrain shader draws the lines from these, so they stay sharp however close
 * the camera comes. A picture of a line blurs when magnified; a step to a
 * straight line varies evenly across the map, so the GPU's interpolation
 * between texels reproduces it exactly, and its length is the true distance.
 * (A plain distance would not do: it turns a corner at the line itself, and
 * interpolation rounds that corner off, breaking thin lines into beads.)
 */
export function inkLines(pixelsPerUnit = 40): InkLines {
  const width = Math.round((BOUNDS.maxX - BOUNDS.minX) * pixelsPerUnit);
  const height = Math.round((BOUNDS.maxZ - BOUNDS.minZ) * pixelsPerUnit);
  const texel = (BOUNDS.maxX - BOUNDS.minX) / width;

  const blank = () => {
    const field = new Float32Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      field[i * 4] = FIELD_REACH;
      field[i * 4 + 2] = FIELD_REACH;
    }
    return field;
  };

  /** Record a course into a field, wherever it is the nearest line. */
  const lay = (field: Float32Array, course: readonly Point[], progress: (travelled: number, total: number) => number) => {
    let total = 0;
    for (let i = 0; i < course.length - 1; i++) {
      const [ax, az] = course[i] as Point;
      const [bx, bz] = course[i + 1] as Point;
      total += Math.hypot(bx - ax, bz - az);
    }
    let travelled = 0;
    for (let i = 0; i < course.length - 1; i++) {
      const [ax, az] = course[i] as Point;
      const [bx, bz] = course[i + 1] as Point;
      const length = Math.hypot(bx - ax, bz - az);
      if (length === 0) continue;
      // Only the texels near this leg can be nearer to it than to anything else.
      const col0 = Math.max(0, Math.floor((Math.min(ax, bx) - FIELD_REACH - BOUNDS.minX) / texel));
      const col1 = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + FIELD_REACH - BOUNDS.minX) / texel));
      // Row 0 of the data is the texture's bottom edge, which is the map's southern one.
      const row0 = Math.max(0, Math.floor((BOUNDS.maxZ - Math.max(az, bz) - FIELD_REACH) / texel));
      const row1 = Math.min(height - 1, Math.ceil((BOUNDS.maxZ - Math.min(az, bz) + FIELD_REACH) / texel));
      for (let row = row0; row <= row1; row++) {
        const z = BOUNDS.maxZ - (row + 0.5) * texel;
        for (let col = col0; col <= col1; col++) {
          const x = BOUNDS.minX + (col + 0.5) * texel;
          const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (length * length)));
          const stepX = ax + (bx - ax) * t - x;
          const stepZ = az + (bz - az) * t - z;
          const distance = Math.hypot(stepX, stepZ);
          const at = (row * width + col) * 4;
          if (distance < (field[at + 2] as number)) {
            field[at] = stepX;
            field[at + 1] = stepZ;
            field[at + 2] = distance;
            field[at + 3] = progress(travelled + t * length, total);
          }
        }
      }
      travelled += length;
    }
  };

  // Half-precision floats: every GPU can interpolate those, which is the whole point.
  const toTexture = (field: Float32Array) => {
    const data = new Uint16Array(field.length);
    for (let i = 0; i < field.length; i++) data[i] = THREE.DataUtils.toHalfFloat(field[i] as number);
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };

  // A river is measured from source (0) to mouth (1), so that it can widen on the way down.
  const riverField = blank();
  for (const river of RIVERS) lay(riverField, smoothOpen(river, 3), (travelled, total) => travelled / total);
  // The road is measured in table units along it, for the dashes of its centre line.
  const roadField = blank();
  lay(roadField, roadCourse(KINGSROAD), (travelled) => travelled);

  const rivers = toTexture(riverField);
  const road = toTexture(roadField);
  return {
    rivers,
    road,
    dispose() {
      rivers.dispose();
      road.dispose();
    },
  };
}
