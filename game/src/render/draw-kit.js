// Shared drawing helpers: colours, fonts, instrument panels, gauges, buttons and log icons
// in the Moth's amber-on-indigo instrument style.

export const UI = {
  amber: '#ffc46b',
  amberDim: 'rgba(255,196,107,0.55)',
  teal: '#6ff7d8',
  violet: '#c9b2ff',
  tide: '#e9e2ff',
  danger: '#ff6b6b',
  text: '#eef2ff',
  textDim: 'rgba(214,224,255,0.62)',
  panel: 'rgba(10,14,34,0.78)',
  panelEdge: 'rgba(255,196,107,0.42)',
  font: '"Trebuchet MS", "Segoe UI", "DejaVu Sans", system-ui, sans-serif',
  mono: '"Consolas", "DejaVu Sans Mono", "Menlo", monospace',
};

export const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function mixColor(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function setFont(ctx, size, weight = 600, mono = false) {
  ctx.font = `${weight} ${Math.round(size)}px ${mono ? UI.mono : UI.font}`;
}

/** Text with a soft dark halo so it reads over bright nebulae. */
export function shadowText(ctx, text, x, y, color = UI.text, blur = 6) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Instrument panel with clipped corners and a thin amber edge. */
export function panel(ctx, x, y, w, h, opts = {}) {
  const c = opts.corner ?? 10;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + c);
  ctx.closePath();
  ctx.fillStyle = opts.fill ?? UI.panel;
  ctx.fill();
  ctx.strokeStyle = opts.edge ?? UI.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (opts.title) {
    setFont(ctx, opts.titleSize ?? 13, 700);
    ctx.fillStyle = opts.titleColor ?? UI.amber;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(opts.title, x + 12, y + 8);
    ctx.fillStyle = opts.edge ?? UI.panelEdge;
    ctx.fillRect(x + 12, y + 8 + (opts.titleSize ?? 13) + 5, w - 24, 1);
  }
  ctx.restore();
}

/** A labelled horizontal gauge: label, bar and value text. */
export function gauge(ctx, x, y, w, label, value, max, color, s = 1, warn = 0.25) {
  const h = 9 * s;
  const frac = Math.max(0, Math.min(1, value / max));
  const low = frac < warn;
  setFont(ctx, 12 * s, 700);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = low ? UI.danger : UI.textDim;
  ctx.fillText(label, x, y);
  // The reading large, its capacity small and dim beside it, so the number reads at a glance.
  setFont(ctx, 12 * s, 700, true);
  ctx.textAlign = 'right';
  ctx.fillStyle = low ? UI.danger : UI.textDim;
  const capacity = `/${Math.round(max)}`;
  ctx.fillText(capacity, x + w, y);
  const capacityW = ctx.measureText(capacity).width;
  setFont(ctx, 19 * s, 700, true);
  ctx.fillStyle = low ? UI.danger : UI.text;
  ctx.fillText(`${Math.floor(value)}`, x + w - capacityW - 2 * s, y + 1 * s);
  const by = y + 6 * s;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x, by, w, h);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, color);
  grad.addColorStop(1, low ? UI.danger : '#ffffff');
  ctx.fillStyle = grad;
  ctx.globalAlpha = low ? 0.6 + 0.4 * Math.sin(performance.now() / 120) : 1;
  ctx.fillRect(x, by, w * frac, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.strokeRect(x + 0.5, by + 0.5, w - 1, h - 1);
  for (let i = 1; i < 10; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + (w * i) / 10, by, 1, h);
  }
}

/** A clickable button; returns true when it was clicked this frame. */
export function button(ctx, input, x, y, w, h, label, opts = {}) {
  const m = input.mouse;
  const hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  const enabled = opts.enabled !== false;
  panel(ctx, x, y, w, h, {
    corner: 7,
    fill: !enabled ? 'rgba(30,32,48,0.7)' : hover ? 'rgba(255,196,107,0.22)' : 'rgba(18,22,48,0.85)',
    edge: enabled ? (hover ? UI.amber : UI.panelEdge) : 'rgba(255,255,255,0.15)',
  });
  // A long label shrinks until it fits inside the button's edge.
  let size = opts.size ?? 15;
  setFont(ctx, size, 700);
  while (size > 9 && ctx.measureText(label).width > w - 20) setFont(ctx, --size, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = enabled ? (opts.color ?? UI.text) : 'rgba(255,255,255,0.35)';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  return enabled && hover && m.clicked;
}

/** Wraps text into lines that fit a width. */
export function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

const LOG_COLORS = {
  launch: '#ffc46b', jump: '#9fc4ff', scan: '#6ff7d8', hint: '#c9b2ff', core: '#7fffe0', sample: '#ffd38a',
  life: '#9dffcf', fuel: '#8fd8ff', probe: '#ffc0a0', ruins: '#c9b2ff', upgrade: '#ffc46b', danger: '#ff6b6b', wreck: '#ffb3e0',
};

export function logColor(kind) {
  return LOG_COLORS[kind] ?? UI.text;
}

/** Small vector glyph for a log entry kind. */
export function logIcon(ctx, kind, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = logColor(kind);
  ctx.fillStyle = logColor(kind);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  switch (kind) {
    case 'scan':
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.moveTo(r * 0.45, 0);
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'core':
      ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath();
      ctx.fill();
      break;
    case 'jump':
      ctx.moveTo(-r, r * 0.6); ctx.lineTo(r, 0); ctx.lineTo(-r, -r * 0.6); ctx.lineTo(-r * 0.4, 0); ctx.closePath();
      ctx.fill();
      break;
    case 'hint':
    case 'ruins':
      ctx.moveTo(-r, r); ctx.lineTo(0, -r); ctx.lineTo(r, r);
      ctx.moveTo(-r * 0.5, r * 0.2); ctx.lineTo(r * 0.5, r * 0.2);
      ctx.stroke();
      break;
    case 'fuel':
      ctx.moveTo(0, -r); ctx.quadraticCurveTo(r, 0, 0, r); ctx.quadraticCurveTo(-r, 0, 0, -r);
      ctx.fill();
      break;
    case 'danger':
      ctx.moveTo(0, -r); ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.closePath();
      ctx.stroke();
      break;
    default:
      ctx.rect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
      ctx.stroke();
  }
  ctx.restore();
}

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}
