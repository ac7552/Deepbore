// Drawing: the bore view (rock streaming past the ship), and the cross-section of the Earth.
// Plain 2D canvas, so it runs at full speed without a graphics card.

import { LAYERS, R_EARTH_KM } from '../src/earth.js';
import { rng } from '../src/random.js';
import { SHIP, bitLoad, survey } from '../src/sim.js';

const TILE = 256;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function noise2(r, cells) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
  return (u, v) => {
    const fx = u * cells, fy = v * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    let tx = fx - x0, ty = fy - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}

function fbm(r) {
  const octs = [noise2(r, 4), noise2(r, 8), noise2(r, 16), noise2(r, 32)];
  return (u, v) => octs[0](u, v) * 0.5 + octs[1](u, v) * 0.25 + octs[2](u, v) * 0.15 + octs[3](u, v) * 0.1;
}

// One tileable rock texture per layer, made from noise in the layer's own colours.
function makeTexture(layer, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(TILE, TILE);
  const r = rng(seed);
  const n = fbm(r);
  const warp = fbm(r);
  const base = hexRgb(layer.colour);
  const pts = layer.grain === 'metal'
    ? Array.from({ length: 28 }, () => [r() * TILE, r() * TILE, 0.75 + r() * 0.5]) : null;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const u = x / TILE, v = y / TILE;
      let k = 1;
      let col = base;
      if (layer.grain === 'strata') {
        const w = warp(u, v) * 0.35;
        const band = Math.sin((v + w) * Math.PI * 2 * 9);
        k = 0.78 + band * 0.12 + (n(u, v) - 0.5) * 0.4;
      } else if (layer.grain === 'crystal') {
        k = 0.82 + (n(u, v) - 0.5) * 0.45;
      } else if (layer.grain === 'swirl') {
        const s = Math.sin((u * 2 + warp(u, v) * 3) * Math.PI * 2);
        k = 0.8 + s * 0.13 + (n(u, v) - 0.5) * 0.35;
      } else if (layer.grain === 'flow') {
        const s = Math.sin((v * 3 + warp(u, v) * 2.4) * Math.PI * 2);
        const hot = 0.55 + s * 0.3 + (n(u, v) - 0.5) * 0.5;
        col = [255, 120 + hot * 110, 30 + hot * 60];
        k = 0.55 + hot * 0.6;
      } else if (layer.grain === 'metal') {
        let best = 1e9, shade = 1;
        for (const [px, py, s] of pts) {
          for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) {
            const d = (x - px - ox) ** 2 + (y - py - oy) ** 2;
            if (d < best) { best = d; shade = s; }
          }
        }
        k = shade * (0.9 + (n(u, v) - 0.5) * 0.25);
      }
      const i = (y * TILE + x) * 4;
      img.data[i] = Math.min(255, col[0] * k);
      img.data[i + 1] = Math.min(255, col[1] * k);
      img.data[i + 2] = Math.min(255, col[2] * k);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crystals: flecks of quartz, feldspar and dark minerals.
  if (layer.grain === 'crystal' || layer.grain === 'swirl') {
    const flecks = layer.grain === 'crystal' ? 900 : 300;
    for (let i = 0; i < flecks; i++) {
      const x = r() * TILE, y = r() * TILE, s = 1 + r() * (layer.grain === 'crystal' ? 3.5 : 2);
      const t = r();
      ctx.fillStyle = t < 0.4 ? 'rgba(255,255,255,0.35)' : t < 0.7 ? 'rgba(0,0,0,0.35)' : 'rgba(255,190,160,0.25)';
      for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy - s);
        ctx.lineTo(x + ox + s, y + oy);
        ctx.lineTo(x + ox, y + oy + s * 0.8);
        ctx.lineTo(x + ox - s * 0.9, y + oy);
        ctx.fill();
      }
    }
  }
  return c;
}

