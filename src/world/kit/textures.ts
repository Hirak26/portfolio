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
 * The cartographer's layer: what is inked on top of the painted land. Mostly
 * transparent; the terrain shader lays it over its own colours.
 * Call only after the display typeface has loaded.
 */
export function inkTexture(pixelsPerUnit = 84): THREE.CanvasTexture {
  const width = Math.round((BOUNDS.maxX - BOUNDS.minX) * pixelsPerUnit);
  const height = Math.round((BOUNDS.maxZ - BOUNDS.minZ) * pixelsPerUnit);
  const [canvas, ctx] = canvasOf(width, height);

  // Work in table units from here on.
  ctx.scale(pixelsPerUnit, pixelsPerUnit);
  ctx.translate(-BOUNDS.minX, -BOUNDS.minZ);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Rivers, painted: thin at the source and broadening toward the sea. Each is
  // drawn as a run of overlapping strokes, every one starting further
  // downstream and a little wider than the last.
  for (const river of RIVERS) {
    const course = smoothOpen(river, 3);
    const steps = 7;
    for (const [tint, share] of [
      ['#2f586c', 1],
      ['#6fa0b6', 0.42],
    ] as const) {
      for (let step = 0; step < steps; step++) {
        const from = Math.floor((step / steps) * (course.length - 1));
        ctx.beginPath();
        course.slice(from).forEach(([x, z], i) => (i === 0 ? ctx.moveTo(x, z) : ctx.lineTo(x, z)));
        ctx.strokeStyle = tint;
        ctx.lineWidth = (0.026 + 0.05 * (step / (steps - 1))) * share;
        ctx.stroke();
      }
    }
  }

  // The Kingsroad: a pale worn track with a darker dashed centre line.
  const trace = (path: readonly Point[]) => {
    ctx.beginPath();
    path.forEach(([x, z], i) => {
      if (i === 0) {
        ctx.moveTo(x, z);
        return;
      }
      // Ease each corner by curving through the midpoints of the legs.
      const [px, pz] = path[i - 1] as Point;
      if (i === path.length - 1) ctx.quadraticCurveTo(px, pz, x, z);
      else ctx.quadraticCurveTo(px, pz, (px + x) / 2, (pz + z) / 2);
    });
  };
  trace(KINGSROAD);
  ctx.strokeStyle = 'rgba(214, 190, 140, 0.55)';
  ctx.lineWidth = 0.075;
  ctx.stroke();
  trace(KINGSROAD);
  ctx.setLineDash([0.09, 0.075]);
  ctx.strokeStyle = 'rgba(48, 30, 16, 0.75)';
  ctx.lineWidth = 0.022;
  ctx.stroke();
  ctx.setLineDash([]);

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
