// Particle effects in world space: exhaust sparks, scan pings, discovery bursts and
// floating reward text.

import { rgba } from './draw-kit.js';

export function createParticles() {
  return { list: [] };
}

export function emitSpark(p, x, y, vx, vy, life, color, size = 2) {
  p.list.push({ type: 'spark', x, y, vx, vy, life, max: life, color, size });
}

export function emitRing(p, x, y, radius, life, color, width = 2) {
  p.list.push({ type: 'ring', x, y, radius, life, max: life, color, width });
}

export function emitText(p, x, y, text, color, life = 2.2) {
  p.list.push({ type: 'text', x, y, vx: 0, vy: -26, text, life, max: life, color });
}

/** A burst of sparks and two rings: the moment a discovery lands. */
export function emitBurst(p, x, y, color, count = 36, speed = 140) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
    const v = speed * (0.4 + Math.random() * 0.8);
    emitSpark(p, x, y, Math.cos(a) * v, Math.sin(a) * v, 0.8 + Math.random() * 0.8, color, 2.5);
  }
  emitRing(p, x, y, 160, 1.1, color, 3);
  emitRing(p, x, y, 90, 0.7, [255, 255, 255], 2);
}

export function updateParticles(p, dt) {
  for (const q of p.list) {
    q.life -= dt;
    if (q.type !== 'ring') {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - dt * 1.2;
      q.vy *= 1 - dt * 1.2;
    }
  }
  p.list = p.list.filter((q) => q.life > 0);
}

/** Draws particles through a world-to-screen transform. */
export function drawParticles(ctx, p, toScreen, zoom) {
  ctx.save();
  for (const q of p.list) {
    const k = q.life / q.max;
    const [sx, sy] = toScreen(q.x, q.y);
    if (q.type === 'spark') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(q.color, k);
      const s = q.size * Math.max(0.6, zoom);
      ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
    } else if (q.type === 'ring') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(q.color, k * 0.9);
      ctx.lineWidth = q.width;
      ctx.beginPath();
      ctx.arc(sx, sy, q.radius * (1 - k) * zoom + 4, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.font = '700 16px "Trebuchet MS", "DejaVu Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 6;
      ctx.fillStyle = typeof q.color === 'string' ? q.color : rgba(q.color, 1);
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.fillText(q.text, sx, sy);
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}
