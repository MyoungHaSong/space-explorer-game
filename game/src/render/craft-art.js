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
  ctx.fillStyle = '#1c1b26';
  for (const wx of [-9, 0, 9]) {
    for (const wy of [-8.5, 8.5]) {
      ctx.fillRect(wx - 3.2, wy - 2.2 + bob, 6.4, 4.4);
    }
  }
  ctx.fillStyle = '#e9dfc8';
  ctx.strokeStyle = '#2b2540';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(13, -5); ctx.lineTo(13, 5); ctx.lineTo(-12, 6); ctx.lineTo(-13, -6); ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4c4566';
  ctx.fillRect(-8, -3.5, 12, 7);
  ctx.fillStyle = '#ffc46b';
  ctx.fillRect(10.5, -4, 2.5, 2);
  ctx.fillRect(10.5, 2, 2.5, 2);
  ctx.save();
  ctx.translate(-5, 0);
  ctx.rotate(t * 1.5);
  ctx.strokeStyle = '#d8d2c0';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 4, -1.2, 1.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(4, 0);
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
  ctx.strokeStyle = '#cfc6b4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#8c8296';
    ctx.fillRect(4, -1.2, 18, 2.4);
    ctx.fillStyle = '#e9dfc8';
    ctx.fillRect(21, -5, 8, 10);
    ctx.fillStyle = i % 2 ? '#ffc46b' : '#6ff7d8';
    ctx.fillRect(23, -2, 4, 4);
    ctx.restore();
  }
  ctx.fillStyle = '#fff1c8';
  ctx.beginPath();
  ctx.arc(0, 0, 5 + Math.sin(t * 2) * 1.2, 0, Math.PI * 2);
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
