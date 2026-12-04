// Procedural planet and star art: each world's disc is painted pixel by pixel from 3D noise
// on the sphere (bands for giants, cracks for molten worlds, seas and clouds, glowing moss),
// cached, then lit live from its star with a terminator, atmosphere and rings.

import { fbm3 } from '../core/random.js';
import { PLANET_KINDS } from '../world/planets.js';
import { rgba, mixColor } from './draw-kit.js';

const spriteCache = new Map();

function ramp(palette, t) {
  t = Math.max(0, Math.min(1, t));
  return t < 0.5 ? mixColor(palette[0], palette[1], t * 2) : mixColor(palette[1], palette[2], (t - 0.5) * 2);
}

function hueShift(c, shift) {
  const k = shift / 60;
  return [c[0] * (1 + k * 0.4), c[1] * (1 - Math.abs(k) * 0.15), c[2] * (1 - k * 0.4)];
}

/**
 * Paints a dune or rock world's landmark trait (planet.trait): frost caps on its poles,
 * dark basalt plains, or a canyon system cut across it.
 */
function dryWorldVariant(planet, x, y, z, n, c) {
  const s = planet.seed;
  switch (planet.trait) {
    case 'caps': {
      const cap = Math.abs(y) - 0.74 - (n - 0.5) * 0.25;
      return cap > 0 ? mixColor(c, [236, 240, 248], Math.min(0.9, cap * 9)) : c;
    }
    case 'basalt': {
      const plain = fbm3(s + 31, x * 1.6, y * 1.6, z * 1.6, 3);
      return plain > 0.56 ? mixColor(c, [62, 48, 44], Math.min(0.7, (plain - 0.56) * 6)) : c;
    }
    default: {
      const canyon = Math.abs(fbm3(s + 17, x * 2.6, y * 2.6, z * 2.6, 4) - 0.5);
      return canyon < 0.035 ? mixColor(c, [70, 36, 24], 0.65 * (1 - canyon / 0.035)) : c;
    }
  }
}

/** Colour of one point on a planet's sphere (x, y, z on the unit sphere). */
function surfaceColor(planet, x, y, z) {
  const pal = PLANET_KINDS[planet.kind].palette;
  const s = planet.seed;
  const n = fbm3(s, x * 2.2 + 5, y * 2.2, z * 2.2, 5);
  switch (planet.kind) {
    case 'gas': {
      const turb = fbm3(s + 3, x * 3, y * 9, z * 3, 4);
      const band = 0.5 + 0.5 * Math.sin(y * 13 + turb * 6 + n * 2);
      let c = ramp(pal, band * 0.8 + n * 0.2);
      const spot = Math.hypot(x - 0.35, (y - 0.22) * 1.8);
      if (spot < 0.17 && z > 0) c = mixColor(c, [255, 140, 90], (1 - spot / 0.17) * 0.75);
      return c;
    }
    case 'lava': {
      const crack = Math.abs(fbm3(s + 9, x * 4, y * 4, z * 4, 4) - 0.5);
      let c = ramp(pal, n * 0.5);
      if (crack < 0.045) c = mixColor([255, 210, 90], [255, 90, 20], crack / 0.045);
      return c;
    }
    case 'ocean': {
      let c = n < 0.53 ? mixColor([12, 34, 84], [40, 120, 170], n / 0.53) : mixColor([196, 190, 140], [70, 130, 80], (n - 0.53) * 4);
      const cloud = fbm3(s + 21, x * 3, y * 5, z * 3, 4);
      if (cloud > 0.56) c = mixColor(c, [245, 250, 255], Math.min(1, (cloud - 0.56) * 5));
      return c;
    }
    case 'verdant': {
      let c = ramp(pal, n);
      const glow = fbm3(s + 7, x * 7, y * 7, z * 7, 3);
      if (glow > 0.64) c = mixColor(c, [190, 255, 220], Math.min(1, (glow - 0.64) * 6));
      return c;
    }
    case 'ice': {
      const crack = Math.abs(fbm3(s + 4, x * 5, y * 5, z * 5, 3) - 0.5);
      let c = ramp(pal, 0.55 + n * 0.45);
      if (crack < 0.03) c = mixColor(c, [60, 120, 200], 0.7);
      return c;
    }
    case 'toxic': {
      const band = 0.5 + 0.5 * Math.sin(y * 7 + n * 5);
      return ramp(pal, band * 0.6 + n * 0.4);
    }
    case 'desert': {
      const dune = 0.5 + 0.5 * Math.sin((x + y * 0.4) * 22 + n * 9);
      return dryWorldVariant(planet, x, y, z, n, ramp(pal, n * 0.75 + dune * 0.2));
    }
    default: {
      const crater = fbm3(s + 2, x * 8, y * 8, z * 8, 2);
      return dryWorldVariant(planet, x, y, z, n, ramp(pal, n * 0.8 + (crater > 0.66 ? -0.25 : 0) + (crater > 0.6 && crater < 0.66 ? 0.15 : 0)));
    }
  }
}

