import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, start, setControls, stepSim, bitLoad, replay, stateHash, SHIP } from '../src/sim.js';
import { flyTo } from '../src/autopilot.js';
import { R_EARTH_KM } from '../src/earth.js';

function run(sim, steps) {
  for (let i = 0; i < steps && sim.status === 'running'; i++) stepSim(sim);
  return sim;
}

test('a new dig starts at the surface with a full store and full health', () => {
  const sim = createSim(1);
  assert.equal(sim.depth, 0);
  assert.equal(sim.health, 100);
  assert.equal(sim.energy, SHIP.energyMaxGJ);
  assert.equal(sim.status, 'ready');
});

test('nothing moves until the dig starts', () => {
  const sim = createSim(1);
  setControls(sim, 1, 0);
  run(sim, 100);
  assert.equal(sim.depth, 0);
  assert.equal(sim.t, 0);
});

test('too little drill stalls, enough drill cuts down', () => {
  const sim = createSim(1);
  start(sim);
  setControls(sim, 0.02, 0);
  run(sim, 600);
  assert.equal(sim.depth, 0);
  assert.equal(bitLoad(sim).band, 'stalled');
  setControls(sim, 0.3, 0);
  run(sim, 600);
  assert.ok(sim.depth > 0);
});

test('drilling and shielding spend energy', () => {
  const sim = createSim(1);
  start(sim);
  setControls(sim, 0.3, 0.5);
  run(sim, 3600);
  const expected = (0.3 * SHIP.drillMaxGJh + 0.5 * SHIP.shieldMaxGJh + SHIP.baseGJh) * 1;
  assert.ok(Math.abs(SHIP.energyMaxGJ - sim.energy - expected) < 1e-6);
  assert.ok(Math.abs(sim.stats.energyUsed - expected) < 1e-6);
});

test('overdriving the bit costs health', () => {
  const sim = createSim(1);
  start(sim);
  setControls(sim, 1, 0);
  run(sim, 120);
  assert.equal(bitLoad(sim).band, 'overdriving');
  assert.ok(sim.health < 100);
});

test('with no shield the heat gets in and ends the dig', () => {
  const sim = createSim(2);
  flyTo(sim, 600);
  setControls(sim, 0.9, 0);
  run(sim, 40 * 3600);
  assert.equal(sim.status, 'lost');
  assert.ok(sim.stats.maxCabin > SHIP.cabinLimitC);
});

test('running out of energy strands the ship', () => {
  const sim = createSim(3);
  start(sim);
  setControls(sim, 0.02, 1); // stalled, full shield
  run(sim, 100 * 3600);
  assert.equal(sim.status, 'lost');
  assert.equal(sim.lostReason, 'energy');
  assert.equal(sim.energy, 0);
});

test('a careful pilot reaches the centre', () => {
  for (const seed of [1, 2, 3, 4]) {
    const sim = flyTo(createSim(seed), R_EARTH_KM + 1);
    assert.equal(sim.status, 'won', `seed ${seed}: ${sim.lostReason}`);
    assert.equal(sim.depth, R_EARTH_KM);
    assert.ok(sim.energy > 0 && sim.health > 50);
  }
});

test('the same seed and controls replay exactly', () => {
  const a = createSim(7);
  start(a);
  const plan = [[0, 0.4, 0], [900, 0.5, 0.1], [4000, 0.7, 0.2], [9000, 0.6, 0.3]];
  for (let i = 0; i < 12000; i++) {
    for (const [s, d, sh] of plan) if (s === a.step) setControls(a, d, sh);
    stepSim(a);
  }
  const b = replay(7, a.inputs, 12000);
  assert.equal(stateHash(b), stateHash(a));
  assert.equal(b.depth, a.depth);
});

test('different seeds give different pockets', () => {
  const a = createSim(1), b = createSim(2);
  assert.notDeepEqual(a.pockets.map(p => p.top), b.pockets.map(p => p.top));
});
