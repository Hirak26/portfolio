// Turns the coastlines into a soft "how much land is here" field: 1 well
// inland, 0 out at sea, 0.5 on the shore. The terrain is shaped from it.
//
// Polygons are filled by scanline into a plain array and then blurred, rather
// than drawn on a canvas, so the result is the same in every browser and the
// whole thing runs (and is tested) without a DOM.

import { BOUNDS, ESSOS, ISLANDS, MAINLAND, ellipse, smoothClosed, type Point } from './geography';

export interface LandMask {
  width: number;
  height: number;
  /** Land fraction at a table position, bilinearly sampled. Sea beyond the edges. */
  sample(x: number, z: number): number;
}

/** Cells per table unit. 20 gives a 5 cm grid on a 25 m table. */
const RESOLUTION = 20;
/** Blur radius in cells: how wide the beach between sea floor and plateau is. */
const SHORE = 3;

export function buildLandMask(): LandMask {
  const width = Math.ceil((BOUNDS.maxX - BOUNDS.minX) * RESOLUTION);
  const height = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) * RESOLUTION);
  const cells = new Float32Array(width * height);

  const toCol = (x: number) => (x - BOUNDS.minX) * RESOLUTION;
  const toRow = (z: number) => (z - BOUNDS.minZ) * RESOLUTION;

  const fill = (polygon: readonly Point[]) => {
    const cols = polygon.map(([x]) => toCol(x));
    const rows = polygon.map(([, z]) => toRow(z));
    const top = Math.max(0, Math.floor(Math.min(...rows)));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(...rows)));
    const crossings: number[] = [];
    for (let row = top; row <= bottom; row++) {
      const y = row + 0.5;
      crossings.length = 0;
      for (let i = 0; i < polygon.length; i++) {
        const j = (i + 1) % polygon.length;
        const y0 = rows[i] as number;
        const y1 = rows[j] as number;
        if (y0 <= y === y1 <= y) continue; // edge does not cross this scanline
        const x0 = cols[i] as number;
        const x1 = cols[j] as number;
        crossings.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, Math.ceil((crossings[k] as number) - 0.5));
        const to = Math.min(width - 1, Math.floor((crossings[k + 1] as number) - 0.5));
        for (let col = from; col <= to; col++) cells[row * width + col] = 1;
      }
    }
  };

  fill(smoothClosed(MAINLAND, 3));
  fill(smoothClosed(ESSOS, 3));
  for (const island of ISLANDS) fill(ellipse(island.at, island.rx, island.rz, island.turn));

  // Two passes of a box blur approximate a Gaussian closely enough for a shoreline.
  const scratch = new Float32Array(cells.length);
  for (let pass = 0; pass < 2; pass++) {
    boxBlur(cells, scratch, width, height, SHORE, true);
    boxBlur(scratch, cells, width, height, SHORE, false);
  }

  const sample = (x: number, z: number) => {
    const col = toCol(x) - 0.5;
    const row = toRow(z) - 0.5;
    const c0 = Math.floor(col);
    const r0 = Math.floor(row);
    const fc = col - c0;
    const fr = row - r0;
    const read = (c: number, r: number) =>
      c < 0 || r < 0 || c >= width || r >= height ? edgeValue(c, r, width, height, cells) : (cells[r * width + c] as number);
    return (
      (read(c0, r0) * (1 - fc) + read(c0 + 1, r0) * fc) * (1 - fr) +
      (read(c0, r0 + 1) * (1 - fc) + read(c0 + 1, r0 + 1) * fc) * fr
    );
  };

  return { width, height, sample };
}

/** Past the edge of the table the land simply continues as it was at the edge. */
function edgeValue(c: number, r: number, width: number, height: number, cells: Float32Array): number {
  const cc = Math.max(0, Math.min(width - 1, c));
  const rr = Math.max(0, Math.min(height - 1, r));
  return cells[rr * width + cc] as number;
}

function boxBlur(src: Float32Array, dst: Float32Array, width: number, height: number, radius: number, horizontal: boolean) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const stride = horizontal ? 1 : width;
  const window = radius * 2 + 1;
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * width : line;
    // Clamp at the ends so land that runs off the table does not fade out there.
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += src[base + Math.max(0, Math.min(length - 1, k)) * stride] as number;
    }
    for (let i = 0; i < length; i++) {
      dst[base + i * stride] = sum / window;
      const leaving = Math.max(0, i - radius);
      const entering = Math.min(length - 1, i + radius + 1);
      sum += (src[base + entering * stride] as number) - (src[base + leaving * stride] as number);
    }
  }
}