/** Paints (or fetches) a planet's unlit disc at a pixel radius. */
export function planetSprite(planet, pxRadius) {
  const r = Math.max(8, Math.min(220, Math.round(pxRadius / 8) * 8));
  const key = `${planet.id}:${r}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const size = r * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const ct = Math.cos(planet.tilt), st = Math.sin(planet.tilt);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - r) / r, ny = (py + 0.5 - r) / r;
      const rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      const x = nx * ct - ny * st, y = nx * st + ny * ct;
      let c = hueShift(surfaceColor(planet, x, y, nz), planet.hue);
      const limb = 0.55 + 0.45 * Math.pow(nz, 0.6);
      const i = (py * size + px) * 4;
      const edge = Math.min(1, (1 - Math.sqrt(rr)) * r * 0.9);
      d[i] = c[0] * limb; d[i + 1] = c[1] * limb; d[i + 2] = c[2] * limb; d[i + 3] = 255 * edge;
    }
  }
  ctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return canvas;
}

function drawRingHalf(ctx, planet, x, y, r, front) {
  const pal = PLANET_KINDS[planet.kind].palette;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(planet.tilt * 0.6);
  ctx.beginPath();
  if (front) ctx.rect(-r * 3, 0, r * 6, r * 3);
  else ctx.rect(-r * 3, -r * 3, r * 6, r * 3);
  ctx.clip();
  // Fine ringlets of two tints with a dark division two thirds of the way out.
  const light = mixColor(pal[2], [255, 255, 255], 0.35), dusky = mixColor(pal[1], pal[2], 0.5);
  const n = 16;
  for (let i = 0; i < n; i++) {
    if (i === 10 || i === 11) continue;
    const rr = r * (1.32 + i * 0.045);
    const k = ((i * 37 + (planet.seed ?? 0)) % 7) / 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, rr, rr * 0.28, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(i % 3 === 1 ? dusky : light, (i < 10 ? 0.3 : 0.18) + 0.25 * k);
    ctx.lineWidth = Math.max(1, r * 0.042);
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws a lit planet. lightAngle points from the planet toward its star. */
export function drawPlanet(ctx, planet, x, y, r, lightAngle, opts = {}) {
  const def = PLANET_KINDS[planet.kind];
  if (def.atmo) {
    const g = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.35);
    g.addColorStop(0, rgba(def.atmo, 0.35));
    g.addColorStop(1, rgba(def.atmo, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  if (planet.rings) drawRingHalf(ctx, planet, x, y, r, false);
  ctx.drawImage(planetSprite(planet, r), x - r, y - r, r * 2, r * 2);
  if (opts.unlit !== true) {
    const lx = Math.cos(lightAngle), ly = Math.sin(lightAngle);
    const g = ctx.createLinearGradient(x + lx * r * 0.15, y + ly * r * 0.15, x - lx * r, y - ly * r);
    g.addColorStop(0, 'rgba(2,3,12,0)');
    g.addColorStop(0.55, 'rgba(2,3,12,0.78)');
    g.addColorStop(1, 'rgba(2,3,12,0.94)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r + 0.5, 0, Math.PI * 2);
    ctx.fill();
    // Day-side sheen toward the star; seas and ice catch a brighter, tighter glint.
    const wet = planet.kind === 'ocean' || planet.kind === 'ice';
    const hx = x + lx * r * 0.42, hy = y + ly * r * 0.42;
    const sheen = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * (wet ? 0.5 : 0.75));
    sheen.addColorStop(0, `rgba(255,248,232,${wet ? 0.3 : 0.12})`);
    sheen.addColorStop(1, 'rgba(255,248,232,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (def.atmo) {
      // Sunlit limb: brightest facing the star, fading out toward the terminator.
      const limb = ctx.createConicGradient(lightAngle - Math.PI, x, y);
      limb.addColorStop(0, rgba(def.atmo, 0));
      limb.addColorStop(0.32, rgba(def.atmo, 0));
      limb.addColorStop(0.5, rgba(def.atmo, 0.55));
      limb.addColorStop(0.68, rgba(def.atmo, 0));
      limb.addColorStop(1, rgba(def.atmo, 0));
      ctx.strokeStyle = limb;
      for (const [wk, a] of [[0.07, 0.3], [0.035, 0.6], [0.015, 1]]) {
        ctx.globalAlpha = a;
        ctx.lineWidth = Math.max(1, r * wk);
        ctx.beginPath();
        ctx.arc(x, y, r - r * wk * 0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  if (planet.rings) drawRingHalf(ctx, planet, x, y, r, true);
}

/** A star: corona glow, slow rays and a white-hot core. */
export function drawStar(ctx, x, y, r, color, t, flare = 0) {
  const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * (5 + flare * 3));
  glow.addColorStop(0, rgba(color, 0.9));
  glow.addColorStop(0.18, rgba(color, 0.35));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * (5 + flare * 3), 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + t * 0.05 * (i % 2 ? 1 : -1);
    const len = r * (2.2 + 0.8 * Math.sin(t * 0.7 + i * 1.7));
    ctx.rotate(a);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, rgba(color, 0.22));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.18);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, r * 0.18);
    ctx.fill();
    ctx.rotate(-a);
  }
  ctx.restore();
  ctx.drawImage(photosphereSprite(color, r), x - r, y - r, r * 2, r * 2);
  // Chromosphere: a thin bright rim in the star's own colour.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rim = ctx.createRadialGradient(x, y, r * 0.92, x, y, r * 1.22);
  rim.addColorStop(0, rgba(color, 0));
  rim.addColorStop(0.3, rgba(color, 0.5));
  rim.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // White-hot heart over the granulated disc.
  const core = ctx.createRadialGradient(x, y, 0, x, y, r * 0.7);
  core.addColorStop(0, 'rgba(255,255,255,0.45)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * A star's disc painted once per colour and size: boiling granulation cells, a few dark
 * spots, and limb darkening that deepens the colour toward the edge.
 */
function photosphereSprite(color, pxRadius) {
  const r = Math.max(8, Math.min(160, Math.round(pxRadius / 4) * 4));
  const key = `star:${color.join(',')}:${r}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const size = r * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const seed = color[0] * 7 + color[1] * 13 + color[2] * 17;
  const hot = mixColor(color, [255, 250, 235], 0.5);
  const deep = mixColor(color, [170, 24, 0], 0.6);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - r) / r, ny = (py + 0.5 - r) / r;
      const rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      const cells = fbm3(seed, nx * 16, ny * 16, nz * 16, 2);
      const spots = fbm3(seed + 5, nx * 2.5, ny * 2.5, nz * 2.5, 3);
      // Limb darkening: centre near white-hot, edge in the star's deeper tone.
      let c = mixColor(deep, hot, Math.pow(nz, 1.1));
      // Granulation: soft bright cells over darker lanes, a gentle boil rather than grit.
      const boil = 0.88 + 0.24 * cells;
      c = [Math.min(255, c[0] * boil), Math.min(255, c[1] * boil), Math.min(255, c[2] * boil)];
      if (spots > 0.72) c = mixColor(c, [90, 24, 8], clamp01((spots - 0.72) * 8) * 0.75);
      const i = (py * size + px) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
      d[i + 3] = 255 * Math.min(1, (1 - Math.sqrt(rr)) * r * 0.9);
    }
  }
  ctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return canvas;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** The Choir Gate: three counter-rotating rings of lit stones around a still eye. */
