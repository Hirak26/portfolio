import { describe, expect, it } from 'vitest';
import { createGovernor } from './governor';

/** Feed `frames` frames of `ms` each; return every scale change that resulted. */
function run(governor: ReturnType<typeof createGovernor>, ms: number, frames: number): number[] {
  const changes: number[] = [];
  for (let i = 0; i < frames; i++) {
    const changed = governor.frame(ms);
    if (changed !== null) changes.push(changed);
  }
  return changes;
}

describe('governor', () => {
  it('leaves a device that keeps up at full resolution', () => {
    const governor = createGovernor();
    expect(run(governor, 16.7, 2000)).toEqual([]);
    expect(governor.scale).toBe(1);
  });

  it('lowers resolution when frames arrive late, in proportion to how late', () => {
    const mild = createGovernor();
    const severe = createGovernor();
    const [firstMild] = run(mild, 29, 200);
    const [firstSevere] = run(severe, 60, 200);
    expect(firstMild).toBeLessThan(1);
    expect(firstSevere).toBeLessThan(firstMild as number);
  });

  it('never falls below its floor, however slow the device', () => {
    const governor = createGovernor({ floor: 0.6 });
    run(governor, 80, 5000);
    expect(governor.scale).toBe(0.6);
    // By default it keeps at least four fifths of the resolution: sharpness comes first.
    const reluctant = createGovernor();
    run(reluctant, 80, 5000);
    expect(reluctant.scale).toBe(0.8);
  });

  it('leaves a slightly slow device alone', () => {
    // 45 frames a second is not worth softening the picture for.
    const governor = createGovernor();
    expect(run(governor, 22, 2000)).toEqual([]);
  });

  it('gives resolution back once there is headroom, but never beyond full', () => {
    const governor = createGovernor();
    run(governor, 40, 400);
    const lowered = governor.scale;
    expect(lowered).toBeLessThan(1);
    run(governor, 9, 3000);
    expect(governor.scale).toBeGreaterThan(lowered);
    expect(governor.scale).toBeLessThanOrEqual(1);
  });

  it('does not chase its own tail between "too slow" and "comfortable"', () => {
    // 20 ms is neither: nothing should change, in either direction.
    const governor = createGovernor();
    run(governor, 40, 200);
    const lowered = governor.scale;
    expect(run(governor, 20, 2000)).toEqual([]);
    expect(governor.scale).toBe(lowered);
  });

  it('ignores hitches and background-tab gaps', () => {
    const governor = createGovernor();
    for (let i = 0; i < 2000; i++) governor.frame(i % 40 === 0 ? 900 : 16.7);
    expect(governor.scale).toBe(1);
  });

  it('pauses after a change, so one slow spell is not counted twice', () => {
    const governor = createGovernor({ window: 50 });
    const changes = run(governor, 30, 50 + 25 + 49);
    // One window to decide, half a window settling, then not yet a full window more.
    expect(changes).toHaveLength(1);
  });
});
