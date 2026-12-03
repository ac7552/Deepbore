// The Deepbore and its descent. Placeholder rules (see README, "Where it is now"): the drill cuts at a speed set by
// how far its power is above what the rock needs, the shield holds back a fixed number of degrees per unit of power,
// and the cabin warms towards whatever gets through. The real engine replaces each rule with physics.

import { LAYERS, R_EARTH_KM, layerIndexAt, temperatureAt, pressureAt, densityAt } from './earth.js';
import { rng, hashNumbers } from './random.js';

export const SHIP = {
  name: 'Deepbore',
  lengthM: 24,
  diameterM: 6,
  energyMaxGJ: 6000,
  drillMaxGJh: 240,       // energy per hour at full drill
  shieldMaxGJh: 200,      // energy per hour at full shield
  baseGJh: 10,            // life support, pumps and lights
  cabinComfortC: 22,
  cabinLimitC: 45,        // above this the crew and hull take damage
  hullRatingGPa: Infinity, // placeholder: pressure does no harm yet
};

export const RULES = {
  cutSpeedKmh: 1400,      // speed per unit of drill power above what the rock needs
  needPerMPa: 1 / 600,    // drill power the rock needs per MPa of strength
  overdriveMargin: 0.35,  // more drill than need + this shakes the bit and hull
  overdriveDamagePerH: 120,
  shieldHoldsC: 6000,     // degrees the shield holds back at full power
  leak: 0.04,             // share of the unheld heat that reaches the cabin
  drillHeatC: 8,          // cabin warming from the drill at full power
  cabinLagH: 0.25,        // how quickly the cabin follows its target
  heatDamagePerCH: 2,     // health per hour per degree over the limit
  dtS: 1,                 // one game second per step
};

const MAX_HEALTH = 100;

function makePockets(seed) {
  const r = rng(seed ^ 0x9e3779b9);
  const pockets = [];
  for (const L of LAYERS) {
    const thick = L.bottom - L.top;
    const n = Math.max(1, Math.min(8, Math.round(thick / 150)));
    for (let k = 0; k < n; k++) {
      const hot = L.state === 'liquid' || r() < 0.45;
      const size = hot ? 1 + r() * 5 : 0.5 + r() * 3.5;
      const top = L.top + r() * Math.max(0.1, thick - size);
      pockets.push({
        kind: hot ? 'hot' : 'hard',
        top, bottom: Math.min(L.bottom, top + size),
        amount: hot ? 300 + Math.round(r() * 500) : 1.15 + r() * 0.25, // +°C, or strength ×
        layer: L.id,
      });
    }
  }
  pockets.sort((a, b) => a.top - b.top);
  return pockets;
}

export function createSim(seed = 1) {
  return {
    seed, step: 0, t: 0, status: 'ready', lostReason: null,
    depth: 0, speed: 0, health: MAX_HEALTH, energy: SHIP.energyMaxGJ, cabin: SHIP.cabinComfortC,
    drill: 0, shield: 0, layerIndex: 0,
    pockets: makePockets(seed),
    inputs: [],
    events: [],
    stats: { energyUsed: 0, maxCabin: SHIP.cabinComfortC, stalledS: 0, overdriveS: 0, damage: 0 },
    warned: {},
  };
}

export function start(sim) {
  if (sim.status === 'ready') {
    sim.status = 'running';
    log(sim, 'start', `Bit down at the surface. ${R_EARTH_KM.toLocaleString('en')} km to the centre.`);
  }
}

export function setControls(sim, drill, shield) {
  const d = Math.round(Math.min(Math.max(drill, 0), 1) * 100) / 100;
  const s = Math.round(Math.min(Math.max(shield, 0), 1) * 100) / 100;
  if (d === sim.drill && s === sim.shield) return;
  sim.drill = d;
  sim.shield = s;
  sim.inputs.push({ step: sim.step, drill: d, shield: s });
}

function log(sim, kind, text) {
  sim.events.push({ t: sim.t, kind, text });
  if (sim.events.length > 200) sim.events.shift();
}

function warnOnce(sim, key, text, everyS = 600) {
  const last = sim.warned[key];
  if (last === undefined || sim.t - last >= everyS) {
    sim.warned[key] = sim.t;
    log(sim, 'warn', text);
  }
}

export function pocketsAt(sim, depthKm) {
  return sim.pockets.filter(p => depthKm >= p.top && depthKm < p.bottom);
}

// What the rock and heat are at a depth, including pockets.
export function conditionsAt(sim, depthKm) {
  const L = LAYERS[layerIndexAt(depthKm)];
  let strength = L.strength;
  let temp = temperatureAt(depthKm);
  for (const p of pocketsAt(sim, depthKm)) {
    if (p.kind === 'hard') strength *= p.amount;
    else temp += p.amount;
  }
  return {
    layer: L, strength, temp,
    pressure: pressureAt(depthKm),
    density: densityAt(depthKm),
    need: L.state === 'liquid' ? 0 : Math.min(0.92, strength * RULES.needPerMPa),
  };
}

