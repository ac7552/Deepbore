// A careful pilot: drills a little above what the rock needs and shields just enough. Used by the tests and by
// ?jump=<km> on the page, to get somewhere deep quickly.

import { conditionsAt, setControls, stepSim, start } from './sim.js';

export function pilot(sim) {
  const here = conditionsAt(sim, sim.depth);
  const ahead = conditionsAt(sim, sim.depth + 0.5);
  const need = here.need;
  const temp = Math.max(here.temp, ahead.temp);
  setControls(sim, Math.min(1, need + 0.3), Math.min(1, Math.max(0, (temp - 22 - 300) / 6000)));
}

export function flyTo(sim, depthKm, maxSteps = 200000) {
  start(sim);
  for (let i = 0; i < maxSteps && sim.status === 'running' && sim.depth < depthKm; i++) {
    pilot(sim);
    stepSim(sim);
  }
  return sim;
}
