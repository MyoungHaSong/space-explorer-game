// Comets: long ellipses with the star at one focus. A comet falls in from beyond the system's
// edge, whips round the star at perihelion and climbs out again; its tails grow as it nears the
// star and always point away from it. Scanning the coma samples its ice for fuel.

import { createRng, hashSeed } from '../core/random.js';
import { makeWord } from './names.js';

const TAU = Math.PI * 2;

/**
 * A comet for a star (two systems in five have one), or null; `always` gives every star but the
 * Gate one. Drawn from its own random stream so the rest of the system is unchanged.
 */
export function makeComet(star, always = false) {
  const rng = createRng(hashSeed(star.seed, 7177));
  if (star.special === 'gate' || (!rng.chance(0.4) && !always)) return null;
  const perihelion = rng.range(300, 460);
  const aphelion = star.systemRadius * rng.range(1.0, 1.2);
  const a = (perihelion + aphelion) / 2;
  const period = rng.range(260, 340);
  return {
    name: `Comet ${makeWord(rng)}`,
    a,
    e: (aphelion - perihelion) / (aphelion + perihelion),
    omega: rng.range(0, TAU),
    anomaly: rng.range(0, TAU),
    motion: (rng.chance(0.8) ? 1 : -1) * (TAU / period),
    scanned: false,
  };
}

/** Eccentric anomaly for the comet's mean anomaly (Kepler's equation, a few Newton steps). */
function eccentricAnomaly(c) {
  let E = c.e > 0.8 ? Math.PI : c.anomaly;
  for (let i = 0; i < 8; i++) E -= (E - c.e * Math.sin(E) - c.anomaly) / (1 - c.e * Math.cos(E));
  return E;
}

/** Position of the comet (star at the origin). */
export function cometPosition(c) {
  const E = eccentricAnomaly(c);
  const x = c.a * (Math.cos(E) - c.e);
  const y = c.a * Math.sqrt(1 - c.e * c.e) * Math.sin(E) * Math.sign(c.motion);
  const co = Math.cos(c.omega), so = Math.sin(c.omega);
  return [x * co - y * so, x * so + y * co];
}

/** Point on the comet's orbit at eccentric anomaly E, for drawing the path. */
export function cometOrbitPoint(c, E) {
  const x = c.a * (Math.cos(E) - c.e);
  const y = c.a * Math.sqrt(1 - c.e * c.e) * Math.sin(E);
  const co = Math.cos(c.omega), so = Math.sin(c.omega);
  return [x * co - y * so, x * so + y * co];
}

/** Moves the comet along its orbit: fast near the star, slow far out (equal areas, equal times). */
export function advanceComet(c, dt) {
  c.anomaly = ((c.anomaly + Math.abs(c.motion) * dt) % TAU + TAU) % TAU;
}

/** How long its tails are in world units: short far out, long as it rounds the star. */
export function cometTailLength(c, r) {
  return Math.max(90, Math.min(620, 330000 / Math.max(r, 200) - 120));
}

/** What sampling the coma gives: fuel ice, and survey marks that grow nearer perihelion. */
export function cometYield(c, r, fuelRoom) {
  const near = Math.max(0, Math.min(1, (c.a * 1.2 - r) / c.a));
  return { fuel: Math.min(fuelRoom, Math.round(14 + 10 * near)), marks: Math.round(30 + 40 * near) };
}