export function bitLoad(sim) {
  const c = conditionsAt(sim, sim.depth);
  if (c.layer.state === 'liquid') return { need: 0, band: 'free', ...c };
  if (sim.drill < c.need + 0.005) return { band: 'stalled', ...c };
  if (sim.drill > c.need + RULES.overdriveMargin) return { band: 'overdriving', ...c };
  return { band: 'cutting', ...c };
}

export function stepSim(sim) {
  if (sim.status !== 'running') return;
  const dt = RULES.dtS;
  const h = dt / 3600;
  const c = bitLoad(sim);

  // Drill
  let speed = 0;
  if (c.band === 'free') speed = sim.drill * RULES.cutSpeedKmh;
  else if (c.band !== 'stalled') speed = (sim.drill - c.need) * RULES.cutSpeedKmh;
  if (c.band === 'stalled' && sim.drill > 0) sim.stats.stalledS += dt;
  if (c.band === 'stalled') warnOnce(sim, 'stall', `Drill stalled: ${c.layer.rock} needs more power.`, 300);
  let damage = 0;
  if (c.band === 'overdriving') {
    const excess = sim.drill - c.need - RULES.overdriveMargin;
    damage += excess * RULES.overdriveDamagePerH * h;
    sim.stats.overdriveS += dt;
    warnOnce(sim, 'over', 'Overdriving the bit: the hull is shaking.', 300);
  }

  // Heat
  const unheld = Math.max(0, c.temp - SHIP.cabinComfortC - sim.shield * RULES.shieldHoldsC);
  const target = SHIP.cabinComfortC + unheld * RULES.leak + sim.drill * RULES.drillHeatC;
  sim.cabin += (target - sim.cabin) * Math.min(1, h / RULES.cabinLagH);
  sim.stats.maxCabin = Math.max(sim.stats.maxCabin, sim.cabin);
  if (sim.cabin > SHIP.cabinLimitC) {
    damage += (sim.cabin - SHIP.cabinLimitC) * RULES.heatDamagePerCH * h;
    warnOnce(sim, 'heat', `Cabin at ${Math.round(sim.cabin)} °C: raise the shield.`, 300);
  }

  // Energy
  const use = (sim.drill * SHIP.drillMaxGJh + sim.shield * SHIP.shieldMaxGJh + SHIP.baseGJh) * h;
  sim.energy = Math.max(0, sim.energy - use);
  sim.stats.energyUsed += use;

  sim.health = Math.max(0, sim.health - damage);
  sim.stats.damage += damage;
  sim.speed = speed;
  sim.depth = Math.min(R_EARTH_KM, sim.depth + speed * h);
  sim.t += dt;
  sim.step++;

  const li = layerIndexAt(sim.depth);
  if (li !== sim.layerIndex) {
    sim.layerIndex = li;
    const L = LAYERS[li];
    log(sim, 'layer', `${L.name} at ${Math.round(L.top).toLocaleString('en')} km: ${L.rock}.`);
  }
  for (const p of sim.pockets) {
    if (!p.entered && sim.depth >= p.top && sim.depth < p.bottom) {
      p.entered = true;
      log(sim, 'pocket', p.kind === 'hard' ? 'Hard band: the rock is stronger here.' : `Hot pocket: +${p.amount} °C outside.`);
    }
  }

  if (sim.depth >= R_EARTH_KM) {
    sim.status = 'won';
    log(sim, 'won', 'You reached the centre of the Earth.');
  } else if (sim.health <= 0) {
    sim.status = 'lost';
    sim.lostReason = sim.stats.maxCabin > SHIP.cabinLimitC + 20 ? 'heat' : 'damage';
    log(sim, 'lost', sim.lostReason === 'heat' ? 'The heat got through the hull.' : 'The hull shook itself apart.');
  } else if (sim.energy <= 0) {
    sim.status = 'lost';
    sim.lostReason = 'energy';
    log(sim, 'lost', 'Out of energy, stranded in the rock.');
  }
}

// What lies ahead: the next layer boundary and pockets within range.
export function survey(sim, rangeKm = 40) {
  const L = LAYERS[sim.layerIndex];
  const next = LAYERS[sim.layerIndex + 1] || null;
  return {
    next, toNext: next ? L.bottom - sim.depth : R_EARTH_KM - sim.depth,
    pockets: sim.pockets.filter(p => p.bottom > sim.depth && p.top < sim.depth + rangeKm),
  };
}

export function stateHash(sim) {
  return hashNumbers([sim.step, sim.depth, sim.speed, sim.health, sim.energy, sim.cabin, sim.drill, sim.shield]);
}

// Replays a run from its seed and recorded control changes.
export function replay(seed, inputs, steps) {
  const sim = createSim(seed);
  start(sim);
  let k = 0;
  for (let i = 0; i < steps && sim.status === 'running'; i++) {
    while (k < inputs.length && inputs[k].step === sim.step) {
      setControls(sim, inputs[k].drill, inputs[k].shield);
      k++;
    }
    stepSim(sim);
  }
  return sim;
}
