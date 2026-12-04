// Debris-belt rocks: lumpy silhouettes lit from their star, a dark night side, a pale
// sunlit rim and a pit or two, so the belt reads as tumbling stone and not as flat chips.

/** Outline radius of a rock at vertex i: a fixed lumpy shape per rock, from its seed. */
function lump(rock, i) {
  const h = Math.sin((rock.seedShape + i * 1.7) * 12.9898) * 43758.5453;
  return 0.72 + 0.34 * (h - Math.floor(h));
}

/**
 * Draws one belt rock at screen (sx, sy), `size` px across its middle.
 * `lightAngle` points from the rock toward its star.
 */
export function drawBeltRock(ctx, rock, sx, sy, size, lightAngle) {
  const n = rock.sides + 3;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rock.spin + (i / n) * Math.PI * 2;
    const rad = size * lump(rock, i);
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  const lx = Math.cos(lightAngle) * size, ly = Math.sin(lightAngle) * size;
  const shade = ctx.createLinearGradient(lx, ly, -lx, -ly);
  shade.addColorStop(0, '#c9b8a6');
  shade.addColorStop(0.45, '#6e6068');
  shade.addColorStop(1, '#1d1922');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.12);
  ctx.strokeStyle = 'rgba(12,10,16,0.7)';
  ctx.stroke();
  if (size > 5) {
    // A pit on the lit face: dark bowl with a bright lip on the far side.
    const px = lx * 0.18 + Math.cos(rock.spin * 1.3) * size * 0.2, py = ly * 0.18 + Math.sin(rock.spin * 1.3) * size * 0.2;
    ctx.fillStyle = 'rgba(30,24,32,0.55)';
    ctx.beginPath();
    ctx.arc(px, py, size * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(230,214,196,0.35)';
    ctx.beginPath();
    ctx.arc(px - lx * 0.05, py - ly * 0.05, size * 0.22, lightAngle + Math.PI - 0.9, lightAngle + Math.PI + 0.9);
    ctx.arc(px - lx * 0.02, py - ly * 0.02, size * 0.16, lightAngle + Math.PI + 0.9, lightAngle + Math.PI - 0.9, true);
    ctx.fill();
  }
  ctx.restore();
}
