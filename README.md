# Deepbore

Drill a ship from the surface to the centre of the Earth, 6,371 km down, in the browser: through sediments and
granite, across the Moho into the green mantle, through the transition zone and the lower mantle, past D″, through
the molten iron of the outer core and into the solid inner core. No AI, no photographs, nothing learned.

**Where it is now.** The ten layers, the ship, the drill and heat-shield controls, the energy store and the health
bar, hard bands and hot pockets, the survey of what's ahead, the cross-section and the bore view all work, and a
careful pilot can reach the centre. The physics underneath are placeholders (`src/sim.js`, `src/earth.js`), so
the dig can be played while the real versions are built:

- **Drilling:** speed is the drill power above what the rock needs, times a fixed rate. What the rock needs is its
  strength at the surface divided by 600 MPa, whatever the depth. Too much power does damage at a fixed rate. There
  is no rock mechanics: no confining pressure, no softening with heat, and the bit never wears.
- **Heat:** the shield holds back 6,000 °C per unit of power and 4% of the rest leaks into the cabin, which follows
  with a lag. Nothing is conducted, and the energy the shield uses has no link to the heat it moves.
- **Gravity and pressure:** gravity is 9.81 m/s² all the way down. That keeps pressure within 3% of the reference
  down to the core-mantle boundary, but puts it at 532 GPa at the centre, where the reference is 364 GPa: in
  reality gravity falls to zero there.
- **The hull:** pressure does it no harm.
- **The outer core:** the ship sinks through molten iron as if it were soft rock. Iron at that depth is far denser
  than the ship, so in reality it would float.
- **The layers:** density and temperature are straight lines within each layer, rounded from published figures.

**Where it's going.** The core will be a descent engine where every part is checked against a known answer:

- **The Earth:** density from the reference model (PREM), gravity at every depth from g(r) = G·M(r)/r² by
  integrating that density, and pressure from integrating ρ·g downwards. Checks: the Earth's mass (5.972 × 10²⁴ kg)
  within 0.5%; gravity at the core-mantle boundary (10.68 m/s²) within 1%; pressure at the core-mantle boundary
  (135.8 GPa), the inner-core boundary (328.9 GPa) and the centre (363.9 GPa) within 1%.
- **Cutting rock:** the energy to remove a cubic metre of rock from Teale's specific-energy equation, with rock
  strength rising under confining pressure (Mohr–Coulomb) and falling as it heats, and a bit that wears. Check:
  energy per cubic metre within 1% of Teale's equation for set test cases.
- **Heat:** conduction through the hull's layered shield (Fourier's law, solved in time), checked against the exact
  error-function solution within 1%; and cooling that can never do better than the Carnot limit,
  W ≥ Q·(T_hot / T_cold − 1), so keeping the cabin cool at 5,400 °C costs what thermodynamics says it must.
- **The hull:** hoop stress σ = P·r / t from the pressure outside, against the hull's yield strength.
- **The outer core:** buoyancy and drag in molten iron, so the ship has to be driven down rather than sink.
- **An energy ledger:** every joule taken from the store is spent on cutting, cooling or moving, to within 10⁻⁹.
- **Deterministic:** a dig replays exactly from its seed and the controls used.

**Scale.** 6,371 km in ten layers, 33 hard bands and hot pockets per dig, one step per game second, and a
full dig of about 16 game hours: about 16 minutes at the default time warp of ×60.

## Run it

```bash
python3 -m http.server 8811
```

Open <http://localhost:8811/web/> and press **Start drilling**. Add `?seed=5` for a different set of pockets, or
`?jump=3000` to start with a careful pilot already 3,000 km down.

| | |
|---|---|
| drill power | ↑ ↓ or W S, or the slider |
| heat shield | → ← or D A, or the slider |
| pause | Space |
| time warp | [ ] |
| restart | R |
| help | H |

It needs no graphics card: everything is drawn on a plain 2D canvas, and runs at 60 frames a second in Chrome with
the graphics card turned off.

Tests need Node 22, and nothing else:

```bash
npm test
```

## What's here

1. **The Earth** (`src/earth.js`): the ten layers with their depths, rocks, density and temperature at top and
   bottom, strength and a fact about each; the placeholder pressure; and the reference figures the engine will be
   checked against.
2. **The dig** (`src/sim.js`): the ship, the placeholder rules above, hard bands and hot pockets placed from the
   seed, the survey, the log, and replays.
3. **A careful pilot** (`src/autopilot.js`): drills a little above what the rock needs and shields just enough.
   The tests use it to prove the dig can be won, and `?jump=` uses it on the page.
4. **The page** (`web/`): the bore view, with each layer's rock drawn from noise in its own colours, glowing as it
   gets hotter, a sweep when you cross into a new layer, the shaft behind you, debris from the bit, the shield and
   heat on the hull; a strip showing the next 40 km; the cross-section of the Earth with your position; and the
   readouts, bars, controls, survey and log.
5. **Tests** (`test/`): the layers run end to end with the reference boundaries; density, temperature and pressure
   rise with depth; drilling, stalling, overdriving, heat, running dry, winning with the careful pilot, and exact
   replays.

## Not done yet

- Everything in "Where it's going".
- Sound, and a view from inside the cabin.
- Choosing a dig site: oceanic crust is thinner and younger than the continental crust used here.

## Licence

MIT. See `LICENSE`, and `CREDITS.md` for where the figures come from.
