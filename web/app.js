import { LAYERS, R_EARTH_KM } from '../src/earth.js';
import { createSim, start, setControls, stepSim, bitLoad, survey, SHIP, RULES } from '../src/sim.js';
import { createRenderer } from './render.js';
import { flyTo } from '../src/autopilot.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const WARPS = [15, 30, 60, 120, 240];
const MAX_STEPS_PER_FRAME = 1200;

const view = $('view');
const earth = $('earth');
let sim = createSim(seed);
let renderer = createRenderer(view, earth, seed);
let warpIndex = 2;
let paused = false;
let carry = 0;
let last = performance.now();
let lastLog = -1;
let cardTimer = 0;
let frames = 0, fpsT = 0, fps = 0;

function fmt(n, d = 0) {
  return n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function resize() {
  const r = view.parentElement.getBoundingClientRect();
  view.width = Math.max(320, Math.round(r.width));
  view.height = Math.max(320, Math.round(r.height));
}
addEventListener('resize', resize);
resize();

// Legend beside the cross-section.
const legend = $('legend');
legend.innerHTML = LAYERS.map((L, i) =>
  `<li data-i="${i}"><i style="background:${L.colour}"></i><span>${L.name}</span><small>${fmt(L.top)}–${fmt(L.bottom)}</small></li>`
).join('');

// Controls
const drillIn = $('drill'), shieldIn = $('shield');
function applySliders() {
  setControls(sim, drillIn.value / 100, shieldIn.value / 100);
}
drillIn.addEventListener('input', applySliders);
shieldIn.addEventListener('input', applySliders);
function nudge(which, by) {
  const el = which === 'drill' ? drillIn : shieldIn;
  el.value = Math.min(100, Math.max(0, Number(el.value) + by));
  applySliders();
}

function showCard(html) {
  $('card').innerHTML = `<div class="card">${html}</div>`;
  $('card').hidden = false;
  const b = $('card').querySelector('button');
  if (b) b.addEventListener('click', b.dataset.act === 'restart' ? restart : begin);
}

function begin() {
  $('card').hidden = true;
  if (sim.status === 'ready') {
    start(sim);
    if (Number(drillIn.value) === 0) { drillIn.value = 30; applySliders(); }
    showLayerCard(0);
  }
  paused = false;
}

function restart() {
  sim = createSim(seed);
  drillIn.value = 0;
  shieldIn.value = 0;
  lastLog = -1;
  renderer = createRenderer(view, earth, seed);
  $('card').hidden = true;
  begin();
}

$('go').addEventListener('click', begin);

addEventListener('keydown', e => {
  const k = e.key;
  if (!$('card').hidden) {
    if (k === 'Enter' || k === ' ') { e.preventDefault(); (sim.status === 'won' || sim.status === 'lost') ? restart() : begin(); }
    return;
  }
  if (k === 'ArrowUp' || k === 'w' || k === 'W') { nudge('drill', 5); e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { nudge('drill', -5); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { nudge('shield', 5); e.preventDefault(); }
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { nudge('shield', -5); e.preventDefault(); }
  else if (k === ' ') { paused = !paused; e.preventDefault(); }
  else if (k === '[') warpIndex = Math.max(0, warpIndex - 1);
  else if (k === ']') warpIndex = Math.min(WARPS.length - 1, warpIndex + 1);
  else if (k === 'r' || k === 'R') restart();
  else if (k === 'h' || k === 'H') { paused = true; showHelp(); }
});

function showHelp() {
  showCard(`
    <h1>How to dig</h1>
    <ul>
      <li><b>↑ ↓</b> (or W S): drill power. Watch the chip beside it: <i>stalled</i> means more power, <i>overdriving</i> means less.</li>
      <li><b>→ ←</b> (or D A): heat shield. Keep the cabin bar left of the white line (${SHIP.cabinLimitC} °C).</li>
      <li><b>Space</b> pause, <b>[ ]</b> time warp, <b>R</b> restart.</li>
      <li>The strip on the right of the view shows the next 40 km: grey bands are hard rock, orange ones are hot.</li>
    </ul>
    <button type="button">Back to the dig</button>`);
}

function showLayerCard(i) {
  const L = LAYERS[i];
  const el = $('layer-card');
  el.innerHTML = `<h4>${L.name}</h4>
    <div class="meta">${fmt(L.top)}–${fmt(L.bottom)} km · ${L.rock} · ${fmt(L.temp[0])}–${fmt(L.temp[1])} °C</div>
    <p>${L.fact}</p>`;
  el.hidden = false;
  el.style.opacity = 1;
  cardTimer = 7;
}

function endCard() {
  const won = sim.status === 'won';
  const s = sim.stats;
  showCard(`
    <h1>${won ? 'The centre of the Earth' : 'Dig over'}</h1>
    <p>${won ? 'You drilled 6,371 km to the centre.' : sim.events[sim.events.length - 1].text}</p>
    <div class="stats">
      <span>Depth reached</span><b>${fmt(sim.depth)} km</b>
      <span>Time</span><b>${Math.floor(sim.t / 3600)} h ${String(Math.floor(sim.t / 60) % 60).padStart(2, '0')} m</b>
      <span>Energy left</span><b>${fmt(sim.energy / SHIP.energyMaxGJ * 100)}%</b>
      <span>Health left</span><b>${fmt(sim.health)}%</b>
      <span>Hottest cabin</span><b>${fmt(s.maxCabin)} °C</b>
    </div>
    <button type="button" data-act="restart">Dig again</button>`);
}

function setBar(id, frac, text, colour) {
  const el = $(id);
  el.querySelector('.fill').style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  if (colour) el.querySelector('.fill').style.background = colour;
  el.querySelector('.val').textContent = text;
}

function updateHud() {
  const load = bitLoad(sim);
  const L = LAYERS[sim.layerIndex];
  $('depth').textContent = `${fmt(sim.depth, sim.depth < 100 ? 1 : 0)} km`;
  $('where').textContent = `${L.name} · ${L.rock}`;
  $('r-temp').textContent = `${fmt(load.temp)} °C`;
  $('r-pressure').textContent = `${fmt(load.pressure, load.pressure < 10 ? 2 : 0)} GPa`;
  $('r-strength').textContent = L.state === 'liquid' ? 'liquid' : `${fmt(load.strength)} MPa`;
  $('r-speed').textContent = `${fmt(sim.speed)} km/h`;
  $('r-time').textContent = `${Math.floor(sim.t / 3600)} h ${String(Math.floor(sim.t / 60) % 60).padStart(2, '0')} m`;
  $('r-warp').textContent = paused ? 'paused' : `×${WARPS[warpIndex]}`;

  const hp = sim.health / 100;
  setBar('b-health', hp, `${fmt(sim.health)}%`, hp > 0.5 ? 'var(--good)' : hp > 0.25 ? 'var(--warn)' : 'var(--bad)');
  setBar('b-energy', sim.energy / SHIP.energyMaxGJ, `${fmt(sim.energy / SHIP.energyMaxGJ * 100)}%`);
  const cabMax = 80;
  setBar('b-cabin', sim.cabin / cabMax, `${fmt(sim.cabin)} °C`,
    sim.cabin > SHIP.cabinLimitC ? 'var(--bad)' : sim.cabin > SHIP.cabinLimitC - 6 ? 'var(--warn)' : 'var(--cold)');
  $('b-cabin').querySelector('.limit').style.left = `${SHIP.cabinLimitC / cabMax * 100}%`;

  $('drill-val').textContent = `${Math.round(sim.drill * 100)}%`;
  $('shield-val').textContent = `${Math.round(sim.shield * 100)}%`;
  const chip = $('bit');
  const band = sim.status === 'running' ? load.band : 'idle';
  chip.className = `chip ${band}`;
  chip.textContent = { idle: 'Idle', stalled: 'Stalled', cutting: 'Cutting', overdriving: 'Overdriving', free: 'Liquid' }[band];

  const sv = survey(sim);
  const items = [];
  if (sv.next) items.push(`<li>${sv.next.name} in ${fmt(sv.toNext, sv.toNext < 10 ? 1 : 0)} km</li>`);
  else items.push(`<li>The centre in ${fmt(sv.toNext, 1)} km</li>`);
  for (const p of sv.pockets.slice(0, 4)) {
    const d = Math.max(0, p.top - sim.depth);
    items.push(`<li>${p.kind === 'hot' ? `Hot pocket, +${p.amount} °C` : 'Hard band'} ${d <= 0 ? 'here' : `in ${fmt(d, 1)} km`}</li>`);
  }
  $('survey').innerHTML = items.join('');

  if (sim.events.length && sim.events[sim.events.length - 1] !== lastLog) {
    lastLog = sim.events[sim.events.length - 1];
    $('log').innerHTML = sim.events.slice(-6).reverse()
      .map(e => `<li class="${e.kind}">${Math.floor(e.t / 3600)}:${String(Math.floor(e.t / 60) % 60).padStart(2, '0')} ${e.text}</li>`).join('');
  }

  for (const li of legend.children) {
    const i = Number(li.dataset.i);
    li.className = i === sim.layerIndex ? 'here' : i < sim.layerIndex ? 'done' : '';
  }
}

let prevLayer = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (sim.status === 'running' && !paused && $('card').hidden) {
    carry += dt * WARPS[warpIndex];
    let n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(carry / RULES.dtS));
    carry -= n * RULES.dtS;
    if (n === MAX_STEPS_PER_FRAME) carry = 0;
    while (n-- > 0 && sim.status === 'running') stepSim(sim);
    if (sim.layerIndex !== prevLayer) { prevLayer = sim.layerIndex; showLayerCard(prevLayer); }
    if (sim.status === 'won' || sim.status === 'lost') endCard();
  }
  if (sim.status === 'ready') prevLayer = 0;
  if (cardTimer > 0) {
    cardTimer -= dt;
    const el = $('layer-card');
    if (cardTimer < 1) el.style.opacity = Math.max(0, cardTimer);
    if (cardTimer <= 0) el.hidden = true;
  }
  renderer.drawView(sim, now / 1000, paused ? 0 : dt);
  renderer.drawEarth(sim, now / 1000);
  updateHud();

  frames++;
  fpsT += dt;
  if (fpsT >= 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; $('fps').textContent = `${fmt(fps)} fps`; }
  requestAnimationFrame(frame);
}
// ?jump=<km> starts the dig and flies the careful pilot down to that depth first.
if (params.has('jump')) {
  flyTo(sim, Number(params.get('jump')) || 0);
  drillIn.value = Math.round(sim.drill * 100);
  shieldIn.value = Math.round(sim.shield * 100);
  prevLayer = sim.layerIndex;
  $('card').hidden = true;
  showLayerCard(sim.layerIndex);
}
requestAnimationFrame(frame);

// For checks from the browser console or a test harness.
window.deepbore = { get sim() { return sim; }, setControls: (d, s) => { drillIn.value = d * 100; shieldIn.value = s * 100; applySliders(); }, R_EARTH_KM };