// Colour of rock glowing at a temperature (°C), as an rgba string for a 'screen' overlay.
function glow(tempC, strength = 1) {
  if (tempC < 480) return null;
  const f = Math.min(1, (tempC - 480) / 3500);
  const r = 255;
  const g = Math.round(40 + 190 * Math.min(1, f * 1.3));
  const b = Math.round(10 + 160 * Math.max(0, f - 0.55) * 2);
  const a = Math.min(0.6, 0.08 + f * 0.6) * strength;
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function createRenderer(view, earth, seed) {
  const vctx = view.getContext('2d');
  const ectx = earth.getContext('2d');
  const textures = LAYERS.map((L, i) => makeTexture(L, seed * 31 + i * 7 + 3));
  const patterns = textures.map(t => vctx.createPattern(t, 'repeat'));
  let scroll = 0;
  let spin = 0;
  let shownLayer = 0;
  let trans = null;
  const bits = [];
  const motes = [];

  function fillRock(idx, y0, y1, W, t, scale) {
    if (y1 <= y0) return;
    const L = LAYERS[idx];
    const ox = L.grain === 'flow' ? t * 18 : 0;
    patterns[idx].setTransform(new DOMMatrix([scale, 0, 0, scale, ox, -scroll % (TILE * scale)]));
    vctx.fillStyle = patterns[idx];
    vctx.fillRect(0, y0, W, y1 - y0);
  }

  function drawView(sim, t, dtReal) {
    const W = view.width, H = view.height;
    const running = sim.status === 'running';
    const shipW = Math.max(56, H * 0.12);
    const bodyTop = H * 0.12;
    const bodyH = H * 0.44;
    const bitH = H * 0.14;
    const cx = W / 2;
    const tipY = bodyTop + bodyH + bitH;
    const load = bitLoad(sim);
    const scale = Math.max(1.2, H / 520);

    // Rock streams past at a speed you can see, not the real one.
    const vis = running && sim.speed > 0 ? H * (0.12 + 1.6 * Math.pow(sim.speed / 1400, 0.7)) : 0;
    scroll += vis * dtReal;
    if (running) spin += dtReal * (2 + sim.drill * 26);

    if (sim.layerIndex !== shownLayer) {
      trans = Math.abs(sim.layerIndex - shownLayer) === 1 ? { from: shownLayer, to: sim.layerIndex, t0: t } : null;
      shownLayer = sim.layerIndex;
    }

    // Shake when overdriving.
    let sx = 0, sy = 0;
    if (running && load.band === 'overdriving') {
      const a = 2 + (sim.drill - load.need) * 10;
      sx = (Math.random() - 0.5) * a;
      sy = (Math.random() - 0.5) * a;
    }
    vctx.save();
    vctx.translate(sx, sy);

    // Rock, with the boundary sweeping past when we cross into a new layer.
    if (trans && t - trans.t0 < 1.6) {
      const p = (t - trans.t0) / 1.6;
      const yb = H + 30 - (H + 60) * p;
      fillRock(trans.from, -20, yb, W, t, scale);
      fillRock(trans.to, yb, H + 20, W, t, scale);
      vctx.fillStyle = 'rgba(255,255,255,0.5)';
      vctx.fillRect(0, yb - 1, W, 2);
    } else {
      trans = null;
      fillRock(sim.layerIndex, -20, H + 20, W, t, scale);
    }

    // Pockets: hard bands look denser, hot pockets glow.
    const inHard = load.strength > LAYERS[sim.layerIndex].strength + 0.5;
    if (inHard) {
      vctx.fillStyle = 'rgba(20,18,30,0.35)';
      vctx.fillRect(0, -20, W, H + 40);
    }
    const g = glow(load.temp);
    if (g) {
      vctx.globalCompositeOperation = 'overlay';
      vctx.fillStyle = g;
      vctx.fillRect(0, -20, W, H + 40);
      if (load.temp > 2600) {
        vctx.globalCompositeOperation = 'screen';
        vctx.fillStyle = glow(load.temp, Math.min(0.5, (load.temp - 2600) / 6000));
        vctx.fillRect(0, -20, W, H + 40);
      }
      vctx.globalCompositeOperation = 'source-over';
    }

    // The shaft the ship has bored, above it (none in liquid iron).
    const shaftW = shipW * 1.12;
    if (LAYERS[sim.layerIndex].state !== 'liquid') {
      const sg = vctx.createLinearGradient(cx - shaftW / 2, 0, cx + shaftW / 2, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0.75)');
      sg.addColorStop(0.5, 'rgba(0,0,0,0.45)');
      sg.addColorStop(1, 'rgba(0,0,0,0.75)');
      vctx.fillStyle = sg;
      vctx.fillRect(cx - shaftW / 2, -20, shaftW, bodyTop + bodyH * 0.6 + 20);
      vctx.strokeStyle = 'rgba(255,255,255,0.06)';
      vctx.lineWidth = 2;
      for (let y = (scroll * 1.0) % 46 - 46; y < bodyTop + bodyH * 0.6; y += 46) {
        vctx.beginPath();
        vctx.moveTo(cx - shaftW / 2, y);
        vctx.lineTo(cx + shaftW / 2, y);
        vctx.stroke();
      }
    }

    // Liquid core: glowing droplets stream up past the ship.
    if (LAYERS[sim.layerIndex].state === 'liquid' && running) {
      for (let i = 0; i < 3; i++) {
        motes.push({ x: Math.random() * W, y: H + 10, vy: -(120 + Math.random() * 260) * (0.4 + sim.drill), life: 4 });
      }
    }

    // Shield.
    if (sim.shield > 0.01) {
      const rg = vctx.createRadialGradient(cx, bodyTop + bodyH * 0.55, shipW * 0.4, cx, bodyTop + bodyH * 0.55, shipW * 2.2);
      rg.addColorStop(0, `rgba(90,200,255,${0.05 + sim.shield * 0.25})`);
      rg.addColorStop(1, 'rgba(90,200,255,0)');
      vctx.fillStyle = rg;
      vctx.beginPath();
      vctx.ellipse(cx, bodyTop + bodyH * 0.55, shipW * 1.25, bodyH * 0.78, 0, 0, Math.PI * 2);
      vctx.fill();
      vctx.strokeStyle = `rgba(140,220,255,${0.15 + sim.shield * 0.45})`;
      vctx.lineWidth = 1.5;
      vctx.setLineDash([10, 14]);
      vctx.lineDashOffset = -t * 30;
      vctx.beginPath();
      vctx.ellipse(cx, bodyTop + bodyH * 0.55, shipW * 1.05, bodyH * 0.7, 0, 0, Math.PI * 2);
      vctx.stroke();
      vctx.setLineDash([]);
    }

    drawShip(sim, cx, bodyTop, shipW, bodyH, bitH, t);

    // Cutting face glow and debris.
    if (running && (load.band === 'cutting' || load.band === 'overdriving')) {
      const rg = vctx.createRadialGradient(cx, tipY, 2, cx, tipY, shipW * 0.9);
      rg.addColorStop(0, 'rgba(255,210,120,0.85)');
      rg.addColorStop(1, 'rgba(255,120,40,0)');
      vctx.fillStyle = rg;
      vctx.fillRect(cx - shipW, tipY - shipW, shipW * 2, shipW * 2);
      const n = Math.min(6, 1 + Math.round(sim.speed / 250));
      const rc = hexRgb(LAYERS[sim.layerIndex].colour);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        bits.push({
          x: cx + side * Math.random() * shipW * 0.2, y: tipY - Math.random() * bitH * 0.4,
          vx: side * (60 + Math.random() * 220), vy: -(40 + Math.random() * 200), life: 0.7,
          c: `rgb(${Math.min(255, rc[0] * 1.3)},${Math.min(255, rc[1] * 1.3)},${Math.min(255, rc[2] * 1.3)})`,
          s: 2 + Math.random() * 4,
        });
      }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.life -= dtReal;
      if (b.life <= 0) { bits.splice(i, 1); continue; }
      b.vy += 500 * dtReal;
      b.x += b.vx * dtReal;
      b.y += b.vy * dtReal;
      vctx.fillStyle = b.c;
      vctx.globalAlpha = Math.min(1, b.life * 2);
      vctx.fillRect(b.x, b.y, b.s, b.s);
    }
    vctx.globalAlpha = 1;
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i];
      m.life -= dtReal;
      m.y += m.vy * dtReal;
      if (m.life <= 0 || m.y < -10) { motes.splice(i, 1); continue; }
      vctx.fillStyle = 'rgba(255,230,150,0.8)';
      vctx.fillRect(m.x, m.y, 3, 6);
    }

    vctx.restore();
    drawLadder(sim, W, H);
  }

  function drawShip(sim, cx, top, w, bodyH, bitH, t) {
    const x0 = cx - w / 2;
    const bottom = top + bodyH;
    // Body
    const bg = vctx.createLinearGradient(x0, 0, x0 + w, 0);
    bg.addColorStop(0, '#2c3238');
    bg.addColorStop(0.35, '#a9b4bc');
    bg.addColorStop(0.55, '#d8e0e5');
    bg.addColorStop(1, '#3a4249');
    vctx.fillStyle = bg;
    vctx.beginPath();
    vctx.moveTo(x0, bottom);
    vctx.lineTo(x0, top + w * 0.5);
    vctx.quadraticCurveTo(x0, top, cx, top);
    vctx.quadraticCurveTo(x0 + w, top, x0 + w, top + w * 0.5);
    vctx.lineTo(x0 + w, bottom);
    vctx.closePath();
    vctx.fill();
    // Rings and panels
    vctx.strokeStyle = 'rgba(20,24,28,0.6)';
    vctx.lineWidth = 2;
    for (let k = 1; k <= 4; k++) {
      const y = top + w * 0.5 + (bodyH - w * 0.5) * (k / 5);
      vctx.beginPath(); vctx.moveTo(x0 + 2, y); vctx.lineTo(x0 + w - 2, y); vctx.stroke();
    }
    // Hazard ring above the bit
    const hy = bottom - w * 0.22;
    vctx.save();
    vctx.beginPath(); vctx.rect(x0, hy, w, w * 0.16); vctx.clip();
    for (let x = x0 - w; x < x0 + w * 2; x += 14) {
      vctx.fillStyle = '#e8b030';
      vctx.beginPath(); vctx.moveTo(x, hy); vctx.lineTo(x + 7, hy); vctx.lineTo(x + 7 + w * 0.16, hy + w * 0.16); vctx.lineTo(x + w * 0.16, hy + w * 0.16); vctx.fill();
    }
    vctx.restore();
    // Windows
    for (const f of [0.3, 0.48]) {
      const wy = top + bodyH * f;
      const rg = vctx.createRadialGradient(cx, wy, 1, cx, wy, w * 0.16);
      rg.addColorStop(0, '#fff2c0');
      rg.addColorStop(1, '#d08a2a');
      vctx.fillStyle = '#1b1f23';
      vctx.beginPath(); vctx.arc(cx, wy, w * 0.19, 0, Math.PI * 2); vctx.fill();
      vctx.fillStyle = rg;
      vctx.beginPath(); vctx.arc(cx, wy, w * 0.14, 0, Math.PI * 2); vctx.fill();
    }
    // Heat on the hull
    const heat = Math.max(0, Math.min(1, (sim.cabin - 30) / 40));
    if (heat > 0) {
      vctx.fillStyle = `rgba(255,60,20,${heat * 0.45})`;
      vctx.fillRect(x0, top + w * 0.3, w, bodyH - w * 0.3);
    }
    // The bit: a cone with flutes that turn with the drill.
    const tip = bottom + bitH;
    const cg = vctx.createLinearGradient(x0, 0, x0 + w, 0);
    cg.addColorStop(0, '#3b3b3b');
    cg.addColorStop(0.5, '#c9c2b5');
    cg.addColorStop(1, '#3b3b3b');
    vctx.fillStyle = cg;
    vctx.beginPath();
    vctx.moveTo(x0 - w * 0.06, bottom);
    vctx.lineTo(x0 + w * 1.06, bottom);
    vctx.lineTo(cx, tip);
    vctx.closePath();
    vctx.fill();
    vctx.strokeStyle = 'rgba(30,30,30,0.7)';
    vctx.lineWidth = 2;
    for (let k = 0; k < 5; k++) {
      vctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const f = s / 12;
        const half = (w * 0.56) * (1 - f);
        const phase = spin + k * (Math.PI * 2 / 5) + f * 4;
        const x = cx + Math.sin(phase) * half;
        const y = bottom + f * bitH;
        if (Math.cos(phase) < 0) { vctx.moveTo(x, y); continue; }
        if (s === 0) vctx.moveTo(x, y); else vctx.lineTo(x, y);
      }
      vctx.stroke();
    }
    vctx.fillStyle = 'rgba(255,255,255,0.7)';
    vctx.font = `600 ${Math.max(9, w * 0.13)}px system-ui, sans-serif`;
    vctx.save();
    vctx.translate(x0 + w * 0.78, top + bodyH * 0.62);
    vctx.rotate(-Math.PI / 2);
    vctx.fillText(SHIP.name.toUpperCase(), 0, 0);
    vctx.restore();
  }

  // Strip on the right: the next 40 km, with pockets and the next boundary.
  function drawLadder(sim, W, H) {
    const x = W - 84, top = 40, bottom = H - 40, span = 40;
    const y = d => top + ((d - sim.depth) / span) * (bottom - top);
    vctx.fillStyle = 'rgba(10,8,7,0.55)';
    vctx.fillRect(x - 8, top - 22, 82, bottom - top + 36);
    vctx.fillStyle = '#ffffffaa';
    vctx.font = '11px system-ui, sans-serif';
    vctx.fillText('ahead', x, top - 8);
    const sv = survey(sim, span);
    for (const p of sv.pockets) {
      const y0 = Math.max(top, y(p.top)), y1 = Math.min(bottom, y(p.bottom));
      vctx.fillStyle = p.kind === 'hot' ? 'rgba(255,120,40,0.85)' : 'rgba(170,170,200,0.85)';
      vctx.fillRect(x + 10, y0, 16, Math.max(2, y1 - y0));
    }
    if (sv.next && sv.toNext <= span) {
      const yb = y(sim.depth + sv.toNext);
      vctx.fillStyle = '#fff';
      vctx.fillRect(x, yb, 36, 2);
      vctx.save();
      vctx.translate(x + 48, yb);
      vctx.rotate(-Math.PI / 2);
      vctx.fillText(sv.next.name, 0, 0);
      vctx.restore();
    }
    vctx.fillStyle = '#ffd27a';
    vctx.beginPath();
    vctx.moveTo(x, top); vctx.lineTo(x + 8, top - 5); vctx.lineTo(x + 8, top + 5); vctx.fill();
    vctx.fillStyle = '#ffffff88';
    for (let k = 0; k <= span; k += 10) {
      vctx.fillText(k === 0 ? 'here' : `+${k} km`, x + 32, y(sim.depth + k) + 4);
    }
  }

  function drawEarth(sim, t) {
    const S = earth.width;
    const c = S / 2, R = S / 2 - 8;
    ectx.clearRect(0, 0, S, S);
    for (const L of LAYERS) {
      const r = R * (1 - L.top / R_EARTH_KM);
      ectx.fillStyle = L.colour;
      ectx.beginPath();
      ectx.arc(c, c, r, 0, Math.PI * 2);
      ectx.fill();
    }
    ectx.strokeStyle = 'rgba(0,0,0,0.25)';
    for (const L of LAYERS) {
      ectx.beginPath();
      ectx.arc(c, c, R * (1 - L.top / R_EARTH_KM), 0, Math.PI * 2);
      ectx.stroke();
    }
    // Labels for the big shells.
    ectx.fillStyle = 'rgba(255,255,255,0.75)';
    ectx.font = '10px system-ui, sans-serif';
    ectx.textAlign = 'center';
    ectx.fillText('mantle', c, c + R * 0.79);
    ectx.fillText('outer core', c, c + R * 0.4);
    ectx.fillText('inner core', c, c + 4);
    ectx.textAlign = 'start';
    // The bore: done and still to go.
    const sy = c - R, ey = c;
    const y = sy + (ey - sy) * (sim.depth / R_EARTH_KM);
    ectx.strokeStyle = '#fff';
    ectx.lineWidth = 2;
    ectx.beginPath(); ectx.moveTo(c, sy); ectx.lineTo(c, y); ectx.stroke();
    ectx.setLineDash([3, 4]);
    ectx.strokeStyle = 'rgba(255,255,255,0.5)';
    ectx.beginPath(); ectx.moveTo(c, y); ectx.lineTo(c, ey); ectx.stroke();
    ectx.setLineDash([]);
    ectx.fillStyle = '#ffd27a';
    ectx.beginPath(); ectx.arc(c, y, 4.5, 0, Math.PI * 2); ectx.fill();
    ectx.strokeStyle = `rgba(255,210,122,${0.6 - (t % 1.2) / 2})`;
    ectx.beginPath(); ectx.arc(c, y, 6 + (t % 1.2) * 8, 0, Math.PI * 2); ectx.stroke();
  }

  return { drawView, drawEarth };
}
