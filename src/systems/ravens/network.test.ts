import { describe, expect, it } from 'vitest';
import { NETWORK, assign, createNetwork, type Network } from './network';

const run = (network: Network, seconds: number) => {
  for (let i = 0; i < seconds * 20; i++) network.step(0.05);
};

describe('sharing roosts among rookeries', () => {
  const held = (after: (number | null)[], id: number) => after.filter((owner) => owner === id).length;

  it('gives every roost exactly one living holder, and no one more than one above another', () => {
    for (const alive of [[0], [0, 1], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4]]) {
      const after = assign([null, null, null, null, null, null], alive);
      expect(after.every((owner) => owner !== null && alive.includes(owner))).toBe(true);
      const counts = alive.map((id) => held(after, id));
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it('moves only the dead rookery’s roosts when one is lost', () => {
    const before = [0, 0, 1, 1, 2, 2];
    const after = assign(before, [0, 2]);
    before.forEach((owner, roost) => {
      if (owner !== 1) expect(after[roost]).toBe(owner);
    });
    expect(held(after, 0)).toBe(3);
    expect(held(after, 2)).toBe(3);
  });

  it('takes no more from the others than a newcomer’s fair share', () => {
    const before = [0, 0, 0, 1, 1, 1];
    const after = assign(before, [0, 1, 2]);
    expect(held(after, 2)).toBe(2);
    expect(before.filter((owner, roost) => after[roost] !== owner)).toHaveLength(2);
    const fourth = assign(after, [0, 1, 2, 3]);
    expect(held(fourth, 3)).toBe(1);
    expect(after.filter((owner, roost) => fourth[roost] !== owner)).toHaveLength(1);
  });
});

describe('the raven network', () => {
  it('keeps up in peace: every raven archived, little waiting, nothing twice, nothing lost', () => {
    const network = createNetwork(3);
    run(network, 60);
    const view = network.view();
    expect(view.lag).toBeLessThan(150);
    expect(view.totals.twice).toBe(0);
    expect(view.totals.lost).toBe(0);
    expect(view.totals.archived).toBeGreaterThan(view.totals.sent * 0.95);
    expect(view.latency.worst).toBeLessThan(3);
  });

  it('keeps each house’s ravens in the order they were sent, whatever happens to the flock', () => {
    const network = createNetwork(5);
    run(network, 10);
    network.burn();
    run(network, 12);
    network.raise();
    network.setSnow(true);
    run(network, 10);
    network.setSnow(false);
    run(network, 20);
    expect(network.arrivals.size).toBe(NETWORK.houses);
    for (const [house, order] of network.arrivals) {
      for (let i = 1; i < order.length; i++) {
        if ((order[i] as number) <= (order[i - 1] as number)) throw new Error(`house ${house}: raven ${order[i]} arrived after ${order[i - 1]}`);
      }
    }
  });

  it('goes unaware of a burned rookery for the session timeout, then reassigns its roosts to the living', () => {
    const network = createNetwork(3);
    run(network, 5);
    const burned = network.burn();
    expect(network.view().state).toBe('unnoticed');
    run(network, NETWORK.sessionTimeout - 0.5);
    expect(network.view().roosts.some((roost) => roost.owner === burned)).toBe(true);
    run(network, NETWORK.rebalancePause + 1.5);
    const view = network.view();
    expect(view.state).toBe('steady');
    expect(view.roosts.every((roost) => roost.owner !== burned && roost.ownerAlive)).toBe(true);
    expect(view.rookeries.filter((rookery) => rookery.alive)).toHaveLength(2);
  });

  it('delivers at least once: after a fire nothing is missing, and a few ravens arrive twice', () => {
    const network = createNetwork(9);
    run(network, 8);
    network.burn();
    run(network, 10);
    network.raise();
    run(network, 60);
    const view = network.view();
    expect(view.totals.lost).toBe(0);
    expect(view.totals.twice).toBeGreaterThan(0);
    // No more than a commit interval's reading and a handful in hand, per roost it held.
    expect(view.totals.twice).toBeLessThan((NETWORK.readRate * NETWORK.commitEvery + NETWORK.hands) * 2);
    // Every raven sent has been archived, bar the few still on their way.
    const first = [...network.arrivals.values()].reduce((sum, order) => sum + order.length, 0);
    expect(view.totals.sent - first).toBeLessThan(120);
  });

  it('falls behind in war without losing anything until a roost is full, then loses the oldest', () => {
    const network = createNetwork(3);
    run(network, 5);
    network.setWar(true);
    run(network, 10);
    let view = network.view();
    expect(view.lag).toBeGreaterThan(400);
    expect(view.totals.lost).toBe(0);
    run(network, 60);
    view = network.view();
    expect(view.totals.lost).toBeGreaterThan(0);
    expect(Math.max(...view.roosts.map((roost) => roost.lag))).toBeLessThanOrEqual(NETWORK.retention);
  });

  it('holds back when the archive slows: hands fill, reading stops, and the backlog stays in the roosts', () => {
    const network = createNetwork(3);
    run(network, 5);
    network.setSnow(true);
    run(network, 12);
    const view = network.view();
    expect(view.rookeries.some((rookery) => rookery.paused)).toBe(true);
    expect(Math.max(...view.rookeries.map((rookery) => rookery.held))).toBeLessThanOrEqual(NETWORK.hands);
    expect(view.lag).toBeGreaterThan(200);
    network.setSnow(false);
    run(network, 90);
    expect(network.view().lag).toBeLessThan(200);
  });

  it('recovers from a war once more rookeries are raised', () => {
    const network = createNetwork(4);
    network.setWar(true);
    run(network, 6);
    network.setWar(false);
    network.raise();
    network.raise();
    run(network, 45);
    expect(network.view().lag).toBeLessThan(150);
  });

  it('is the same network every time for the same seed', () => {
    const a = createNetwork(12);
    const b = createNetwork(12);
    a.burn();
    b.burn();
    run(a, 15);
    run(b, 15);
    expect(a.view()).toEqual(b.view());
  });
});
