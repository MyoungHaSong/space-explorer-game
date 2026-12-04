// Deep-space backdrop: a domain-warped nebula painted once per system, and three parallax
// layers of twinkling stars that make drift visible against the sky.

import { createRng, fbm3, hashSeed } from '../core/random.js';
import { rgba, mixColor } from './draw-kit.js';

// [base, accent, rim]: the rim colour glows along the thin edges of the clouds.
const NEBULA_PALETTES = [
  [[120, 60, 200], [40, 170, 200], [240, 90, 150]],
  [[200, 70, 130], [90, 60, 210], [255, 170, 90]],
  [[40, 130, 160], [140, 220, 170], [190, 90, 220]],
  [[210, 120, 60], [130, 50, 150], [90, 200, 230]],
  [[70, 90, 220], [210, 90, 200], [255, 150, 120]],
];

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * An emission nebula: a faint wash of the base colour over the whole sky, domain-warped clouds
 * shading from the base to the accent colour, white-hot cores where the gas is densest, and dark
 * dust lanes (ridged noise) cutting through it all.
 */
function paintNebula(seed, w, h, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const [c1, c2, rim = c2] = palette;
  const hot = mixColor(c2, [255, 240, 225], 0.4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / h, v = y / h;
      const n1 = fbm3(seed, u * 2.4, v * 2.4, 0.3, 4);
      const n2 = fbm3(seed + 5, u * 2 + n1 * 1.8, v * 2 + n1 * 1.8, 1.7, 5);
      const ridge = 1 - Math.abs(fbm3(seed + 11, u * 2.2 + n1, v * 2.2 - n1, 2.1, 3) * 2 - 1);
      const wash = smoothstep(0.4, 0.7, n1) * 0.2;
      const cloud = smoothstep(0.42, 0.66, n2);
      const core = smoothstep(0.58, 0.71, n2);
      const lane = smoothstep(0.9, 0.995, ridge) * cloud;
      const edge = cloud * (1 - cloud) * 4;
      // Thin bright strands of ionised gas threading the clouds, and a second, rim-coloured
      // cloud system offset from the first so one sky holds more than one hue.
      const strand = Math.pow(1 - Math.abs(fbm3(seed + 23, u * 5 + n2 * 1.4, v * 5 - n1, 0.9, 4) * 2 - 1), 12);
      const n3 = fbm3(seed + 29, u * 1.8 - n1 * 1.2, v * 1.8 + n1, 2.6, 4);
      const veil = smoothstep(0.5, 0.7, n3) * (1 - cloud * 0.6);
      let c = mixColor(c1, c2, Math.min(1, Math.max(0, n1 * 1.7 - 0.35)));
      c = mixColor(c, rim, Math.min(1, edge * 0.7 + veil * 0.8));
      c = mixColor(c, hot, Math.min(1, core * 0.6 + strand * (cloud + veil) * 0.5));
      const shade = 1 - lane * 0.55;
      const grain = 0.55 + 0.9 * fbm3(seed + 17, u * 9 + n2 * 2, v * 9, 0.7, 3);
      const a = Math.min(0.8, wash + (cloud * Math.sqrt(cloud) * 0.55 + core * 0.15 + veil * 0.22 + strand * (cloud + veil) * 0.3) * grain) * (1 - lane * 0.45);
      const i = (y * w + x) * 4;
      d[i] = c[0] * shade; d[i + 1] = c[1] * shade; d[i + 2] = c[2] * shade;
      d[i + 3] = a * 225;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeStarLayer(rng, count, sizeLo, sizeHi, tint) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    const warm = rng.next();
    stars.push({
      x: rng.next(), y: rng.next(),
      r: rng.range(sizeLo, sizeHi),
      c: warm < 0.2 ? [255, 210, 170] : warm < 0.4 ? [180, 210, 255] : tint,
      tw: rng.range(0, 6.28),
    });
  }
  return stars;
}

// Painting a nebula takes a few hundred milliseconds, so the chart, codex and a revisited system
// reuse theirs. Oldest entries go first.
const nebulaCache = new Map();

function cachedNebula(seed, w, h, palette) {
  const key = `${seed}:${w}x${h}:${palette.flat().join(',')}`;
  let canvas = nebulaCache.get(key);
  if (!canvas) {
    canvas = paintNebula(seed, w, h, palette);
    nebulaCache.set(key, canvas);
    if (nebulaCache.size > 10) nebulaCache.delete(nebulaCache.keys().next().value);
  }
  return canvas;
}

/** Builds the sky for one place (seeded): nebula image plus star layers. */
export function createBackdrop(seed, opts = {}) {
  const rng = createRng(hashSeed(seed, 88));
  const palette = opts.palette ?? NEBULA_PALETTES[Math.floor(rng.next() * NEBULA_PALETTES.length)];
  return {
    palette,
    nebula: cachedNebula(hashSeed(seed, 3), opts.w ?? 640, opts.h ?? 400, palette),
    layers: [
      { depth: 0.04, stars: makeStarLayer(rng, 620, 0.6, 1.3, [230, 235, 255]) },
      { depth: 0.12, stars: makeStarLayer(rng, 220, 0.7, 1.5, [240, 240, 255]) },
      { depth: 0.3, stars: makeStarLayer(rng, 60, 1.1, 2.4, [255, 255, 255]) },
    ],
  };
}

/** Draws the sky for a camera position (world units) over the whole canvas. */
export function drawBackdrop(ctx, bd, camX, camY, w, h, t) {
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#05061a');
  base.addColorStop(1, rgba(mixColor([4, 6, 20], bd.palette[1], 0.12)));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  const nw = Math.max(w, h * 1.6) * 1.5, nh = nw / 1.6;
  const ox = (-(camX * 0.03) % nw + nw) % nw, oy = (-(camY * 0.03) % nh + nh) % nh;
  ctx.globalAlpha = 1;
  for (let ix = -1; ix <= 1; ix++) {
    for (let iy = -1; iy <= 1; iy++) {
      const x = ox + ix * nw - (nw - w) / 2, y = oy + iy * nh - (nh - h) / 2;
      if (x > w || y > h || x + nw < 0 || y + nh < 0) continue;
      ctx.drawImage(bd.nebula, x, y, nw, nh);
    }
  }
  ctx.globalAlpha = 1;

  for (const layer of bd.layers) {
    const span = Math.max(w, h) * 1.2;
    for (const s of layer.stars) {
      const x = ((s.x * span - camX * layer.depth) % span + span) % span - (span - w) / 2;
      const y = ((s.y * span - camY * layer.depth) % span + span) % span - (span - h) / 2;
      if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
      const a = 0.55 + 0.45 * Math.sin(t * 1.7 + s.tw);
      ctx.fillStyle = rgba(s.c, a);
      ctx.fillRect(x, y, s.r, s.r);
      if (s.r > 1.8) {
        ctx.fillStyle = rgba(s.c, a * 0.1);
        ctx.beginPath();
        ctx.arc(x + s.r / 2, y + s.r / 2, s.r * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(s.c, a * 0.25);
        ctx.fillRect(x - s.r, y + s.r / 2 - 0.5, s.r * 3, 1);
        ctx.fillRect(x + s.r / 2 - 0.5, y - s.r, 1, s.r * 3);
      }
    }
  }
}
