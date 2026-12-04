// Vector art for the craft: the Moth (a survey skiff with eyespot vanes and a lantern prow),
// its six-wheeled rover, the lander, Lamp Stations and derelict hulks.

import { rgba } from './draw-kit.js';

function wing(ctx, sign) {
  ctx.beginPath();
  ctx.moveTo(4, 3 * sign);
  ctx.bezierCurveTo(0, 14 * sign, -10, 24 * sign, -18, 21 * sign);
  ctx.bezierCurveTo(-22, 16 * sign, -16, 9 * sign, -11, 4 * sign);
  ctx.closePath();
}

function hindWing(ctx, sign) {
  ctx.beginPath();
  ctx.moveTo(-6, 3 * sign);
  ctx.bezierCurveTo(-10, 12 * sign, -20, 17 * sign, -25, 12 * sign);
  ctx.bezierCurveTo(-27, 8 * sign, -20, 5 * sign, -13, 3 * sign);
  ctx.closePath();
}

/** The Moth, pointing along +x. `thrust` 0..1 scales the plume; `scan` 0..1 brightens the lantern. */
export function drawMoth(ctx, x, y, angle, scale, t, thrust = 0, scan = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  if (thrust > 0) {
    const len = 20 + 24 * thrust + Math.sin(t * 50) * 3;
    // Exhaust bloom behind the nozzles, then the two flames.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bloom = ctx.createRadialGradient(-16, 0, 0, -16, 0, 10 + 10 * thrust);
    bloom.addColorStop(0, `rgba(255,190,120,${0.55 * Math.min(1, thrust)})`);
    bloom.addColorStop(1, 'rgba(200,90,255,0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(-16, 0, 10 + 10 * thrust, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (const oy of [-3, 3]) {
      const g = ctx.createLinearGradient(-12, 0, -12 - len, 0);
      g.addColorStop(0, 'rgba(255,240,200,0.95)');
      g.addColorStop(0.3, 'rgba(255,160,80,0.8)');
      g.addColorStop(1, 'rgba(180,90,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-12, oy - 2.4);
      ctx.quadraticCurveTo(-12 - len * 0.6, oy, -12 - len, oy);
      ctx.quadraticCurveTo(-12 - len * 0.6, oy, -12, oy + 2.4);
      ctx.fill();
    }
  }

  // Hind vanes: rounded lobes tucked under the forewings, dusk-violet with a teal fringe.
  for (const sign of [-1, 1]) {
    hindWing(ctx, sign);
    const hg2 = ctx.createRadialGradient(-10, 4 * sign, 1, -14, 10 * sign, 14);
    hg2.addColorStop(0, '#2c2848');
    hg2.addColorStop(1, '#58407a');
    ctx.fillStyle = hg2;
    ctx.fill();
    ctx.strokeStyle = 'rgba(111,247,216,0.55)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Feathered antennae ahead of the lantern prow.
  ctx.strokeStyle = '#efe0bf';
  ctx.lineWidth = 0.9;
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(11, 2 * sign);
    ctx.quadraticCurveTo(18, 3 * sign, 23, 9 * sign);
    ctx.stroke();
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    for (let k = 1; k <= 4; k++) {
      const u = k / 5;
      const px = 11 + (23 - 11) * u, py = (2 + 7 * u * u) * sign;
      ctx.moveTo(px, py);
      ctx.lineTo(px - 2.2, py + 1.8 * sign);
    }
    ctx.stroke();
    ctx.lineWidth = 0.9;
  }

  for (const sign of [-1, 1]) {
    wing(ctx, sign);
    const wg = ctx.createLinearGradient(0, 0, -14, 20 * sign);
    wg.addColorStop(0, '#3b3560');
    wg.addColorStop(1, '#6d4a7e');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = '#d8c8a8';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(216,200,168,0.45)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, 4 * sign); ctx.lineTo(-15, 19 * sign);
    ctx.moveTo(-4, 4 * sign); ctx.lineTo(-17, 13 * sign);
    ctx.stroke();
    // A pale wavy band across the vane, as on a moth's forewing.
    ctx.save();
    wing(ctx, sign);
    ctx.clip();
    ctx.strokeStyle = 'rgba(240,220,190,0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-1, 6 * sign);
    ctx.bezierCurveTo(-6, 10 * sign, -3, 15 * sign, -8, 21 * sign);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffc46b';
    ctx.beginPath();
    ctx.arc(-11, 13 * sign, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1830';
    ctx.beginPath();
    ctx.arc(-11, 13 * sign, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.bezierCurveTo(10, -5.5, -6, -6, -13, -4);
  ctx.lineTo(-13, 4);
  ctx.bezierCurveTo(-6, 6, 10, 5.5, 15, 0);
  const hg = ctx.createLinearGradient(0, -6, 0, 6);
  hg.addColorStop(0, '#f3ead6');
  hg.addColorStop(1, '#a89c88');
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.strokeStyle = '#2b2540';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#4c4566';
  ctx.fillRect(-13, -4, 2.5, 8);
  ctx.fillRect(-4, -0.6, 10, 1.2);

  const glow = 0.6 + 0.4 * Math.sin(t * 3) + scan * 0.8;
  const lg = ctx.createRadialGradient(16, 0, 0, 16, 0, 9 + scan * 8);
  lg.addColorStop(0, `rgba(255,236,170,${Math.min(1, 0.9 * glow)})`);
  lg.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(16, 0, 9 + scan * 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(15.5, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The six-wheeled survey rover, pointing along +x, with its headlight cone. */
export function drawRover(ctx, x, y, angle, scale, t, moving) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  const cone = ctx.createRadialGradient(12, 0, 0, 12, 0, 70);
  cone.addColorStop(0, 'rgba(255,236,180,0.35)');
  cone.addColorStop(1, 'rgba(255,236,180,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.arc(12, 0, 70, -0.42, 0.42);
  ctx.closePath();
  ctx.fill();
  const bob = moving ? Math.sin(t * 30) * 0.4 : 0;
  // Ground shadow, then six treaded wheels on rocker arms.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(1.5, 2, 16, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6d6578';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-10, -8.5); ctx.lineTo(10, -8.5);
  ctx.moveTo(-10, 8.5); ctx.lineTo(10, 8.5);
  ctx.stroke();
  const roll = moving ? (t * 14) % 2 : 0;
  for (const wx of [-9.5, 0, 9.5]) {
    for (const wy of [-8.5, 8.5]) {
      ctx.fillStyle = '#1c1b26';
      ctx.beginPath();
      ctx.roundRect(wx - 3.4, wy - 2.4 + bob, 6.8, 4.8, 1.4);
      ctx.fill();
      ctx.fillStyle = '#3d3a4c';
      for (let k = -3 + roll; k < 3.4; k += 2) ctx.fillRect(wx + k - 0.4, wy - 2.4 + bob, 0.8, 4.8);
    }
  }
  // Hull: a rounded chassis with a light top deck.
  const hull = ctx.createLinearGradient(0, -6.5, 0, 6.5);
  hull.addColorStop(0, '#f6efdf');
  hull.addColorStop(1, '#b4a993');
  ctx.fillStyle = hull;
  ctx.strokeStyle = '#2b2540';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(-13, -6.5, 27, 13, 3.5);
  ctx.fill();
  ctx.stroke();
  // Solar deck at the back, cab with a tinted canopy at the front.
  ctx.fillStyle = '#2c3a66';
  ctx.fillRect(-11.5, -4.5, 9, 9);
  ctx.strokeStyle = '#8fa6d8';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(-7, -4.5); ctx.lineTo(-7, 4.5);
  ctx.moveTo(-11.5, 0); ctx.lineTo(-2.5, 0);
  ctx.stroke();
  const glass = ctx.createLinearGradient(4, -4, 11, 4);
  glass.addColorStop(0, '#7fd8ff');
  glass.addColorStop(1, '#2a3560');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.roundRect(4, -4, 7.5, 8, 2.5);
  ctx.fill();
  ctx.fillStyle = '#ffc46b';
  ctx.fillRect(12.4, -5, 1.8, 2);
  ctx.fillRect(12.4, 3, 1.8, 2);
  // The scanner dish turning on its mast.
  ctx.save();
  ctx.translate(0.5, 0);
  ctx.fillStyle = '#4c4566';
  ctx.beginPath();
  ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(t * 1.5);
  ctx.strokeStyle = '#ece4d0';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, -1.1, 1.1);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(4.4, 0);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** The Moth sitting on the ground as a lander (seen from above). */
export function drawLander(ctx, x, y, scale, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 5, 26, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawMoth(ctx, x, y, -Math.PI / 2, scale * 1.2, t, 0, 0.2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.strokeStyle = `rgba(255,196,107,${0.3 + 0.4 * pulse})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 34 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** A Lamp Station: a slowly turning ring of habitats around a lit beacon. */
export function drawStation(ctx, x, y, scale, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
  g.addColorStop(0, 'rgba(255,200,120,0.5)');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(t * 0.25);
  // Solar vanes behind the ring.
  for (const a of [0.4, 0.4 + Math.PI]) {
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#2c3a66';
    ctx.strokeStyle = '#8fa6d8';
    ctx.lineWidth = 0.5;
    for (let k = 0; k < 3; k++) {
      ctx.fillRect(31 + k * 7, -4, 6, 8);
      ctx.strokeRect(31 + k * 7, -4, 6, 8);
    }
    ctx.fillStyle = '#8c8296';
    ctx.fillRect(26, -0.6, 5, 1.2);
    ctx.restore();
  }
  // The habitat ring: a shaded band with lit windows.
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#6d6578';
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d9cfbb';
  ctx.beginPath();
  ctx.arc(0, 0, 24.8, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 36; i++) {
    if (i % 6 === 0) continue;
    const a = (i / 36) * Math.PI * 2;
    ctx.fillStyle = (i * 7) % 5 === 0 ? 'rgba(120,250,220,0.9)' : 'rgba(255,214,140,0.9)';
    ctx.fillRect(Math.cos(a) * 24 - 0.6, Math.sin(a) * 24 - 0.6, 1.2, 1.2);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#8c8296';
    ctx.fillRect(6, -1.2, 16, 2.4);
    const pod = ctx.createLinearGradient(21, -5, 29, 5);
    pod.addColorStop(0, '#f4ecda');
    pod.addColorStop(1, '#9d927f');
    ctx.fillStyle = pod;
    ctx.beginPath();
    ctx.moveTo(21, -5); ctx.lineTo(29, -4); ctx.lineTo(29, 4); ctx.lineTo(21, 5); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b2540';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.fillStyle = i % 2 ? '#ffc46b' : '#6ff7d8';
    ctx.fillRect(23.5, -1.6, 3, 3.2);
    ctx.restore();
  }
  // The lamp at the hub: a hooded lantern whose light breathes.
  const pulse = 0.75 + 0.25 * Math.sin(t * 2);
  const lamp = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
  lamp.addColorStop(0, `rgba(255,246,214,${pulse})`);
  lamp.addColorStop(0.4, `rgba(255,196,107,${0.6 * pulse})`);
  lamp.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = lamp;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4c4566';
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff1c8';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6 + Math.sin(t * 2) * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A derelict hull: broken segments slowly tumbling. */
export function drawDerelict(ctx, x, y, scale, t, scanned) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(t * 0.07);
  const parts = [[-14, -3, 18, 7, 0.2], [8, 2, 14, 6, -0.5], [-2, 10, 7, 4, 1.1]];
  for (const [px, py, w, h, r] of parts) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(r);
    ctx.fillStyle = '#5c5868';
    ctx.strokeStyle = '#a49cb4';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  ctx.fillStyle = rgba(scanned ? [120, 255, 220] : [255, 120, 140], 0.6 + 0.4 * Math.sin(t * 5));
  ctx.beginPath();
  ctx.arc(-14, -3, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
