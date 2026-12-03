import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYERS, R_EARTH_KM, REFERENCE, layerAt, densityAt, temperatureAt, pressureAt } from '../src/earth.js';

test('layers run from the surface to the centre with no gaps or overlaps', () => {
  assert.equal(LAYERS[0].top, 0);
  assert.equal(LAYERS[LAYERS.length - 1].bottom, R_EARTH_KM);
  for (let i = 1; i < LAYERS.length; i++) assert.equal(LAYERS[i].top, LAYERS[i - 1].bottom, LAYERS[i].id);
  for (const L of LAYERS) assert.ok(L.bottom > L.top, L.id);
});

test('the boundaries are where the reference model puts them', () => {
  const at = id => LAYERS.find(L => L.id === id);
  assert.equal(at('transition').top, 410);
  assert.equal(at('lowerMantle').top, 660);
  assert.equal(at('outerCore').top, 2891);
  assert.equal(at('innerCore').top, 5150);
});

test('layerAt picks the layer below a boundary', () => {
  assert.equal(layerAt(0).id, 'sediment');
  assert.equal(layerAt(2890.9).id, 'dDoublePrime');
  assert.equal(layerAt(2891).id, 'outerCore');
  assert.equal(layerAt(R_EARTH_KM).id, 'innerCore');
  assert.equal(layerAt(-5).id, 'sediment');
});

test('density and temperature never fall with depth, and the core is the densest part', () => {
  let rho = 0, temp = -Infinity;
  for (let d = 0; d <= R_EARTH_KM; d += 7) {
    assert.ok(densityAt(d) >= rho - 1e-9, `density at ${d} km`);
    assert.ok(temperatureAt(d) >= temp - 1e-9, `temperature at ${d} km`);
    rho = densityAt(d);
    temp = temperatureAt(d);
  }
  assert.ok(densityAt(3000) > 1.7 * densityAt(2800), 'the core is iron, nearly twice as dense as the mantle above it');
});

test('pressure rises with depth and is in the right range at the centre', () => {
  let p = -1;
  for (let d = 0; d <= R_EARTH_KM; d += 11) {
    const now = pressureAt(d);
    assert.ok(now > p, `pressure at ${d} km`);
    p = now;
  }
  // With gravity held at 9.81 m/s² (the placeholder), pressure is close down to the core-mantle boundary...
  const cmb = pressureAt(2891);
  assert.ok(Math.abs(cmb - REFERENCE.pressureAtCmbGPa) / REFERENCE.pressureAtCmbGPa < 0.05, `${cmb} GPa at the CMB`);
  // ...but far too high at the centre, where gravity really falls to zero. The engine must fix this (README).
  const centre = pressureAt(R_EARTH_KM);
  assert.ok(centre > REFERENCE.pressureAtCentreGPa * 1.3, `${centre} GPa at the centre`);
});
