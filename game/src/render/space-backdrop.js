// Deep-space backdrop: a domain-warped nebula painted once per system, and three parallax
// layers of twinkling stars that make drift visible against the sky.

import { createRng, fbm3, hashSeed } from '../core/random.js';
import { rgba, mixColor } from './draw-kit.js';

const NEBULA_PALETTES = [
  [[120, 60, 200], [40, 170, 200]],
  [[200, 70, 130], [90, 60, 210]],
  [[40, 130, 160], [140, 220, 170]],
  [[210, 120, 60], [130, 50, 150]],
  [[70, 90, 220], [210, 90, 200]],
];

function paintNebula(seed, w, h, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const [c1, c2] = palette;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / h, v = y / h;
      const n1 = fbm3(seed, u * 2.4, v * 2.4, 0.3, 4);
      const n2 = fbm3(seed + 5, u * 2 + n1 * 1.8, v * 2 + n1 * 1.8, 1.7, 5);
      const dust = fbm3(seed + 11, u * 5, v * 5, 2.1, 3);
      let dens = Math.max(0, (n2 - 0.42) / 0.38);
      dens = dens * dens * (1 - Math.max(0, dust - 0.58) * 2.2);
      const c = mixColor(c1, c2, Math.min(1, Math.max(0, n1 * 1.6 - 0.3)));
      const i = (y * w + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
      d[i + 3] = Math.max(0, Math.min(1, dens)) * 200;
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

/** Builds the sky for one place (seeded): nebula image plus star layers. */
export function createBackdrop(seed, opts = {}) {
  const rng = createRng(hashSeed(seed, 88));
  const palette = opts.palette ?? NEBULA_PALETTES[Math.floor(rng.next() * NEBULA_PALETTES.length)];
  return {
    palette,
    nebula: paintNebula(hashSeed(seed, 3), opts.w ?? 360, opts.h ?? 225, palette),
    layers: [
      { depth: 0.04, stars: makeStarLayer(rng, 260, 0.4, 1.0, [230, 235, 255]) },
      { depth: 0.12, stars: makeStarLayer(rng, 120, 0.7, 1.5, [240, 240, 255]) },
      { depth: 0.3, stars: makeStarLayer(rng, 45, 1.1, 2.2, [255, 255, 255]) },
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
  ctx.globalAlpha = 0.9;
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
        ctx.fillStyle = rgba(s.c, a * 0.25);
        ctx.fillRect(x - s.r, y + s.r / 2 - 0.5, s.r * 3, 1);
        ctx.fillRect(x + s.r / 2 - 0.5, y - s.r, 1, s.r * 3);
      }
    }
  }
}