export function drawGate(ctx, x, y, r, t, awake) {
  const color = awake ? [140, 255, 228] : [150, 160, 200];
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
  glow.addColorStop(0, rgba(color, awake ? 0.5 : 0.2));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 4, 0, Math.PI * 2);
  ctx.fill();
  for (let ring = 0; ring < 3; ring++) {
    const rr = r * (1 + ring * 0.45);
    const stones = 10 + ring * 6;
    const spin = t * (0.2 + ring * 0.1) * (ring % 2 ? -1 : 1);
    // The ring's track, then its standing stones: shards that taper toward the eye.
    ctx.strokeStyle = rgba(color, awake ? 0.35 : 0.18);
    ctx.lineWidth = Math.max(1, r * 0.025);
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < stones; i++) {
      const a = spin + (i / stones) * Math.PI * 2;
      const sx = x + Math.cos(a) * rr, sy = y + Math.sin(a) * rr;
      const lit = awake || (i % 3 === 0);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a);
      if (lit) {
        ctx.shadowColor = rgba(color, 0.9);
        ctx.shadowBlur = r * 0.15;
      }
      ctx.fillStyle = lit ? rgba(mixColor(color, [255, 255, 255], 0.25), 0.95) : 'rgba(90,96,130,0.8)';
      ctx.beginPath();
      ctx.moveTo(r * 0.13, -r * 0.06);
      ctx.lineTo(r * 0.13, r * 0.06);
      ctx.lineTo(-r * 0.11, r * 0.025);
      ctx.lineTo(-r * 0.11, -r * 0.025);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  // The eye: dark and still while asleep; awake, a slow vortex of light.
  const eye = ctx.createRadialGradient(x, y, 0, x, y, r * 0.6);
  eye.addColorStop(0, awake ? 'rgba(240,255,250,0.95)' : 'rgba(40,44,70,0.95)');
  eye.addColorStop(0.7, awake ? rgba(color, 0.55) : 'rgba(20,24,40,0.95)');
  eye.addColorStop(1, awake ? rgba(color, 0.1) : 'rgba(20,24,40,0.9)');
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
  if (awake && r > 20) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(color, 0.45);
    ctx.lineWidth = Math.max(1, r * 0.03);
    for (let arm = 0; arm < 4; arm++) {
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const f = k / 24;
        const a = t * 0.9 + arm * (Math.PI / 2) + f * 3.2;
        const rad = r * 0.08 + f * r * 0.5;
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
