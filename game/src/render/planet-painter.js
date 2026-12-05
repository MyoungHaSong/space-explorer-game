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

const craterSets = new Map();

/**
 * Impact craters of a barren world as [x, y, z, size] on the unit sphere, from its seed:
 * a dozen small pits, a few mid-sized basins and one young crater with bright rays.
 */
function cratersOf(planet) {
  let set = craterSets.get(planet.id);
  if (set) return set;
  set = [];
  let h = (planet.seed >>> 0) || 1;
  const next = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  for (let i = 0; i < 18; i++) {
    const u = next() * 2 - 1, a = next() * Math.PI * 2, k = Math.sqrt(1 - u * u);
    set.push([k * Math.cos(a), u, k * Math.sin(a), i === 0 ? 0.16 : i < 5 ? 0.1 + next() * 0.08 : 0.035 + next() * 0.04]);
  }
  craterSets.set(planet.id, set);
  return set;
}

/** Shades colour c at sphere point (x, y, z) by the craters of a barren world. */
function craterShade(planet, x, y, z, c) {
  const set = cratersOf(planet);
  for (let i = 0; i < set.length; i++) {
    const [cx, cy, cz, size] = set[i];
    const d = Math.acos(Math.max(-1, Math.min(1, x * cx + y * cy + z * cz))) / size;
    if (i === 0 && d < 4.5 && d > 1.15) {
      // Ray system of the youngest crater: pale streaks thrown out across the plains.
      const ray = Math.abs(Math.sin(Math.atan2(y - cy, x - cx) * 9 + cz * 7));
      if (ray > 0.86) c = mixColor(c, [214, 206, 196], 0.32 * (1 - d / 4.5) * (ray - 0.86) / 0.14);
    }
    // Bowl: a shadowed wall under the rim, a flatter floor, and a central peak in the big ones.
    if (d < 0.85) {
      const wall = Math.max(0, (d - 0.45) / 0.4);
      c = mixColor(c, [c[0] * 0.55, c[1] * 0.53, c[2] * 0.53], 0.3 + 0.45 * wall * wall);
      if (size > 0.09 && d < 0.14) c = mixColor(c, [206, 198, 186], 0.35 * (1 - d / 0.14));
    } else if (d < 1.2) {
      // Raised rim fading into the plain, brightest at its crest.
      c = mixColor(c, [222, 214, 202], 0.22 * Math.max(0, 1 - Math.abs(d - 0.93) / 0.27));
    }
  }
  return c;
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
      // A smooth shell of old ice crossed by long rust-stained lineae and a few blue rifts.
      let c = ramp(pal, 0.42 + n * 0.5);
      const shelf = fbm3(s + 12, x * 1.4, y * 1.4, z * 1.4, 3);
      if (shelf < 0.48) c = mixColor(c, [118, 160, 200], Math.min(0.7, (0.48 - shelf) * 3.5));
      const linea = Math.abs(fbm3(s + 4, x * 2.2, y * 2.2, z * 2.2, 2) - 0.5);
      if (linea < 0.03) c = mixColor(c, [150, 86, 66], 0.7 * (1 - linea / 0.03));
      const rift = Math.abs(fbm3(s + 8, x * 3.4, y * 3.4, z * 3.4, 2) - 0.5);
      if (rift < 0.016) c = mixColor(c, [56, 110, 190], 0.65 * (1 - rift / 0.016));
      return c;
    }
    case 'toxic': {
      // Acid cloud decks: bands sheared by turbulence, darker lanes between, one storm eye.
      const shear = fbm3(s + 6, x * 2.5, y * 6, z * 2.5, 4);
      const band = 0.5 + 0.5 * Math.sin(y * 9 + shear * 7);
      let c = ramp(pal, 0.25 + band * 0.55 + (n - 0.5) * 0.3);
      if (band < 0.18) c = mixColor(c, [40, 52, 18], (0.18 - band) * 2.6);
      const ex = x + 0.3, ey = y - 0.28;
      const eye = Math.hypot(ex, ey * 1.4);
      if (eye < 0.2 && z > 0) {
        const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(ey, ex) * 3 + eye * 40);
        c = mixColor(c, swirl > 0.5 ? [236, 255, 150] : [70, 90, 26], (1 - eye / 0.2) * 0.55);
      }
      return c;
    }
    case 'desert': {
      const dune = 0.5 + 0.5 * Math.sin((x + y * 0.4) * 22 + n * 9);
      return dryWorldVariant(planet, x, y, z, n, ramp(pal, n * 0.75 + dune * 0.2));
    }
    default: {
      const crater = fbm3(s + 2, x * 8, y * 8, z * 8, 2);
      let ground = ramp(pal, n * 0.8 + (crater > 0.66 ? -0.25 : 0) + (crater > 0.6 && crater < 0.66 ? 0.15 : 0));
      if (planet.kind === 'rocky') {
        // Old lava seas (dark, cool grey) against rust-tan highlands, so a barren world is not one flat grey.
        const sea = fbm3(s + 50, x * 1.3, y * 1.3, z * 1.3, 3) - 0.5;
        ground = mixColor(ground, sea < 0 ? [58, 62, 74] : [168, 132, 102], Math.min(0.55, Math.abs(sea) * 2.4));
      }
      return dryWorldVariant(planet, x, y, z, n, planet.kind === 'rocky' ? craterShade(planet, x, y, z, ground) : ground);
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
    // Starlight sheen on the day side; seas and ice return a brighter, tighter glint.
    const glossy = planet.kind === 'ocean' || planet.kind === 'ice';
    const gx = x + lx * r * 0.42, gy = y + ly * r * 0.42;
    const glint = ctx.createRadialGradient(gx, gy, 0, gx, gy, r * (glossy ? 0.5 : 0.75));
    glint.addColorStop(0, `rgba(255,248,232,${glossy ? 0.3 : 0.12})`);
    glint.addColorStop(1, 'rgba(255,248,232,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glint;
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

/** A star: corona glow, wispy streamers, limb prominences and a white-hot core. */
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
  // Coronal streamers: many fine wisps of uneven length that lean and sway like hair in a
  // current, gathered into a few brighter bundles; longer while a flare builds.
  const wisps = 44;
  for (let i = 0; i < wisps; i++) {
    const bundle = 0.5 + 0.5 * Math.sin(i * 0.57 + 1.3) * Math.sin(i * 0.23);
    const turn = (i / wisps) * Math.PI * 2 + Math.sin(i * 12.9) * 0.07 + t * 0.02;
    const reach = r * (1.35 + 1.5 * bundle * Math.abs(Math.sin(i * 7.3)) + 0.25 * Math.sin(t * 0.6 + i * 1.9) + flare * 1.5);
    const half = r * (0.025 + 0.03 * Math.abs(Math.cos(i * 3.1)));
    const lean = r * 0.35 * Math.sin(i * 4.7 + t * 0.3);
    ctx.rotate(turn);
    const spoke = ctx.createLinearGradient(r * 0.8, 0, reach, 0);
    spoke.addColorStop(0, rgba(color, 0.1 + 0.14 * bundle));
    spoke.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = spoke;
    ctx.beginPath();
    ctx.moveTo(r * 0.8, -half);
    ctx.quadraticCurveTo(reach * 0.65, lean - half * 0.5, reach, lean * 1.6);
    ctx.quadraticCurveTo(reach * 0.65, lean + half * 0.5, r * 0.8, half);
    ctx.fill();
    ctx.rotate(-turn);
  }
  // Prominences: three loops of glowing plasma standing on the limb, each a pair of arched
  // strands that pulse slowly; drawn only once the star is big enough for them to read.
  if (r >= 18) {
    const hot = mixColor(color, [255, 226, 190], 0.25);
    for (let k = 0; k < 3; k++) {
      const at = k * 2.17 + 0.6;
      const span = 0.16 + 0.05 * Math.sin(k * 5.1);
      const rise = r * (0.2 + 0.08 * Math.sin(t * 0.5 + k * 2.3)) * (1 + flare * 0.6);
      for (const [wide, alpha] of [[4, 0.1], [1.4, 0.3]]) {
        ctx.strokeStyle = rgba(hot, alpha);
        ctx.lineWidth = Math.max(1, r * 0.022 * wide);
        ctx.lineCap = 'round';
        for (const shift of [-0.02, 0.02]) {
          const a0 = at - span + shift, a1 = at + span + shift;
          const mid = at + shift * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a0) * r * 0.98, Math.sin(a0) * r * 0.98);
          ctx.bezierCurveTo(
            Math.cos(a0 + 0.03) * (r + rise * 1.33), Math.sin(a0 + 0.03) * (r + rise * 1.33),
            Math.cos(a1 - 0.03) * (r + rise * 1.33), Math.sin(a1 - 0.03) * (r + rise * 1.33),
            Math.cos(a1) * r * 0.98, Math.sin(a1) * r * 0.98,
          );
          ctx.stroke();
          if (wide < 2) {
            // A brighter knot near the loop top.
            ctx.fillStyle = rgba([255, 244, 225], 0.14);
            ctx.beginPath();
            ctx.arc(Math.cos(mid) * (r + rise * 1.02), Math.sin(mid) * (r + rise * 1.02), r * 0.03, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }
  ctx.restore();
  const disc = paintPhotosphere(color, r);
  ctx.drawImage(disc, x - r, y - r, r * 2, r * 2);
  // Two additive layers over the disc: the chromosphere, a soft band of the star's own colour
  // hugging the limb, and a white-hot heart. Each is [inner, outer, stops as [at, rgb, alpha]].
  const layers = [
    [r * 0.92, r * 1.22, [[0, color, 0], [0.3, color, 0.5], [1, color, 0]]],
    [0, r * 0.7, [[0, [255, 255, 255], 0.45], [1, [255, 255, 255], 0]]],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [inner, outer, stops] of layers) {
    const fill = ctx.createRadialGradient(x, y, inner, x, y, outer);
    for (const [at, rgb, alpha] of stops) fill.addColorStop(at, rgba(rgb, alpha));
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, outer, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Photosphere sprites come in 4 px steps from 8 to 160 px so the cache stays small. */
const clampRadius = (r) => (r < 8 ? 8 : r > 160 ? 160 : r);

/**
 * The visible surface of a star, painted once per colour and size: limb darkening from a
 * near-white centre to a deep rim, granulation cells boiling over it, and a few cool spots.
 */
function paintPhotosphere(color, radiusPx) {
  const r = clampRadius(Math.round(radiusPx / 4) * 4);
  const key = `photosphere:${color.join(',')}:${r}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const size = r * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pctx = canvas.getContext('2d');
  const img = pctx.createImageData(size, size);
  const px4 = img.data;
  // Each star colour boils in its own pattern.
  const seed = 7 * color[0] + 13 * color[1] + 17 * color[2];
  const centre = mixColor(color, [255, 250, 235], 0.5);
  const rim = mixColor(color, [170, 24, 0], 0.6);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sx = (px + 0.5 - r) / r, sy = (py + 0.5 - r) / r;
      const d2 = sx * sx + sy * sy;
      if (d2 > 1) continue;
      const sz = Math.sqrt(1 - d2);
      let c = mixColor(rim, centre, Math.pow(sz, 1.1));
      // Granules: bright cells over darker lanes, a gentle boil and not grit.
      const boil = 0.88 + 0.24 * fbm3(seed, sx * 16, sy * 16, sz * 16, 2);
      c = c.map((v) => Math.min(255, v * boil));
      const spot = fbm3(seed + 5, sx * 2.5, sy * 2.5, sz * 2.5, 3) - 0.72;
      if (spot > 0) c = mixColor(c, [90, 24, 8], Math.min(1, spot * 8) * 0.75);
      const o = (py * size + px) * 4;
      px4[o] = c[0];
      px4[o + 1] = c[1];
      px4[o + 2] = c[2];
      px4[o + 3] = 255 * Math.min(1, (1 - Math.sqrt(d2)) * r * 0.9);
    }
  }
  pctx.putImageData(img, 0, 0);
  spriteCache.set(key, canvas);
  return canvas;
}

/** Fill of an awake Gate stone (local frame, foot at +x): a slate foot shading to a burning inner tip. */
function carvedStoneFill(ctx, r, color) {
  const fill = ctx.createLinearGradient(r * 0.13, 0, -r * 0.11, 0);
  fill.addColorStop(0, rgba(mixColor(color, [36, 56, 80], 0.7), 0.96));
  fill.addColorStop(0.5, rgba(mixColor(color, [255, 255, 255], 0.1), 0.96));
  fill.addColorStop(1, rgba(mixColor(color, [255, 255, 255], 0.7), 1));
  return fill;
}

/** A lit edge along an awake stone's leading face and a carved notch across its foot. */
function strokeStoneFaces(ctx, r, color) {
  const face = new Path2D(), notch = new Path2D();
  face.moveTo(r * 0.13, -r * 0.06);
  face.lineTo(-r * 0.11, -r * 0.025);
  notch.moveTo(r * 0.06, -r * 0.045);
  notch.lineTo(r * 0.06, r * 0.045);
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1, r * 0.012);
  ctx.strokeStyle = rgba(mixColor(color, [255, 255, 255], 0.4), 0.85);
  ctx.stroke(face);
  ctx.strokeStyle = rgba(color, 0.55);
  ctx.stroke(notch);
}

/** The Choir Gate: three counter-rotating rings of lit stones around a still eye. */
export function drawGate(ctx, x, y, r, t, awake) {
  const color = awake ? [140, 255, 228] : [150, 160, 200];
  const carved = awake && r > 20;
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
      ctx.fillStyle = carved ? carvedStoneFill(ctx, r, color) : lit ? rgba(mixColor(color, [255, 255, 255], 0.25), 0.95) : 'rgba(90,96,130,0.8)';
      ctx.beginPath();
      ctx.moveTo(r * 0.13, -r * 0.06);
      ctx.lineTo(r * 0.13, r * 0.06);
      ctx.lineTo(-r * 0.11, r * 0.025);
      ctx.lineTo(-r * 0.11, -r * 0.025);
      ctx.closePath();
      ctx.fill();
      if (carved) strokeStoneFaces(ctx, r, color);
      ctx.restore();
    }
  }
  // The eye: dark and still while the Gate sleeps; awake, a slow vortex of light.
  const eye = ctx.createRadialGradient(x, y, 0, x, y, r * 0.6);
  eye.addColorStop(0, awake ? 'rgba(240,255,250,0.95)' : 'rgba(40,44,70,0.95)');
  eye.addColorStop(0.7, awake ? rgba(color, 0.55) : 'rgba(20,24,40,0.95)');
  eye.addColorStop(1, awake ? rgba(color, 0.1) : 'rgba(20,24,40,0.9)');
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
  if (awake && r > 20) {
    // Four arms of light wound into the eye, turning with time.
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
