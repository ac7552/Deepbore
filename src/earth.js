// The Earth from the surface to the centre, as one column of layers under the dig site.
//
// Depths in km, densities in g/cm³ (top and bottom of each layer, linear between), temperatures in °C (top and
// bottom, linear between), strength as the rock's compressive strength at the surface in MPa (0 for liquid).
// The figures are rounded typical values for a continental site, in line with the published reference Earth
// model (PREM); see CREDITS.md. They are what the game shows today, not yet the engine's own output.

export const R_EARTH_KM = 6371;
export const G0 = 9.81; // m/s², placeholder: the same at every depth

export const LAYERS = [
  {
    id: 'sediment', name: 'Sediments', rock: 'sandstone, shale and limestone', state: 'solid',
    top: 0, bottom: 3, rho: [2.2, 2.45], temp: [15, 90], strength: 50,
    colour: '#a88a5e', grain: 'strata',
    fact: 'Layers of old seabed and riverbed, laid down over hundreds of millions of years.',
  },
  {
    id: 'upperCrust', name: 'Upper crust', rock: 'granite', state: 'solid',
    top: 3, bottom: 20, rho: [2.65, 2.75], temp: [90, 420], strength: 200,
    colour: '#b9978f', grain: 'crystal',
    fact: 'The continents float on this pale, quartz-rich rock. It warms about 20 °C for every kilometre.',
  },
  {
    id: 'lowerCrust', name: 'Lower crust', rock: 'gabbro and granulite', state: 'solid',
    top: 20, bottom: 35, rho: [2.9, 3.0], temp: [420, 600], strength: 260,
    colour: '#5f5a57', grain: 'crystal',
    fact: 'Dark, dense rock squeezed and baked deep under the continent.',
  },
  {
    id: 'lithMantle', name: 'Lithospheric mantle', rock: 'peridotite (olivine)', state: 'solid',
    top: 35, bottom: 100, rho: [3.35, 3.38], temp: [600, 1300], strength: 220,
    colour: '#4f6b45', grain: 'crystal',
    fact: 'Below the Moho the rock turns green: olivine. This cold, rigid slab carries the continent.',
  },
  {
    id: 'asthenosphere', name: 'Asthenosphere', rock: 'soft, hot peridotite', state: 'solid',
    top: 100, bottom: 410, rho: [3.38, 3.54], temp: [1300, 1450], strength: 120,
    colour: '#6b5a3c', grain: 'swirl',
    fact: 'Close to melting, this rock creeps a few centimetres a year, and the plates slide on it.',
  },
  {
    id: 'transition', name: 'Transition zone', rock: 'wadsleyite and ringwoodite', state: 'solid',
    top: 410, bottom: 660, rho: [3.72, 3.99], temp: [1450, 1600], strength: 300,
    colour: '#3f5f6a', grain: 'crystal',
    fact: 'The pressure packs olivine into denser crystals. Ringwoodite can hold water in its structure.',
  },
  {
    id: 'lowerMantle', name: 'Lower mantle', rock: 'bridgmanite and ferropericlase', state: 'solid',
    top: 660, bottom: 2700, rho: [4.38, 5.49], temp: [1600, 2500], strength: 400,
    colour: '#6a3f35', grain: 'swirl',
    fact: 'The largest layer of the Earth. Its main mineral, bridgmanite, is the most common one on the planet.',
  },
  {
    id: 'dDoublePrime', name: 'D″ layer', rock: 'post-perovskite', state: 'solid',
    top: 2700, bottom: 2891, rho: [5.49, 5.57], temp: [2500, 3700], strength: 350,
    colour: '#7a2e22', grain: 'swirl',
    fact: 'The bottom of the mantle, heated from below by the core. Temperature jumps by over 1,000 °C here.',
  },
  {
    id: 'outerCore', name: 'Outer core', rock: 'liquid iron and nickel', state: 'liquid',
    top: 2891, bottom: 5150, rho: [9.9, 12.17], temp: [3700, 5000], strength: 0,
    colour: '#d0641e', grain: 'flow',
    fact: 'A sea of molten iron. Its currents make the Earth\'s magnetic field.',
  },
  {
    id: 'innerCore', name: 'Inner core', rock: 'solid iron and nickel', state: 'solid',
    top: 5150, bottom: 6371, rho: [12.76, 13.09], temp: [5000, 5400], strength: 450,
    colour: '#f0c37a', grain: 'metal',
    fact: 'As hot as the surface of the Sun, but the pressure keeps the iron solid.',
  },
];

// Published reference figures (PREM, rounded) that the engine will be checked against. Not used by the game yet.
export const REFERENCE = {
  massKg: 5.972e24,
  gravityAtCmb: 10.68,          // m/s², at the core-mantle boundary (2,891 km)
  pressureAtCmbGPa: 135.8,
  pressureAtIcbGPa: 328.9,      // inner-core boundary (5,150 km)
  pressureAtCentreGPa: 363.9,
};

export function layerIndexAt(depthKm) {
  const d = Math.min(Math.max(depthKm, 0), R_EARTH_KM);
  for (let i = 0; i < LAYERS.length; i++) {
    if (d < LAYERS[i].bottom) return i;
  }
  return LAYERS.length - 1;
}

export function layerAt(depthKm) {
  return LAYERS[layerIndexAt(depthKm)];
}

function within(layer, depthKm) {
  const d = Math.min(Math.max(depthKm, layer.top), layer.bottom);
  return (d - layer.top) / (layer.bottom - layer.top);
}

export function densityAt(depthKm) {
  const L = layerAt(depthKm);
  const f = within(L, depthKm);
  return L.rho[0] + (L.rho[1] - L.rho[0]) * f;
}

export function temperatureAt(depthKm) {
  const L = layerAt(depthKm);
  const f = within(L, depthKm);
  return L.temp[0] + (L.temp[1] - L.temp[0]) * f;
}

// Placeholder: the weight of the rock above with gravity held at 9.81 m/s² all the way down.
// The real engine integrates density with gravity that changes with depth (see README).
const PRESSURE_AT_TOP = (() => {
  const out = [0];
  for (let i = 0; i < LAYERS.length; i++) {
    const L = LAYERS[i];
    const meanRho = (L.rho[0] + L.rho[1]) / 2;
    out.push(out[i] + meanRho * 1000 * G0 * (L.bottom - L.top) * 1000);
  }
  return out;
})();

export function pressureAt(depthKm) {
  const i = layerIndexAt(depthKm);
  const L = LAYERS[i];
  const d = Math.min(Math.max(depthKm, L.top), L.bottom);
  const rhoHere = densityAt(d);
  const meanRho = (L.rho[0] + rhoHere) / 2;
  const pa = PRESSURE_AT_TOP[i] + meanRho * 1000 * G0 * (d - L.top) * 1000;
  return pa / 1e9; // GPa
}

export function gravityAt() {
  return G0;
}
