// Title screen: the Moth idles over a ringed giant while the briefing explains the survey.

import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawPlanet } from '../render/planet-painter.js';
import { drawMoth } from '../render/craft-art.js';
import { UI, setFont, shadowText, panel, button } from '../render/draw-kit.js';
import { hashSeed } from '../core/random.js';

const BRIEFING = [
  ['GOAL', 'Recover the four Echo Cores of the vanished Choir and bring them to the Choir Gate in the far east.'],
  ['THREAT', 'The Pale Tide swallows the Reach from the west, a little faster every day. Jumps cost days.'],
  ['FUEL', 'Every jump and every burn costs fuel. Skim gas giants, crack ice on surfaces, buy at Lamp Stations.'],
  ['SURVEY', 'Scan worlds for marks and Choir resonance; land and drive the rover to ruins, ore and cores.'],
];

const CONTROLS = 'W/LMB thrust · A D turn · S brake · E/RMB hold to scan · L land/dock · M chart · C codex · P pause';

export function createTitleMode(game, opts) {
  const seed = opts.seed ?? 1;
  const giant = {
    id: 'title-giant', kind: 'gas', seed: hashSeed(seed, 1234), tilt: 0.35, hue: -6, rings: true, features: [],
  };
  const moon = { id: 'title-moon', kind: 'verdant', seed: hashSeed(seed, 99), tilt: 0.1, hue: 4, rings: false, features: [] };
  const mode = { name: 'title', time: 0, backdrop: createBackdrop(seed + 21, { palette: [[110, 60, 190], [40, 150, 190], [230, 110, 170]] }) };

  const launch = () => game.newSurvey(seed);

  mode.update = (dt) => {
    mode.time += dt;
    if (game.input.hit('Enter', ' ')) launch();
  };

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const t = mode.time;
    drawBackdrop(ctx, mode.backdrop, t * 10, t * 2, w, h, t);
    drawPlanet(ctx, giant, w * 0.74, h * 0.62, Math.min(w, h) * 0.3, -2.4);
    drawPlanet(ctx, moon, w * 0.52, h * 0.3, Math.min(w, h) * 0.06, -0.3);
    // The Moth crosses the giant's night side, clear of the orders panel.
    drawMoth(ctx, w * 0.6 + Math.sin(t * 0.4) * 30 * s, h * 0.78 + Math.cos(t * 0.5) * 14 * s, -0.25, 3.2 * s, t, 0.6, 0.3);

    setFont(ctx, 84 * s, 900);
    ctx.textAlign = 'left';
    shadowText(ctx, 'PALE TIDE', 60 * s, 130 * s, UI.amber, 24);
    setFont(ctx, 22 * s, 600);
    shadowText(ctx, 'a survey of the Lantern Reach', 64 * s, 166 * s, UI.text, 12);

    const bx = 60 * s, by = 200 * s, bw = Math.min(560 * s, w * 0.48);
    panel(ctx, bx, by, bw, 250 * s, { title: 'SURVEY ORDERS · SKIFF MOTH', titleSize: 14 * s, fill: 'rgba(10,13,32,0.94)' });
    let y = by + 54 * s;
    for (const [tag, text] of BRIEFING) {
      setFont(ctx, 13 * s, 800);
      ctx.fillStyle = UI.amber;
      ctx.textAlign = 'left';
      ctx.fillText(tag, bx + 16 * s, y);
      setFont(ctx, 14 * s, 500);
      ctx.fillStyle = UI.text;
      const words = text.split(' ');
      let line = '';
      for (const word of words) {
        if (ctx.measureText(`${line} ${word}`).width > bw - 110 * s) {
          ctx.fillText(line, bx + 90 * s, y);
          y += 19 * s;
          line = word;
        } else line = line ? `${line} ${word}` : word;
      }
      ctx.fillText(line, bx + 90 * s, y);
      y += 30 * s;
    }
    if (button(ctx, game.input, bx, by + 268 * s, 280 * s, 52 * s, 'LAUNCH THE MOTH  ▸', { color: UI.amber, size: 18 * s })) launch();
    setFont(ctx, 13 * s, 600);
    ctx.textAlign = 'left';
    shadowText(ctx, `Enter or click to launch · survey seed ${seed}`, bx + 296 * s, by + 300 * s, UI.textDim);
    setFont(ctx, 13 * s, 600);
    shadowText(ctx, CONTROLS, bx, h - 26 * s, UI.textDim);
  };

  return mode;
}
